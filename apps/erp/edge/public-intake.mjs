// Public lead intake for the marketing form via Cloudflare Worker.
// Synthetic / review use only until privacy notice and storage region are approved.
// Secrets expected on env: LEAD_SUBMIT_KEY, TURNSTILE_SECRET, SUPABASE_URL, ALLOWED_ORIGINS (comma-separated).

const MAX_BODY = 2048
const NOTICE = 'public-v1'
const PHONE_RE = /^(07\d{8}|\+9627\d{8})$/
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const ALLOWED_KEYS = new Set([
  'key', 'name', 'phone', 'units', 'location', 'notes', 'need',
  'consent', 'notice', 'website', 'turnstileToken',
  'utm_source', 'utm_medium', 'utm_campaign'
])
const NEED_OK = new Set(['', 'apartment', 'building', 'commercial', 'call', 'other'])

function json(value, status = 200) {
  return Response.json(value, {
    status,
    headers: {
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'same-origin'
    }
  })
}

function toWestern(value) {
  return String(value || '').replace(/[\u0660-\u0669\u06f0-\u06f9]/g, d =>
    String(d.charCodeAt(0) >= 0x06f0 ? d.charCodeAt(0) - 0x06f0 : d.charCodeAt(0) - 0x0660)
  )
}

function normalizePhone(raw) {
  const cleaned = toWestern(raw).replace(/[\s()-]/g, '')
  if (/^07\d{8}$/.test(cleaned)) return '+962' + cleaned.slice(1)
  if (/^\+9627\d{8}$/.test(cleaned)) return cleaned
  if (/^9627\d{8}$/.test(cleaned)) return '+' + cleaned
  return null
}

async function verifyTurnstile(token, secret, ip) {
  if (!secret) return false
  if (typeof token !== 'string' || token.length < 10 || token.length > 2048) return false
  const body = new URLSearchParams({
    secret,
    response: token
  })
  if (ip) body.set('remoteip', ip)
  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body
  })
  if (!res.ok) return false
  const data = await res.json().catch(() => null)
  return Boolean(data && data.success === true)
}

/**
 * Handle POST /api/leads
 * @param {Request} request
 * @param {object} env Worker env
 * @param {typeof fetch} [send]
 */
export async function publicIntake(request, env, send = fetch) {
  const origin = request.headers.get('Origin') || ''
  const allowed = String(env.ALLOWED_ORIGINS || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean)
  if (!allowed.includes(origin)) return json(null, 403)

  if (!request.headers.get('Content-Type')?.startsWith('application/json')) {
    return json(null, 415)
  }

  const reader = request.body?.getReader()
  if (!reader) return json(null, 400)

  let bytes = 0
  let text = ''
  const decoder = new TextDecoder()
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    bytes += value.length
    if (bytes > MAX_BODY) {
      await reader.cancel()
      return json(null, 413)
    }
    text += decoder.decode(value, { stream: true })
  }
  text += decoder.decode()

  let body
  try {
    body = JSON.parse(text)
  } catch {
    return json(null, 400)
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) return json(null, 400)
  if (Object.keys(body).some(k => !ALLOWED_KEYS.has(k))) return json(null, 422)

  // Honeypot
  if (body.website !== undefined && body.website !== '') return json(null, 422)

  // Real consent from the client — never force true server-side without the flag
  if (body.consent !== true) return json(null, 422)
  if (body.notice !== NOTICE) return json(null, 422)

  if (typeof body.key !== 'string' || !UUID_RE.test(body.key)) return json(null, 422)
  if (typeof body.name !== 'string' || body.name.trim().length < 2 || body.name.length > 80) {
    return json(null, 422)
  }

  const phoneNorm = normalizePhone(body.phone)
  if (!phoneNorm || !PHONE_RE.test(toWestern(String(body.phone || '')).replace(/[\s()-]/g, '')
    .replace(/^\+/, '+'))) {
    // Accept only the two public formats after westernizing
    const western = toWestern(String(body.phone || '')).replace(/[\s()-]/g, '')
    if (!/^(07\d{8}|\+9627\d{8})$/.test(western)) return json(null, 422)
  }
  if (!phoneNorm) return json(null, 422)

  let units = null
  if (body.units !== undefined && body.units !== null && body.units !== '') {
    const n = Number(toWestern(String(body.units)))
    if (!Number.isInteger(n) || n < 1 || n > 9999) return json(null, 422)
    units = n
  }

  const need = body.need == null || body.need === '' ? null : String(body.need)
  if (need !== null && !NEED_OK.has(need)) return json(null, 422)

  const location = body.location == null ? null : String(body.location).trim().slice(0, 120) || null
  const notes = body.notes == null ? null : String(body.notes).trim().slice(0, 500) || null

  if (!env.TURNSTILE_SECRET || !env.LEAD_SUBMIT_KEY || !env.SUPABASE_URL) {
    return json(null, 503)
  }

  const ip = request.headers.get('CF-Connecting-IP') || ''
  const turnstileOk = await verifyTurnstile(body.turnstileToken, env.TURNSTILE_SECRET, ip)
  if (!turnstileOk) return json(null, 422)

  const payload = {
    p_key: body.key,
    p_name: body.name.trim(),
    p_phone: phoneNorm,
    p_units: units,
    p_location: location,
    p_notes: notes,
    p_need: need,
    p_consent: true,
    p_notice: NOTICE,
    p_utm_source: body.utm_source ? String(body.utm_source).slice(0, 80) : null,
    p_utm_medium: body.utm_medium ? String(body.utm_medium).slice(0, 80) : null,
    p_utm_campaign: body.utm_campaign ? String(body.utm_campaign).slice(0, 80) : null
  }

  try {
    const result = await send(`${env.SUPABASE_URL.replace(/\/$/, '')}/rest/v1/rpc/submit_public_lead`, {
      method: 'POST',
      headers: {
        apikey: env.LEAD_SUBMIT_KEY,
        Authorization: `Bearer ${env.LEAD_SUBMIT_KEY}`,
        'Content-Type': 'application/json',
        Prefer: 'return=representation'
      },
      body: JSON.stringify(payload)
    })

    const data = await result.json().catch(() => null)

    if (result.ok) {
      const reference = typeof data === 'string' ? data : data?.[0] ?? data
      if (typeof reference === 'string' && UUID_RE.test(reference)) {
        return json({ reference }, 201)
      }
      return json(null, 503)
    }

    const message = data?.message || data?.code || ''
    if (message === 'SLOW_DOWN' || String(message).includes('SLOW_DOWN')) return json(null, 429)
    if (
      message === 'KEY_CONFLICT' ||
      message === 'CONFLICT' ||
      String(message).includes('KEY_CONFLICT') ||
      String(message).includes('CONFLICT')
    ) {
      // Generic conflict — do not disclose whose request or whether phone exists.
      return json(null, 409)
    }
    if (message === 'NO_CONSENT' || String(message).includes('NO_CONSENT')) return json(null, 422)
    return json(null, 503)
  } catch {
    return json(null, 503)
  }
}

export { normalizePhone, toWestern, verifyTurnstile, NOTICE }

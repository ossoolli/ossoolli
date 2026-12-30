const MAX_BODY = 4096
const NOTICE = 'public-v1'
const PHONE_RE = /^(07\d{8}|\+9627\d{8})$/
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const ALLOWED_KEYS = new Set([
  'key', 'name', 'phone', 'need',
  'consent', 'notice', 'website', 'turnstileToken'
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

async function verifyTurnstile(token, secret, ip, host, send) {
  if (!secret) return false
  if (typeof token !== 'string' || token.length < 10 || token.length > 2048) return false
  const body = new URLSearchParams({
    secret,
    response: token
  })
  if (ip) body.set('remoteip', ip)
  const res = await send('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST', redirect:'error', signal:AbortSignal.timeout(5000),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body
  })
  if (!res.ok) return false
  const data = await res.json().catch(() => null)
  return Boolean(data && data.success === true && data.hostname === host && data.action === "lead")
}

/**
 * Handle POST /api/leads
 * @param {Request} request
 * @param {object} env Worker env
 * @param {typeof fetch} [send]
 */
export async function publicIntake(request, env, send = fetch) {
  const url = new URL(request.url)
  if (url.pathname !== '/api/leads' || url.search) return json(null,404)
  if (request.method !== 'POST') return json(null,405)
  const ip = request.headers.get('CF-Connecting-IP')
  if (!ip || !env.LEAD_LIMIT || !env.LEAD_JWT || !env.PUBLISHABLE_KEY ||
      !/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(env.SUPABASE_URL)) return json(null,503)
  try {
    if ((await env.LEAD_LIMIT.limit({key:ip})).success !== true) return json(null,429)
  } catch { return json(null,503) }
  const origin = request.headers.get('Origin') || ''
  const allowed = String(env.ALLOWED_ORIGINS || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean)
  if (url.protocol !== 'https:' || origin !== url.origin || !allowed.includes(origin)) return json(null, 403)

  if (!/^application\/json(?:;\s*charset=utf-8)?$/i.test(request.headers.get('Content-Type'))) {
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

  if (typeof body.phone !== 'string' || body.phone.length > 28 || !/^[A-Za-zء-غف-يً-ْآأإؤئ ّ'’-]+$/u.test(body.name) || !/[A-Za-zء-غف-ي]/u.test(body.name)) return json(null,422)
  const phone = normalizePhone(body.phone)
  const need = body.need ?? ''
  if (!phone || !PHONE_RE.test(phone) || !NEED_OK.has(need)) return json(null,422)
  if (!env.TURNSTILE_SECRET) return json(null,503)
  try {
    if (!await verifyTurnstile(body.turnstileToken,env.TURNSTILE_SECRET,ip,url.hostname,send)) return json(null,422)
    const response = await send(env.SUPABASE_URL+'/rest/v1/rpc/submit_public_lead',{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(7000),
      headers:{apikey:env.PUBLISHABLE_KEY,Authorization:'Bearer '+env.LEAD_JWT,
        'Content-Profile':'public','Content-Type':'application/json'},
      body:JSON.stringify({p_key:body.key,p_name:body.name.trim(),p_phone:phone,
        p_need:need || null,p_consent:body.consent,p_notice:body.notice})
    })
    if (response.status===409) return json(null,409)
    if (response.status!==200) return json(null,503)
    const reference=await response.json()
    if (typeof reference==='string' && UUID_RE.test(reference)) return json({reference},201)
  } catch { /* No body, credential or upstream errors in logs. */ }
  return json(null,503)
}
export default {fetch:(request,env)=>publicIntake(request,env).catch(()=>json(null,503))}

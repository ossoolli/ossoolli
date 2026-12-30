import { test } from 'node:test'
import assert from 'node:assert/strict'
import { publicIntake, normalizePhone, toWestern, NOTICE } from './public-intake.mjs'

const origin = 'https://demo.invalid'
const envBase = {
  SUPABASE_URL: 'https://mock.supabase.co',
  LEAD_SUBMIT_KEY: 'lead_submit_test_key',
  TURNSTILE_SECRET: 'turnstile_test_secret',
  ALLOWED_ORIGINS: origin
}

function makeRequest(body, site = origin) {
  return new Request(origin + '/api/leads', {
    method: 'POST',
    headers: {
      Origin: site,
      'Content-Type': 'application/json',
      'CF-Connecting-IP': '203.0.113.10'
    },
    body: JSON.stringify(body)
  })
}

const validKey = '11111111-1111-4111-8111-111111111111'
const validBody = {
  key: validKey,
  name: 'Test Owner',
  phone: '0791234567',
  units: 2,
  location: 'Amman',
  notes: 'synthetic',
  need: 'apartment',
  consent: true,
  notice: NOTICE,
  website: '',
  turnstileToken: 'synthetic-turnstile-token-value',
  utm_source: 'test'
}

async function invoke(body, opts = {}) {
  const {
    site = origin,
    turnstileOk = true,
    rpc = () => Response.json(validKey),
    env = envBase
  } = opts

  return publicIntake(makeRequest(body, site), env, async (url, init) => {
    if (String(url).includes('challenges.cloudflare.com')) {
      return Response.json({ success: turnstileOk })
    }
    if (String(url).includes('/rpc/submit_public_lead')) {
      return rpc(url, init)
    }
    throw new Error('unexpected upstream: ' + url)
  })
}

test('normalizePhone unifies Arabic digits and formats', () => {
  assert.equal(normalizePhone('٠٧٩١٢٣٤٥٦٧'), '+962791234567')
  assert.equal(normalizePhone('0791234567'), '+962791234567')
  assert.equal(normalizePhone('+962791234567'), '+962791234567')
  assert.equal(normalizePhone('962791234567'), '+962791234567')
  assert.equal(normalizePhone('0501234567'), null)
  assert.equal(toWestern('٠١٢'), '012')
})

test('rejects bad origin', async () => {
  assert.equal((await invoke(validBody, { site: 'https://evil.invalid' })).status, 403)
})

test('rejects missing consent and wrong notice', async () => {
  assert.equal((await invoke({ ...validBody, consent: false })).status, 422)
  assert.equal((await invoke({ ...validBody, consent: true, notice: 'old' })).status, 422)
})

test('rejects honeypot and unknown fields', async () => {
  assert.equal((await invoke({ ...validBody, website: 'spam' })).status, 422)
  assert.equal((await invoke({ ...validBody, actor: 'x' })).status, 422)
})

test('rejects invalid phone and name', async () => {
  assert.equal((await invoke({ ...validBody, phone: '0501234567' })).status, 422)
  assert.equal((await invoke({ ...validBody, name: 'A' })).status, 422)
})

test('rejects failed turnstile', async () => {
  assert.equal((await invoke(validBody, { turnstileOk: false })).status, 422)
})

test('success returns reference only', async () => {
  const res = await invoke(validBody)
  assert.equal(res.status, 201)
  const data = await res.json()
  assert.equal(data.reference, validKey)
  assert.equal(Object.keys(data).length, 1)
})

test('maps SLOW_DOWN to 429 and CONFLICT to 409 without leaking details', async () => {
  const slow = await invoke(validBody, {
    rpc: () => Response.json({ message: 'SLOW_DOWN' }, { status: 400 })
  })
  assert.equal(slow.status, 429)
  assert.equal(await slow.json(), null)

  const conflict = await invoke(validBody, {
    rpc: () => Response.json({ message: 'CONFLICT' }, { status: 400 })
  })
  assert.equal(conflict.status, 409)
  assert.equal(await conflict.json(), null)

  const keyConflict = await invoke(validBody, {
    rpc: () => Response.json({ message: 'KEY_CONFLICT' }, { status: 400 })
  })
  assert.equal(keyConflict.status, 409)
  assert.equal(await keyConflict.json(), null)
})

test('upstream failure yields 503 and no body details', async () => {
  const res = await invoke(validBody, {
    rpc: () => new Response(null, { status: 500 })
  })
  assert.equal(res.status, 503)
  assert.equal(await res.json(), null)
})

test('missing secrets yield 503', async () => {
  const res = await invoke(validBody, {
    env: { ...envBase, LEAD_SUBMIT_KEY: '' }
  })
  assert.equal(res.status, 503)
})

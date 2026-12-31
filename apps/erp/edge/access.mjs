import { createRemoteJWKSet, jwtVerify } from 'jose'

let cached
function keys(issuer) {
  if (cached?.issuer !== issuer) {
    cached = {issuer, resolver:createRemoteJWKSet(new URL('/cdn-cgi/access/certs',issuer),
      {timeoutDuration:4000, cooldownDuration:30000})}
  }
  return cached.resolver
}

// Enforce Access on the entire deployed origin, including the marketing entry and assets.
export async function accessStatus(request, env, resolve=keys,bind=()=>{}) {
  const issuer=env.ACCESS_ISSUER
  const audience=env.ACCESS_AUD
  if (!/^https:\/\/[a-z0-9][a-z0-9-]*\.cloudflareaccess\.com$/.test(issuer)
      || typeof audience!=='string' || !audience.trim()
      || new URL(request.url).origin!==env.PREVIEW_ORIGIN
      || !env.PREVIEW_ORIGIN.startsWith('https://')) return 503
  const assertion=request.headers.get('Cf-Access-Jwt-Assertion')
  if (!assertion || assertion.length>16384) return 403
  try {
    const {payload}=await jwtVerify(assertion,resolve(issuer),{
      issuer,audience,algorithms:['RS256'],requiredClaims:['exp','sub','email']
    })
    if(typeof payload.email==='string')bind(payload.email.trim().toLowerCase())
    return payload.type==='app' && typeof payload.email==='string' && payload.email.length>0 ? 200 : 403
  } catch {
    return 403
  }
}

// Verify the Access application and owner again inside the review handler.
let cache;
function bytes(part) {
  return Uint8Array.from(atob(part.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
}
export async function verifyOwner(request, env) {
  const token = request.headers.get('cf-access-jwt-assertion');
  if (!token || token.length > 8192 || !env.OWNER_EMAIL || !env.ACCESS_AUD) return false;
  try {
    const issuer = env.ACCESS_ISSUER;
    if (!/^https:\/\/[\w-]+\.cloudflareaccess\.com$/.test(issuer)) return false;
    const parts = token.split('.');
    if (parts.length !== 3) return false;
    const [header, claims] = parts.slice(0,2).map(part => JSON.parse(new TextDecoder().decode(bytes(part))));
    const now = Date.now()/1000;
    if (header.alg !== 'RS256' || typeof header.kid !== 'string' || claims.iss !== issuer ||
        ![claims.aud].flat().includes(env.ACCESS_AUD) || typeof claims.email !== 'string' ||
        claims.email.toLowerCase() !== env.OWNER_EMAIL.toLowerCase() ||
        !Number.isFinite(claims.exp) || claims.exp <= now || !Number.isFinite(claims.iat) ||
        claims.iat > now+60 || (claims.nbf !== undefined && !(Number.isFinite(claims.nbf) && claims.nbf <= now))) return false;
    if (!cache || cache.issuer !== issuer || cache.expires <= now) {
      const response = await fetch(issuer+'/cdn-cgi/access/certs',{redirect:'error',signal:AbortSignal.timeout(5000)});
      if (!response.ok) return false;
      const {keys} = await response.json();
      if (!Array.isArray(keys) || keys.length > 40) return false;
      cache = {issuer,keys,expires:now+300};
    }
    const jwk = cache.keys.find(key => key.kid === header.kid && key.kty === 'RSA' && (!key.use || key.use === 'sig'));
    if (!jwk) return false;
    const key = await crypto.subtle.importKey('jwk',jwk,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
    return crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,bytes(parts[2]),new TextEncoder().encode(parts.slice(0,2).join('.')));
  } catch { return false; }
}

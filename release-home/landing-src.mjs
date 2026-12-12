// Source of the mzcodehub-intro Worker. The public gateway sends it "/", "/maintenance.html"
// and "/explore*"; release-home/build-landing.mjs inlines the pages and writes build/landing.mjs,
// the single module that gets deployed. "/sitemap.xml" is served here too once it is routed here.
const pages = /* PAGES */ {};
const approvedHomepage = /* HOMEPAGE */ '';
const notFoundPage = /* NOT_FOUND */ '';
const sitemapXml = /* SITEMAP */ '';

// Cloudflare Web Analytics (automatic setup) injects static.cloudflareinsights.com/beacon.min.js
// and reports to cloudflareinsights.com or to this origin's /cdn-cgi/rum. Both must be allowed.
export const ANALYTICS_SCRIPT = 'https://static.cloudflareinsights.com';
export const ANALYTICS_CONNECT = "'self' https://cloudflareinsights.com";
export function policy(scriptSources = []) {
  return ["default-src 'none'", "style-src 'unsafe-inline'", "img-src data: 'self'",
    'script-src ' + [...scriptSources, ANALYTICS_SCRIPT].join(' '), 'connect-src ' + ANALYTICS_CONNECT,
    "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'"].join('; ');
}
const security = {'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'strict-origin-when-cross-origin','Permissions-Policy':'camera=(), microphone=(), geolocation=()'};
const head = {'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':policy(),...security,'X-MZ-Release':'hub-market-v1-20261210'};

// Unknown addresses, and the closed pages that the zone's maintenance redirect sends to
// /maintenance.html, answer with a real 404 so search engines do not index them as the homepage.
function notFound(method) {
  return new Response(method === 'HEAD' ? null : notFoundPage, {status:404, headers:{...head,'X-Robots-Tag':'noindex'}});
}

async function handle(req) {
  const u = new URL(req.url);
  if (!['GET','HEAD'].includes(req.method)) return new Response('Method not allowed', {status:405, headers:{Allow:'GET, HEAD'}});
  if (u.hostname === 'www.mzcodehub.com') return Response.redirect('https://mzcodehub.com' + u.pathname + u.search, 308);
  let path = u.pathname;
  const redirects = {'/explore':'/explore/','/explore/products':'/explore/#web','/explore/tools':'/explore/#tech','/explore/development':'/explore/#tech'};
  if (Object.hasOwn(redirects, path)) return Response.redirect('https://mzcodehub.com' + redirects[path], 302);
  if (path === '/sitemap.xml') return new Response(req.method === 'HEAD' ? null : sitemapXml, {headers:{'Content-Type':'application/xml; charset=utf-8','Cache-Control':'public, max-age=3600','X-Content-Type-Options':'nosniff'}});
  if (path === '/' && ['privacy','terms'].includes(u.searchParams.get('legal'))) path = '/explore/' + u.searchParams.get('legal');
  if (!Object.hasOwn(pages, path)) return notFound(req.method);
  return new Response(req.method === 'HEAD' ? null : pages[path], {headers:head});
}

// The approved homepage carries one inline script, allowed by its hash.
async function newHomepage(request, previous, html) {
  const u = new URL(request.url);
  if (u.hostname !== 'mzcodehub.com' || u.pathname !== '/' || !['GET','HEAD'].includes(request.method) || ['privacy','terms'].includes(u.searchParams.get('legal'))) return previous(request);
  const js = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const hash = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(js)))));
  return new Response(request.method === 'HEAD' ? null : html, {headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':policy(["'sha256-" + hash + "'"]),...security,'X-MZ-Release':'mz-home-identity-20261212'}});
}

export default {fetch: request => newHomepage(request, handle, approvedHomepage)};

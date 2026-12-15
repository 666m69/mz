// يولّد مقطع JavaScript يُلحق بعامل mzcodehub-intro ليخدم التطبيق على /explore/shift-close/
// الاستخدام: node apps/shift-close/build-worker-route.mjs [مسار الإخراج]
import fs from 'node:fs';
import path from 'node:path';

const dir = path.dirname(new URL(import.meta.url).pathname);
const out = process.argv[2] || path.join(dir, 'dist', 'worker-route.js');
const files = {
  '': ['index.html', 'text/html; charset=utf-8'],
  'index.html': ['index.html', 'text/html; charset=utf-8'],
  'app.mjs': ['app.mjs', 'text/javascript; charset=utf-8'],
  'shift-close-core.mjs': ['shift-close-core.mjs', 'text/javascript; charset=utf-8'],
  'sw.js': ['sw.js', 'text/javascript; charset=utf-8'],
  'manifest.webmanifest': ['manifest.webmanifest', 'application/manifest+json; charset=utf-8'],
  'mz-mark.svg': ['mz-mark.svg', 'image/svg+xml'],
};
// نسخة الموقع بلا صور PNG لتصغير العامل: الأيقونة SVG فقط.
const siteEdits = {
  'index.html': t => t.replace(/<link rel="apple-touch-icon"[^>]*>\n?/, ''),
  'manifest.webmanifest': t => JSON.stringify({ ...JSON.parse(t), icons: [{ src: 'mz-mark.svg', sizes: 'any', type: 'image/svg+xml' }] }),
  'sw.js': t => t.replace(", './icon-192.png'", ''),
};
const assets = {};
for (const [route, [file, type]] of Object.entries(files)) {
  const buf = fs.readFileSync(path.join(dir, file));
  const edit = siteEdits[file] || (t => t);
  assets[route] = [edit(buf.toString('utf8')), type, 0];
  if (edit !== siteEdits[file] && /icon-192|icon-512/.test(assets[route][0]) && file !== 'README.md') throw Error('PNG reference left in ' + file);
}
const snippet = `
// --- MZcode: إقفال الوردية، التطبيق المجاني على /explore/shift-close/ (أضيف 2026-12-15) ---
const shiftCloseAssets = ${JSON.stringify(assets)};
const shiftCloseCsp = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; object-src 'none'";
function shiftCloseRoute(request) {
  const u = new URL(request.url);
  if (u.pathname !== '/explore/shift-close' && !u.pathname.startsWith('/explore/shift-close/')) return null;
  if (!['GET', 'HEAD'].includes(request.method)) return new Response('Method not allowed', {status: 405, headers: {Allow: 'GET, HEAD'}});
  if (u.pathname === '/explore/shift-close') return Response.redirect('https://mzcodehub.com/explore/shift-close/', 301);
  const name = u.pathname.slice('/explore/shift-close/'.length);
  if (!Object.hasOwn(shiftCloseAssets, name)) return null;
  const [body, type, binary] = shiftCloseAssets[name];
  const bytes = binary ? Uint8Array.from(atob(body), c => c.charCodeAt(0)) : body;
  return new Response(request.method === 'HEAD' ? null : bytes, {headers: {
    'Content-Type': type,
    'Cache-Control': name === 'sw.js' || name === '' || name === 'index.html' ? 'no-cache' : 'public, max-age=300',
    'Content-Security-Policy': shiftCloseCsp,
    'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin',
    'X-MZ-Release': 'shift-close-20261215',
  }});
}
export default {fetch: request => shiftCloseRoute(request) || newHomepage(request, handle, approvedHomepage)};
`;
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, snippet);
console.log(out, snippet.length);

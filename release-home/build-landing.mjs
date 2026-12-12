// Writes build/landing.mjs, the single module deployed as the mzcodehub-intro Worker.
import fs from 'node:fs';
const here = new URL('./', import.meta.url);
const read = name => fs.readFileSync(new URL(name, here), 'utf8');
const pages = JSON.parse(read('landing-pages.json'));
const template = pages['/explore/trust'];
const part = re => { const m = template.match(re); if (!m) throw Error('Template part missing: ' + re); return m[0]; };
const mail = 'mailto:info@mzcodehub.com?subject=' + encodeURIComponent('تواصل مع MZcode Hub');
const notFound = part(/^[\s\S]*?<\/style>/)
  .replace(/<title>[\s\S]*?<\/title>/, '<title>الصفحة غير متاحة | MZcode Hub</title>')
  .replace(/<meta name="description"[^>]*>/, '<meta name="description" content="الرابط غير موجود أو أن الصفحة متوقفة مؤقتًا.">')
  .replace(/<link rel="canonical"[^>]*>/, '<meta name="robots" content="noindex">')
  + '</head><body><a class="skip" href="#main">تخطّ إلى المحتوى</a>'
  + part(/<header[\s\S]*?<\/header>/).replace(/ aria-current="page"/g, '')
  + '<main class="wrap" id="main"><section class="subhero"><span class="eyebrow">404</span><h1>الصفحة غير متاحة</h1>'
  + '<p>الرابط غير موجود، أو أن الصفحة متوقفة مؤقتًا أثناء تحديث الموقع.</p>'
  + '<div class="buttons"><a class="btn primary" href="/">الصفحة الرئيسية</a><a class="btn" href="/explore/market">السوق</a><a class="btn" href="' + mail + '">راسلنا</a></div></section></main>'
  + part(/<footer[\s\S]*?<\/footer>/) + '</body></html>';
const fill = (src, marker, value) => { if (!src.includes(marker)) throw Error('Marker missing: ' + marker); return src.replace(marker, () => JSON.stringify(value)); };
let out = read('landing-src.mjs');
out = fill(out, '/* PAGES */ {}', pages);
out = fill(out, "/* HOMEPAGE */ ''", read('index.html'));
out = fill(out, "/* NOT_FOUND */ ''", notFound);
out = fill(out, "/* SITEMAP */ ''", read('sitemap.xml'));
fs.mkdirSync(new URL('../build/', here), {recursive:true});
fs.writeFileSync(new URL('../build/landing.mjs', here), out);
console.log('Built build/landing.mjs ' + Buffer.byteLength(out) + ' bytes');

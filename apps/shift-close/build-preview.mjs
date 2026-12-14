// يجمع التطبيق في ملف HTML واحد للمعاينة أو الإرسال كملف (بلا خادم ولا عامل خدمة).
// الاستخدام: node apps/shift-close/build-preview.mjs [مسار الإخراج]
import fs from 'node:fs';
import path from 'node:path';

const dir = path.dirname(new URL(import.meta.url).pathname);
const read = f => fs.readFileSync(path.join(dir, f), 'utf8');
const out = process.argv[2] || path.join(dir, 'dist', 'shift-close-preview.html');

const core = read('shift-close-core.mjs').replace(/^export\s+/gm, '');
const app = read('app.mjs').replace(/^import[\s\S]*?from '\.\/shift-close-core\.mjs';\n/m, '');
if (/^\s*(import|export)\s/m.test(core + app)) throw Error('Unbundled module syntax left in preview');
const mark = 'data:image/svg+xml;base64,' + Buffer.from(read('mz-mark.svg')).toString('base64');

let html = read('index.html')
  .replace('<html lang="ar" dir="rtl">', '<html lang="ar" dir="rtl" data-preview>')
  .replace(/<link rel="manifest"[^>]*>\n?/, '')
  .replace(/<link rel="apple-touch-icon"[^>]*>\n?/, '')
  .replaceAll('src="mz-mark.svg"', `src="${mark}"`)
  .replaceAll('href="mz-mark.svg"', `href="${mark}"`)
  .replace('<script type="module" src="app.mjs"></script>', () => `<script>\n(()=>{\n${core}\n${app}\n})();\n</script>`);
if (html.includes('src="app.mjs"')) throw Error('Script inline failed');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, html);
console.log(out, html.length);

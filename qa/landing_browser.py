"""Browser QA for the landing worker (Chromium via Playwright).
Run: npm test && python3 qa/landing_browser.py [screenshot_dir]"""
import os, sqlite3, subprocess, sys, tempfile, time, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
PORT = 8796
BASE = f'http://127.0.0.1:{PORT}'
SIZES = [(1440, 900), (1024, 768), (768, 1024), (701, 900), (412, 915), (390, 844), (360, 800), (320, 640)]
shots = Path(sys.argv[1]) if len(sys.argv) > 1 else None
results = []

def check(name, ok, detail=''):
    results.append((name, bool(ok)))
    if not ok:
        print('FAIL', name, detail)

tmp = tempfile.mkdtemp()
database = os.path.join(tmp, 'qa.db')
server = subprocess.Popen(['node', str(ROOT / 'qa/landing-serve.mjs'), str(PORT), database], cwd=ROOT,
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
try:
    for _ in range(100):
        try:
            urllib.request.urlopen(BASE + '/', timeout=1)
            break
        except OSError:
            time.sleep(0.1)
    with sync_playwright() as p:
        browser = p.chromium.launch()

        def open_page(w, h):
            page = browser.new_page(viewport={'width': w, 'height': h})
            page.errors, page.external, page.posts = [], [], []
            page.on('pageerror', lambda e: page.errors.append(str(e)))
            page.on('console', lambda m: m.type == 'error' and page.errors.append(m.text))
            page.on('request', lambda r: r.method == 'POST' and page.posts.append(r.url))
            def route(r):
                if r.request.url.startswith((BASE, 'data:')):
                    r.continue_()
                else:
                    page.external.append(r.request.url)
                    r.abort()
            page.route('**/*', route)
            return page

        for w, h in SIZES:
            tag = f'{w}x{h}'
            page = open_page(w, h)
            response = page.goto(BASE + '/', wait_until='networkidle')
            check(f'{tag} status', response.status == 200)
            check(f'{tag} no horizontal overflow', page.evaluate('document.documentElement.scrollWidth<=innerWidth'))
            check(f'{tag} emblem loads', page.evaluate('[...document.images].length===2&&[...document.images].every(i=>i.naturalWidth>0)'))
            login = page.locator('.mz-login')
            box = login.bounding_box()
            check(f'{tag} login visible', login.is_visible() and box['height'] >= 44 and box['x'] >= 0
                  and box['x'] + box['width'] <= w and login.get_attribute('href') == '/ghazlh', box)
            if w <= 700:
                mids = page.eval_on_selector_all('.mz-brand,.mz-login,.mz-mobile-menu summary',
                    'a=>a.map(e=>{const b=e.getBoundingClientRect();return b.top+b.height/2})')
                check(f'{tag} header fits one row', max(mids) - min(mids) < 6, mids)
                edges = page.eval_on_selector_all('.mz-brand,.mz-login,.mz-mobile-menu summary',
                    'a=>a.map(e=>{const b=e.getBoundingClientRect();return [b.left,b.right]})')
                check(f'{tag} header keeps side margins', all(l >= 14 and r <= w - 14 for l, r in edges), edges)
            check(f'{tag} no floating assistant', page.locator('#mz-assistant-root,#mz-bot-trigger').count() == 0)
            if shots and w in (1440, 390, 320):
                page.screenshot(path=str(shots / f'live-{w}.png'), full_page=w != 320)
            if w <= 700:
                menu = page.locator('.mz-mobile-menu')
                page.click('.mz-mobile-menu summary')
                heights = page.eval_on_selector_all('.mz-mobile-menu a', 'a=>a.map(e=>e.getBoundingClientRect().height)')
                check(f'{tag} menu opens with 44px links', menu.evaluate('m=>m.open') and min(heights) >= 44)
                panel = page.locator('.mz-mobile-menu nav').bounding_box()
                check(f'{tag} menu panel stays on screen', panel['x'] >= 0 and panel['x'] + panel['width'] <= w, panel)
                page.click('.mz-mobile-menu a[href="#contact"]')
                check(f'{tag} menu closes after choice', not menu.evaluate('m=>m.open') and page.url.endswith('#contact'))
                page.click('.mz-mobile-menu summary')
                page.keyboard.press('Escape')
                check(f'{tag} menu closes with Escape', not menu.evaluate('m=>m.open'))
            check(f'{tag} no page or CSP errors', not page.errors, page.errors)
            check(f'{tag} no external requests', not page.external, page.external)
            page.close()

        def rows():
            return sqlite3.connect(database).execute('select count(*) from mz_contact_requests').fetchone()[0]

        def send(page, message, reply):
            page.goto(BASE + '/', wait_until='networkidle')
            page.fill('#message', message)
            page.fill('#reply', reply)

        page = open_page(390, 844)
        for label, reply, expected in [('email', 'test@example.com', 1), ('saudi mobile', '0500000000', 2)]:
            send(page, 'رسالة اختبار محلية ' + label, reply)
            before = len(page.posts)
            page.dblclick('#send-message')
            page.wait_for_selector('#contact-status:has-text("MZ-")')
            page.wait_for_timeout(500)
            check(f'form {label} saved once', rows() == expected and len(page.posts) - before == 1)
        send(page, 'رسالة بمدخل رد غير صالح', 'abc')
        before = len(page.posts)
        page.click('#send-message')
        page.wait_for_timeout(700)
        check('invalid reply sends nothing', len(page.posts) == before and rows() == 2)
        check('no errors in valid form flow', not page.errors, page.errors)
        send(page, 'رسالة اختبار فشل مؤقت', 'test@example.com')
        page.route('**/api/contact', lambda r: r.fulfill(status=503, content_type='application/json', body='{"ok":false}'))
        page.click('#send-message')
        page.wait_for_selector('#contact-status.error')
        check('failure keeps the message', page.input_value('#message') == 'رسالة اختبار فشل مؤقت' and rows() == 2)
        page.unroute('**/api/contact')
        page.click('#send-message')
        page.wait_for_selector('#contact-status:has-text("MZ-")')
        check('retry saves one row', rows() == 3)
        for path, heading in [('/privacy', 'سياسة الخصوصية'), ('/terms', 'شروط الاستخدام')]:
            response = page.goto(BASE + path)
            check(f'{path} reaches the legal page', response.status == 200 and heading in page.inner_text('h1'))
        browser.close()
finally:
    server.terminate()
passed = sum(ok for _, ok in results)
print(f'{passed}/{len(results)} checks passed')
sys.exit(0 if passed == len(results) else 1)

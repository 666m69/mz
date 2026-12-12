import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

execFileSync(process.execPath, [new URL('../release-home/build-landing.mjs', import.meta.url).pathname]);
const landing = (await import(new URL('../build/landing.mjs', import.meta.url).href)).default;
const get = (path, init) => landing.fetch(new Request('https://mzcodehub.com' + path, init));
const pages = JSON.parse(fs.readFileSync(new URL('../release-home/landing-pages.json', import.meta.url), 'utf8'));
const homepage = fs.readFileSync(new URL('../release-home/index.html', import.meta.url), 'utf8');

function allowsAnalytics(policy) {
  const directive = name => (policy.split(';').map(s => s.trim()).find(s => s.startsWith(name + ' ')) || '').split(/\s+/);
  return directive('script-src').includes('https://static.cloudflareinsights.com') &&
    directive('connect-src').includes('https://cloudflareinsights.com') && directive('connect-src').includes("'self'");
}

test('homepage is unchanged, keeps its script hash and allows Cloudflare Web Analytics', async () => {
  const res = await get('/');
  assert.equal(res.status, 200);
  assert.equal(await res.text(), homepage);
  const policy = res.headers.get('content-security-policy');
  assert.match(policy, /script-src 'sha256-[A-Za-z0-9+/]+=*' https:\/\/static\.cloudflareinsights\.com/);
  assert.ok(allowsAnalytics(policy));
  assert.match(policy, /default-src 'none'/);
  assert.match(policy, /frame-ancestors 'none'/);
});

test('every existing /explore page still answers 200 with its content and allows analytics', async () => {
  for (const [path, html] of Object.entries(pages)) {
    const res = await get(path);
    assert.equal(res.status, 200, path);
    assert.equal(await res.text(), html, path);
    assert.ok(allowsAnalytics(res.headers.get('content-security-policy')), path);
  }
  const legal = await get('/?legal=privacy');
  assert.equal(await legal.text(), pages['/explore/privacy']);
});

test('maintenance target and unknown addresses return a real 404 that is not indexed', async () => {
  for (const path of ['/maintenance.html', '/explore/this-page-does-not-exist-12345']) {
    const res = await get(path);
    assert.equal(res.status, 404, path);
    assert.equal(res.headers.get('x-robots-tag'), 'noindex');
    const html = await res.text();
    assert.match(html, /<title>الصفحة غير متاحة \| MZcode Hub<\/title>/);
    assert.match(html, /<meta name="robots" content="noindex">/);
    assert.doesNotMatch(html, /rel="canonical"/);
    assert.match(html, /href="\/"/);
    assert.ok(allowsAnalytics(res.headers.get('content-security-policy')));
  }
  const head = await get('/maintenance.html', {method:'HEAD'});
  assert.equal(head.status, 404);
  assert.equal(await head.text(), '');
});

test('sitemap lists only public pages that answer today, and matches the Pages copy', async () => {
  const res = await get('/sitemap.xml');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /application\/xml/);
  const xml = await res.text();
  assert.equal(xml, fs.readFileSync(new URL('../site/sitemap.xml', import.meta.url), 'utf8'));
  const urls = [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map(m => m[1]);
  assert.equal(new Set(urls).size, urls.length);
  for (const url of urls) assert.ok(url.startsWith('https://mzcodehub.com/'), url);
  for (const path of Object.keys(pages)) assert.ok(urls.includes('https://mzcodehub.com' + path), path);
  for (const closed of ['/privacy', '/terms', '/about/', '/idea', '/idea/demo', '/projects/', '/coreresto/', '/tools/', '/tools/menu/'])
    assert.ok(!urls.includes('https://mzcodehub.com' + closed), closed);
});

test('redirects, method limits and www canonicalisation keep their behaviour', async () => {
  assert.equal((await get('/explore')).headers.get('location'), 'https://mzcodehub.com/explore/');
  assert.equal((await get('/explore/tools')).headers.get('location'), 'https://mzcodehub.com/explore/#tech');
  assert.equal((await get('/explore/market', {method:'POST'})).status, 405);
  const www = await landing.fetch(new Request('https://www.mzcodehub.com/explore/market'));
  assert.equal(www.status, 308);
  assert.equal(www.headers.get('location'), 'https://mzcodehub.com/explore/market');
});

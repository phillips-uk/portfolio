// Cloudflare Web Analytics beacon (23 Dec 2026, group decision D10, cookieless statistics): /consent.js loads it with the
// site's statistics rules: a token set, the live site, a public page (the tag withGtm adds), a real input, statistics not
// turned off, not an automated browser, never /admin, /desk or /tools/, once a page.
//   node --test cloudflare/test/cf-beacon.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { CONSENT_TAG, CONSENT_TAG_PUBLIC } from '../src/consent.js';

const SRC = fs.readFileSync(new URL('../../consent.js', import.meta.url), 'utf8');
const TOKEN_RE = /var CF_BEACON_TOKEN = "[0-9a-f]*";/;

function browser(href, { token = 'abc123', stats = true, input = true, publicTag = true, webdriver = false, trusted = true } = {}) {
  assert.match(SRC, TOKEN_RE, 'consent.js declares CF_BEACON_TOKEN');
  const code = SRC.replace(TOKEN_RE, `var CF_BEACON_TOKEN = "${token}";`);
  const loc = new URL(href);
  const scripts = [], winL = {};
  const node = () => ({ appendChild() {}, setAttribute() {}, classList: { add() {}, remove() {} }, addEventListener() {}, style: {} });
  const document = {
    readyState: 'complete', visibilityState: 'visible', cookie: '',
    currentScript: { hasAttribute: n => publicTag && n === 'data-stats-beacon' },
    head: { appendChild: s => scripts.push(s) }, body: node(), documentElement: node(),
    createElement: () => { const a = {}; return Object.assign(node(), { attrs: a, setAttribute: (k, v) => { a[k] = v; } }); },
    createTextNode: () => ({}), getElementById: () => null,
    querySelector: sel => (/cloudflareinsights/.test(sel) ? scripts.find(s => /cloudflareinsights/.test(s.src || '')) || null : null),
    addEventListener() {}, removeEventListener() {},
  };
  const win = {
    location: { hostname: loc.hostname, pathname: loc.pathname, protocol: loc.protocol, href: loc.href },
    document, navigator: { webdriver }, phConsent: { stats, chosen: true, version: '2026-11-22a' }, dataLayer: [],
    addEventListener: (t, fn) => { (winL[t] = winL[t] || []).push(fn); },
    removeEventListener: (t, fn) => { winL[t] = (winL[t] || []).filter(f => f !== fn); },
    requestAnimationFrame() {}, setTimeout() {}, clearTimeout() {}, fetch: () => Promise.resolve({ ok: true }), JSON,
  };
  win.window = win;
  const ctx = vm.createContext(win);
  vm.runInContext(code, ctx);
  const fire = (type = 'wheel') => (winL[type] || []).slice().forEach(fn => fn({ type, isTrusted: trusted }));
  if (input) fire();
  const beacons = () => scripts.filter(s => s.src === 'https://static.cloudflareinsights.com/beacon.min.js');
  return { beacons, fire };
}

test('a real visitor on a live public page gets one beacon with the token', () => {
  const b = browser('https://www.phillips-uk.com/web-design/');
  assert.equal(b.beacons().length, 1);
  assert.equal(b.beacons()[0].type, 'module');
  assert.deepEqual(JSON.parse(b.beacons()[0].attrs['data-cf-beacon']), { token: 'abc123' });
  b.fire('pointermove'); b.fire('keydown');
  assert.equal(b.beacons().length, 1, 'once a page');
  assert.equal(browser('https://phillips-uk.com/').beacons().length, 1, 'apex too');
});

test('nothing loads without a token, before input, or from a script-made event', () => {
  assert.equal(browser('https://www.phillips-uk.com/', { token: '' }).beacons().length, 0);
  assert.equal(browser('https://www.phillips-uk.com/', { input: false }).beacons().length, 0);
  assert.equal(browser('https://www.phillips-uk.com/', { trusted: false }).beacons().length, 0);
});

test('nothing loads with statistics off or in an automated browser', () => {
  assert.equal(browser('https://www.phillips-uk.com/', { stats: false }).beacons().length, 0);
  assert.equal(browser('https://www.phillips-uk.com/', { webdriver: true }).beacons().length, 0);
});

test('nothing loads on invite pages, admin, desk, tools, or off the live site', () => {
  assert.equal(browser('https://www.phillips-uk.com/rate-card', { publicTag: false }).beacons().length, 0);
  for (const p of ['/admin', '/admin/site/frame', '/desk/', '/tools/x']) assert.equal(browser('https://www.phillips-uk.com' + p).beacons().length, 0, p);
  assert.equal(browser('http://localhost:8787/').beacons().length, 0);
  assert.equal(browser('https://phillips-uk.example/').beacons().length, 0);
});

test('only the public pages tag carries the beacon switch', () => {
  assert.match(CONSENT_TAG_PUBLIC, /data-stats-beacon/);
  assert.doesNotMatch(CONSENT_TAG, /data-stats-beacon/);
  const worker = fs.readFileSync(new URL('../src/worker.js', import.meta.url), 'utf8');
  assert.match(worker, /GTM_HEAD\) \+ CONSENT_TAG_PUBLIC/);
});

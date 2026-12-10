// The front door to the Site Platform (cloudflare/src/front-door.js): the 27 word pages, /office and /_p/ go to the
// phillips-site Worker through the PHILLIPS_SITE binding; pages come back tagged (GTM and the banner); the off switch
// and a failing platform send pages back to today's files. A fake site Worker: no network, no credentials.
// Run: node cloudflare/test/front-door.test.mjs
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { FRONT_PAGES, frontKind, frontDoor, frontDoorOn } from '../src/front-door.js';

const ORIGIN = 'https://www.phillips-uk.com';
const HTML = { 'Content-Type': 'text/html; charset=utf-8' };

function site({ fail = false, status = 200 } = {}) {
  const seen = [];
  return {
    seen,
    async fetch(req) {
      const body = req.method === 'GET' || req.method === 'HEAD' ? '' : await req.text();
      seen.push({ url: req.url, method: req.method, cookie: req.headers.get('Cookie'), body, redirect: req.redirect });
      if (fail) throw new Error('down');
      const path = new URL(req.url).pathname;
      if (path === '/office') return new Response(null, { status: 302, headers: { Location: '/office/sign-in' } });
      if (path === '/office/sign-in') return new Response('<html><head></head><body>Sign in</body></html>', { status: 200, headers: HTML });
      if (path === '/_p/v') return new Response(null, { status: 204 });
      return new Response(`<html><head></head><body>platform ${path}</body></html>`, { status, headers: HTML });
    },
  };
}
const tag = async res => { const t = await res.text(); return new Response(t.replace('<head>', '<head><!--GTM-->'), { status: res.status, headers: res.headers }); };
async function go(env, path, init = {}, extra = {}) {
  const req = new Request(ORIGIN + path, { ...init, ...(init.body ? { duplex: 'half' } : {}) });
  return frontDoor(req, new URL(req.url), env, { tag, ...extra });
}

// The list: 27 pages, matching the platform's site config when that checkout is on this Mac
assert.equal(FRONT_PAGES.length, 27);
assert.equal(new Set(FRONT_PAGES).size, 27);
const cfgPaths = [
  join(homedir(), 'Developer/site-platform/.claude/worktrees/word-coverage-5ecd3f/sites/phillips/site.config.js'),
  join(homedir(), 'Developer/site-platform/sites/phillips/site.config.js'),
];
const cfgPath = cfgPaths.find(existsSync);
if (cfgPath) {
  const cfg = (await import(pathToFileURL(cfgPath).href)).default;
  assert.deepEqual([...FRONT_PAGES].sort(), cfg.pages.map(p => p.path).sort(), 'FRONT_PAGES matches site.config.js pages');
} else console.log('front-door: site-platform checkout not found, list check skipped');

// Which addresses go to the platform
for (const p of ['/', '/about', '/about/', '/guides/', '/guides/google-shopping-feed/', '/free-checks/shopify', '/terms/']) assert.equal(frontKind(p), 'page', p);
for (const p of ['/office', '/office/', '/office/website', '/office/sign-in']) assert.equal(frontKind(p), 'office', p);
for (const p of ['/_p/v', '/_p/ping']) assert.equal(frontKind(p), 'platform', p);
for (const p of ['/admin', '/updates/', '/website-check/', '/google-ads-audit', '/agency.css', '/about/index.html', '/about.html', '/guides/x',
  '/officer', '/_p', '/enquiry', '/expansion-website', '/free-checks/trades/extra', '/index.html', '/r/abc', '//about']) assert.equal(frontKind(p), null, p);

// The switch: on only with the binding, and the FRONT_DOOR var turns it off
assert.equal(frontDoorOn({}), false);
assert.equal(frontDoorOn({ PHILLIPS_SITE: site() }), true);
assert.equal(frontDoorOn({ PHILLIPS_SITE: site(), FRONT_DOOR: 'off' }), false);
assert.equal(frontDoorOn({ PHILLIPS_SITE: site(), FRONT_DOOR: 'OFF' }), false);
{
  const env = { PHILLIPS_SITE: site(), FRONT_DOOR: 'off' };
  for (const p of ['/', '/about/', '/office', '/_p/v']) assert.equal(await go(env, p), null, 'off: ' + p);
  assert.equal(env.PHILLIPS_SITE.seen.length, 0);
  assert.equal(await go({}, '/about/'), null, 'no binding: today\'s files');
}

// A page: asked without the trailing slash, tagged on the way out, only the platform's own cookies sent
{
  const env = { PHILLIPS_SITE: site() };
  const res = await go(env, '/about/?x=1', { headers: { Cookie: 'ph_admin=secret; sp_session=abc; ph_consent=1; sp_x=2' } });
  assert.equal(res.status, 200);
  const body = await res.text();
  assert.match(body, /<!--GTM-->/);
  assert.match(body, /platform \/about/);
  const s = env.PHILLIPS_SITE.seen[0];
  assert.equal(s.url, ORIGIN + '/about?x=1');
  assert.equal(s.cookie, 'sp_session=abc; sp_x=2');
  assert.equal(s.redirect, 'manual');

  await go(env, '/');
  assert.equal(env.PHILLIPS_SITE.seen[1].url, ORIGIN + '/');
  await go(env, '/guides/fix-performance-max-assets/', { headers: { Cookie: 'ph_admin=secret' } });
  assert.equal(env.PHILLIPS_SITE.seen[2].url, ORIGIN + '/guides/fix-performance-max-assets');
  assert.equal(env.PHILLIPS_SITE.seen[2].cookie, null);
}

// One address per page, as today: /about to /about/, query kept, without asking the platform
{
  const env = { PHILLIPS_SITE: site() };
  const res = await go(env, '/about?utm_source=x');
  assert.equal(res.status, 301);
  assert.equal(res.headers.get('Location'), ORIGIN + '/about/?utm_source=x');
  assert.equal(env.PHILLIPS_SITE.seen.length, 0);
}

// A page posted to (no page takes a POST): left to this Worker, as today
{
  const env = { PHILLIPS_SITE: site() };
  assert.equal(await go(env, '/about/', { method: 'POST', body: 'x' }), null);
  assert.equal(env.PHILLIPS_SITE.seen.length, 0);
}

// The caller's finish step runs before tagging (the /guides latest-issue card)
{
  const env = { PHILLIPS_SITE: site() };
  const finish = async res => new Response((await res.text()).replace('platform', 'finished'), { status: res.status, headers: res.headers });
  const body = await (await go(env, '/guides/', {}, { finish })).text();
  assert.match(body, /finished \/guides/);
  assert.match(body, /<!--GTM-->/);
}

// The platform down or answering an error for a page: today's file instead (null), never an error page
assert.equal(await go({ PHILLIPS_SITE: site({ fail: true }) }, '/about/'), null);
assert.equal(await go({ PHILLIPS_SITE: site({ status: 500 }) }, '/about/'), null);
assert.equal(await go({ PHILLIPS_SITE: site({ status: 404 }) }, '/about/'), null);

// The office: passed through as it is (its redirect, its cookies), not tagged, never indexed
{
  const env = { PHILLIPS_SITE: site() };
  const res = await go(env, '/office', { headers: { Cookie: 'ph_admin=secret; sp_session=abc' } });
  assert.equal(res.status, 302);
  assert.equal(res.headers.get('Location'), '/office/sign-in');
  assert.equal(res.headers.get('X-Robots-Tag'), 'noindex, nofollow');
  assert.equal(env.PHILLIPS_SITE.seen[0].url, ORIGIN + '/office');
  assert.equal(env.PHILLIPS_SITE.seen[0].cookie, 'sp_session=abc');
  const page = await go(env, '/office/sign-in');
  assert.doesNotMatch(await page.text(), /GTM/);
  // a form post keeps its body
  await go(env, '/office/sign-in', { method: 'POST', body: 'email=a%40b.c', headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
  assert.equal(env.PHILLIPS_SITE.seen[2].method, 'POST');
  assert.equal(env.PHILLIPS_SITE.seen[2].body, 'email=a%40b.c');
  // the office down: a plain 503, never today's files (there are none)
  const down = await go({ PHILLIPS_SITE: site({ fail: true }) }, '/office');
  assert.equal(down.status, 503);
}

// The platform's own routes (a page counting its view)
{
  const env = { PHILLIPS_SITE: site() };
  const res = await go(env, '/_p/v', { method: 'POST', body: '{"p":"/"}' });
  assert.equal(res.status, 204);
  assert.equal(env.PHILLIPS_SITE.seen[0].body, '{"p":"/"}');
}

console.log('front-door: all passed');

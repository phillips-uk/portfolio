// The front door to the Site Platform (cloudflare/src/front-door.js): the 23 word pages and /_p/ go to the
// phillips-site Worker through the PHILLIPS_SITE binding; pages come back tagged (GTM and the banner); the off switch
// and a failing platform send pages back to today's files. A fake site Worker: no network, no credentials.
// Run: node cloudflare/test/front-door.test.mjs
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { FRONT_PAGES, frontKind, frontDoor, frontDoorOn, frontOld } from '../src/front-door.js';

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

// The list: 23 pages, matching the platform's site config when that checkout is on this Mac
assert.equal(FRONT_PAGES.length, 23);
assert.equal(new Set(FRONT_PAGES).size, 23);
// The platform's list as pushed (origin/main), not a local checkout that may be behind (13 Dec 2026: a stale worktree
// still had the four folded industry pages). Read-only: git show into a temp file, then import it.
const SP = join(homedir(), 'Developer/site-platform');
let cfgSrc = null;
if (existsSync(SP)) { try { cfgSrc = execFileSync('git', ['-C', SP, 'show', 'origin/main:sites/phillips/site.config.js'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch { cfgSrc = null; } }
if (cfgSrc) {
  const tmp = join(mkdtempSync(join(tmpdir(), 'front-door-')), 'site.config.mjs');
  writeFileSync(tmp, cfgSrc);
  const cfg = (await import(pathToFileURL(tmp).href)).default;
  assert.deepEqual([...FRONT_PAGES].sort(), cfg.pages.map(p => p.path).sort(), 'FRONT_PAGES matches site.config.js pages on site-platform origin/main');
} else console.log('front-door: site-platform checkout not found, list check skipped');

// Which addresses go to the platform
for (const p of ['/', '/about', '/about/', '/guides/', '/guides/google-shopping-feed/', '/free-checks', '/terms/']) assert.equal(frontKind(p), 'page', p);
for (const p of ['/_p/v', '/_p/ping', '/_p/editor/editor.js']) assert.equal(frontKind(p), 'platform', p);
for (const p of ['/admin', '/updates/', '/website-check/', '/google-ads-audit', '/agency.css', '/about/index.html', '/about.html', '/guides/x',
  '/office', '/office/', '/office/sign-in', '/officer', '/_p', '/enquiry', '/expansion-website', '/free-checks/trades', '/free-checks/trades/extra', '/index.html', '/r/abc', '//about']) assert.equal(frontKind(p), null, p);

// The switch: on only with the binding, and the FRONT_DOOR var turns it off
assert.equal(frontDoorOn({}), false);
assert.equal(frontDoorOn({ PHILLIPS_SITE: site() }), true);
assert.equal(frontDoorOn({ PHILLIPS_SITE: site(), FRONT_DOOR: 'off' }), false);
assert.equal(frontDoorOn({ PHILLIPS_SITE: site(), FRONT_DOOR: 'OFF' }), false);
{
  const env = { PHILLIPS_SITE: site(), FRONT_DOOR: 'off' };
  for (const p of ['/', '/about/', '/_p/v']) assert.equal(await go(env, p), null, 'off: ' + p);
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

// /office is closed for phillips-uk.com (11 Dec 2026): the admin is the office; the platform is never asked
{
  const env = { PHILLIPS_SITE: site() };
  for (const p of ['/office', '/office/sign-in']) assert.equal(await go(env, p), null, p);
  assert.equal(env.PHILLIPS_SITE.seen.length, 0);
}

// The platform's own routes (a page counting its view)
{
  const env = { PHILLIPS_SITE: site() };
  const res = await go(env, '/_p/v', { method: 'POST', body: '{"p":"/"}' });
  assert.equal(res.status, 204);
  assert.equal(res.headers.get('X-Robots-Tag'), 'noindex, nofollow');
  assert.equal((await go({ PHILLIPS_SITE: site({ fail: true }) }, '/_p/v', { method: 'POST', body: '{}' })).status, 503);
  assert.equal(env.PHILLIPS_SITE.seen[0].body, '{"p":"/"}');
}

// Old addresses (Editor E24): an address nothing here answers is asked of the platform once; only its move comes back
{
  const moving = { seen: [], async fetch(req) { this.seen.push(req.url); const p = new URL(req.url).pathname; return p === '/our-services.html' ? new Response(null, { status: 301, headers: { Location: '/web-design/' } }) : new Response('Not found', { status: 404 }); } };
  const env = { PHILLIPS_SITE: moving };
  const r = await frontOld(new Request(ORIGIN + '/our-services.html'), new URL(ORIGIN + '/our-services.html'), env);
  assert.equal(r.status, 301); assert.equal(r.headers.get('Location'), '/web-design/');
  assert.equal(await frontOld(new Request(ORIGIN + '/nothing'), new URL(ORIGIN + '/nothing'), env), null);
  assert.equal(await frontOld(new Request(ORIGIN + '/x', { method: 'POST', body: 'a' }), new URL(ORIGIN + '/x'), env), null);
  assert.equal(await frontOld(new Request(ORIGIN + '/x'), new URL(ORIGIN + '/x'), { PHILLIPS_SITE: site({ fail: true }) }), null);
  assert.equal(moving.seen.length, 2);
}

console.log('front-door: all passed');

// The Expansion website demo at /expansion-website (rate-card.js, mountedSite): every request goes to the site
// platform's expansion-demo Worker through the EXPANSION_SITE binding, opened by an invite link made in /admin.
// Stubbed R2 and a fake site Worker: no network, no credentials.
// Run: node --import ./cloudflare/test/html-loader.mjs cloudflare/test/mounted-site.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mountedKey, mountedSite, rateCard, PAGES, invitePages } from '../src/rate-card.js';

const ORIGIN = 'https://www.phillips-uk.com';
const day = 86400000;
const iso = ms => new Date(Date.now() + ms).toISOString();
const BROWSER = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';

// R2 with etags, as updateInvite needs them
function bucket() {
  const m = new Map();
  let n = 0;
  return {
    m,
    async get(k) { const v = m.get(k); return v ? { etag: v.etag, json: async () => JSON.parse(v.body) } : null; },
    async put(k, body, opts = {}) {
      const cur = m.get(k);
      if (opts.onlyIf && opts.onlyIf.etagMatches && (!cur || cur.etag !== opts.onlyIf.etagMatches)) return null;
      m.set(k, { body: String(body), etag: 'e' + (++n) });
      return {};
    },
    async list({ prefix }) { return { objects: [...m.keys()].filter(k => k.startsWith(prefix)).map(key => ({ key })), truncated: false }; },
  };
}

// The site Worker: keeps what it was sent, and answers as the real one does (closed without "ok", except its open paths)
function site() {
  const seen = [];
  return {
    seen,
    async fetch(req) {
      const body = req.method === 'GET' || req.method === 'HEAD' ? '' : await req.text();
      seen.push({ url: req.url, method: req.method, cookie: req.headers.get('Cookie'), invite: req.headers.get('x-ph-invite'), body, headers: req.headers });
      const path = new URL(req.url).pathname;
      if (path.startsWith('/expansion-website/img/email/')) return new Response('PNG', { status: 200, headers: { 'Content-Type': 'image/png' } });
      if (path === '/expansion-website/family/weekly') return new Response('<html><head></head><body>Switched off</body></html>', { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
      if (req.headers.get('x-ph-invite') !== 'ok') return new Response(null, { status: 403, headers: { 'x-sp-gate': 'closed' } });
      if (path === '/expansion-website/own-403') return new Response('nope', { status: 403 });
      if (path === '/expansion-website/office') return new Response(null, { status: 302, headers: { Location: '/expansion-website/office/today', 'Set-Cookie': 'sp_session=new; Path=/expansion-website; HttpOnly' } });
      if (path.startsWith('/expansion-website/assets/')) return new Response('body{}', { status: 200, headers: { 'Content-Type': 'text/css' } });
      return new Response('<!DOCTYPE html><html><head><title>Expansion</title></head><body>Welcome</body></html>', {
        status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'x-robots-tag': 'noindex', 'Set-Cookie': 'sp_seen=1; Path=/expansion-website' },
      });
    },
  };
}

async function setup(invites = []) {
  const env = { BLOBS: bucket(), EXPANSION_SITE: site() };
  for (const inv of invites) await env.BLOBS.put('rate-card-invites/' + inv.token + '.json', JSON.stringify(inv));
  return env;
}
function ctx() {
  const jobs = [];
  return { jobs, waitUntil(p) { jobs.push(p); }, done: () => Promise.all(jobs) };
}
async function open(env, path, init = {}) {
  const c = ctx();
  const req = new Request(ORIGIN + path, { ...init, ...(init.body ? { duplex: 'half' } : {}) });
  const url = new URL(req.url);
  const key = mountedKey(url.pathname);
  assert.ok(key, 'mounted path ' + path);
  const res = await mountedSite(req, url, env, c, key);
  await c.done();
  return res;
}
const saved = async (env, token) => JSON.parse(env.BLOBS.m.get('rate-card-invites/' + token + '.json').body);

const ACTIVE = { token: 'clive-active-1', name: 'Expansion, Clive', pages: ['expansion-website'], createdAt: iso(-day), expiresAt: iso(14 * day), views: 0 };
const EXPIRED = { token: 'clive-expired-1', name: 'Old', pages: ['expansion-website'], createdAt: iso(-30 * day), expiresAt: iso(-day) };
const LATER = { token: 'clive-later-01', name: 'Later', pages: ['expansion-website'], createdAt: iso(-day), startsAt: iso(3 * day), expiresAt: iso(10 * day) };
const LOFT = { token: 'nick-the-loft1', name: 'Nick', pages: ['the-loft'], createdAt: iso(-day) };
const REVOKED = { ...ACTIVE, token: 'clive-revoked1', revoked: true };

// The page is offered when Lewis makes an invite, and an invite for it lists it
assert.equal(PAGES['expansion-website'].path, '/expansion-website');
assert.equal(PAGES['expansion-website'].mount, 'EXPANSION_SITE');
assert.equal(PAGES['expansion-website'].cookie, 'ph_ex');
assert.deepEqual(invitePages(ACTIVE), ['expansion-website']);

// Our own test site is offered the same way, with a cookie of its own
assert.deepEqual([PAGES['example-website'].path, PAGES['example-website'].mount, PAGES['example-website'].cookie], ['/example-website', 'EXAMPLE_SITE', 'ph_eg']);
assert.equal(mountedKey('/example-website/office/website'), 'example-website');
assert.equal(new Set(Object.values(PAGES).filter(p => p.cookie).map(p => p.cookie)).size, Object.values(PAGES).filter(p => p.cookie).length, 'no two pages share a cookie');

// Which addresses are the mounted site's
assert.equal(mountedKey('/expansion-website'), 'expansion-website');
assert.equal(mountedKey('/expansion-website/'), 'expansion-website');
assert.equal(mountedKey('/expansion-website/office/pupils'), 'expansion-website');
assert.equal(mountedKey('/expansion-websites'), null);
assert.equal(mountedKey('/expansion'), null);
assert.equal(mountedKey('/the-loft'), null);
assert.equal(mountedKey('/'), null);

// 1. An invite link on any address under the path: the token is taken out of the address, only the site's own cookies
//    go on, a forged x-ph-invite is replaced, and the answer comes back as it was, plus the invite cookie.
{
  const env = await setup([ACTIVE]);
  const res = await open(env, '/expansion-website/lessons?invite=clive-active-1&year=3', {
    headers: { Cookie: 'ph_admin=signed.admin.cookie; sp_session=abc; ph_ex=older-token; _ga=GA1.1; sp_seen=1', 'x-ph-invite': 'forged', 'Sec-Fetch-Dest': 'document', 'User-Agent': BROWSER },
  });
  const sent = env.EXPANSION_SITE.seen[0];
  assert.equal(sent.url, ORIGIN + '/expansion-website/lessons?year=3');
  assert.equal(sent.cookie, 'sp_session=abc; sp_seen=1');
  assert.equal(sent.invite, 'ok');
  assert.equal(sent.headers.get('User-Agent').startsWith('Mozilla/5.0'), true);
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.equal(html, '<!DOCTYPE html><html><head><title>Expansion</title></head><body>Welcome</body></html>');
  assert.ok(!/googletagmanager|gtag|consent/i.test(html), 'no Google tags or cookie banner added');
  assert.equal(res.headers.get('x-robots-tag'), 'noindex');
  const cookies = res.headers.getSetCookie();
  assert.ok(cookies.includes('sp_seen=1; Path=/expansion-website'), 'the site\'s own cookie kept');
  assert.ok(cookies.some(c => c.startsWith('ph_ex=clive-active-1; Path=/expansion-website;') && /HttpOnly/.test(c) && /Secure/.test(c)), 'invite cookie set on the path');
  const inv = await saved(env, 'clive-active-1');
  assert.equal(inv.views, 1);
  assert.equal(inv.pageViews['expansion-website'], 1);
  assert.equal(inv.visits[0].page, 'expansion-website');
  assert.equal(inv.visits[0].preview, null);
}

// 2. The bare address with only the invite: no "?" left over
{
  const env = await setup([ACTIVE]);
  await open(env, '/expansion-website?invite=clive-active-1', { headers: { 'Sec-Fetch-Dest': 'document' } });
  assert.equal(env.EXPANSION_SITE.seen[0].url, ORIGIN + '/expansion-website');
  assert.equal(env.EXPANSION_SITE.seen[0].cookie, null, 'no Cookie header when the visitor has no site cookies');
}

// 3. The invite cookie alone opens it (no new cookie set); pictures, styles and posts are not views
{
  const env = await setup([ACTIVE]);
  const page = await open(env, '/expansion-website/', { headers: { Cookie: 'ph_ex=clive-active-1', 'Sec-Fetch-Dest': 'document', 'User-Agent': BROWSER } });
  assert.equal(page.status, 200);
  assert.ok(!page.headers.getSetCookie().some(c => c.startsWith('ph_ex=')));
  assert.equal(env.EXPANSION_SITE.seen[0].invite, 'ok');
  assert.equal(env.EXPANSION_SITE.seen[0].cookie, null, 'the invite cookie is never forwarded');
  const css = await open(env, '/expansion-website/assets/site.css', { headers: { Cookie: 'ph_ex=clive-active-1', 'Sec-Fetch-Dest': 'style', 'User-Agent': BROWSER } });
  assert.equal(await css.text(), 'body{}');
  const post = await open(env, '/expansion-website/enquiry', { method: 'POST', body: 'child=Sam&year=3', headers: { Cookie: 'ph_ex=clive-active-1; sp_session=abc', 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': BROWSER } });
  assert.equal(post.status, 200);
  const sent = env.EXPANSION_SITE.seen[2];
  assert.equal(sent.method, 'POST');
  assert.equal(sent.body, 'child=Sam&year=3', 'the body reaches the site');
  assert.equal(sent.headers.get('Content-Type'), 'application/x-www-form-urlencoded');
  assert.equal(sent.cookie, 'sp_session=abc');
  assert.equal((await saved(env, 'clive-active-1')).views, 1, 'only the page open counts');
}

// 4. The site's redirects pass through untouched (not followed), with the invite cookie when the link carried it
{
  const env = await setup([ACTIVE]);
  const res = await open(env, '/expansion-website/office?invite=clive-active-1', { headers: { 'Sec-Fetch-Dest': 'document', 'User-Agent': BROWSER } });
  assert.equal(res.status, 302);
  assert.equal(res.headers.get('Location'), '/expansion-website/office/today');
  const cookies = res.headers.getSetCookie();
  assert.ok(cookies.includes('sp_session=new; Path=/expansion-website; HttpOnly'));
  assert.ok(cookies.some(c => c.startsWith('ph_ex=clive-active-1;')));
  const inv = await saved(env, 'clive-active-1');
  assert.equal((inv.visits || []).length, 0, 'a redirect is not a page open');
}

// 5. No invite: x-ph-invite is "none" even when the visitor sends "ok", and the closed gate shows the invite page
{
  const env = await setup([]);
  const res = await open(env, '/expansion-website/office', { headers: { 'x-ph-invite': 'ok', Cookie: 'sp_session=abc' } });
  assert.equal(env.EXPANSION_SITE.seen[0].invite, 'none');
  assert.equal(res.status, 403);
  assert.equal(res.headers.get('x-sp-gate'), null);
  assert.match(res.headers.get('Content-Type'), /text\/html/);
  assert.match(res.headers.get('X-Robots-Tag'), /noindex/);
  const html = await res.text();
  assert.match(html, /This page is by invitation\./);
  assert.match(html, /The Expansion website demo is shared by link\./);
  assert.match(html, /Ask me a question/);
  assert.ok(!res.headers.getSetCookie().length);
}

// 6. Expired, switched off, unknown, or made for another page: "none" and the invite page; a link not live yet says when it opens
for (const [inv, path] of [[EXPIRED, '?invite=clive-expired-1'], [REVOKED, '?invite=clive-revoked1'], [null, '?invite=made-up-token'], [LOFT, '?invite=nick-the-loft1']]) {
  const env = await setup(inv ? [inv] : []);
  const res = await open(env, '/expansion-website' + path, { headers: { 'Sec-Fetch-Dest': 'document' } });
  assert.equal(env.EXPANSION_SITE.seen[0].invite, 'none', path);
  assert.equal(res.status, 403);
  assert.match(await res.text(), /This page is by invitation\./);
  assert.ok(!res.headers.getSetCookie().length, 'no invite cookie for a link that does not open it');
  if (inv) assert.equal((await saved(env, inv.token)).views || 0, 0);
}
{
  const env = await setup([LATER]);
  const res = await open(env, '/expansion-website?invite=clive-later-01');
  assert.equal(env.EXPANSION_SITE.seen[0].invite, 'none');
  const html = await res.text();
  assert.match(html, /This link opens soon\./);
  assert.match(html, /The Expansion website demo opens on /);
}

// 7. The site's open paths work without an invite (mail apps, the weekly email's switch-off link), passed through as they are
{
  const env = await setup([]);
  const img = await open(env, '/expansion-website/img/email/logo.png');
  assert.equal(env.EXPANSION_SITE.seen[0].invite, 'none');
  assert.equal(img.status, 200);
  assert.equal(img.headers.get('Content-Type'), 'image/png');
  assert.equal(await img.text(), 'PNG');
  const off = await open(env, '/expansion-website/family/weekly?u=abc123');
  assert.equal(env.EXPANSION_SITE.seen[1].url, ORIGIN + '/expansion-website/family/weekly?u=abc123');
  assert.equal(off.status, 200);
  assert.equal(await off.text(), '<html><head></head><body>Switched off</body></html>');
}

// 8. The site's own 403 (no gate header) is the site's answer, passed through
{
  const env = await setup([ACTIVE]);
  const res = await open(env, '/expansion-website/own-403', { headers: { Cookie: 'ph_ex=clive-active-1' } });
  assert.equal(res.status, 403);
  assert.equal(await res.text(), 'nope');
}

// 9. Link previews by chat apps are kept apart, not counted as views
{
  const env = await setup([ACTIVE]);
  await open(env, '/expansion-website?invite=clive-active-1', { headers: { 'User-Agent': 'WhatsApp/2.23.20.0' } });
  const inv = await saved(env, 'clive-active-1');
  assert.equal(inv.views || 0, 0);
  assert.equal(inv.previews, 1);
  assert.equal(inv.visits[0].preview, 'WhatsApp');
}

// 10. Lewis signed in to /admin sees the site ("ok") without an invite; his visits never count, and his admin cookie stays here
{
  const env = await setup([ACTIVE]);
  env.ADMIN_SESSION_KEY = 'test-only-key';
  env.ALLOWED_AUDIT_EMAILS = 'tester@example.test';
  const email64 = Buffer.from('tester@example.test').toString('base64url');
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.ADMIN_SESSION_KEY), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = Buffer.from(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(`${email64}.${exp}`))).toString('base64url');
  const res = await open(env, '/expansion-website?invite=clive-active-1', { headers: { Cookie: `ph_admin=${email64}.${exp}.${sig}; sp_session=lewis`, 'Sec-Fetch-Dest': 'document', 'User-Agent': BROWSER } });
  const sent = env.EXPANSION_SITE.seen[0];
  assert.equal(sent.invite, 'ok');
  assert.equal(sent.cookie, 'sp_session=lewis');
  assert.equal(res.status, 200);
  assert.ok(!res.headers.getSetCookie().some(c => c.startsWith('ph_ex=')));
  assert.equal(((await saved(env, 'clive-active-1')).visits || []).length, 0);
}

// 11. The site Worker missing or failing: the invite page (503), never an error page
{
  const env = await setup([ACTIVE]);
  delete env.EXPANSION_SITE;
  const res = await open(env, '/expansion-website?invite=clive-active-1');
  assert.equal(res.status, 503);
  assert.match(await res.text(), /The Expansion website demo is shared by link\./);
  const env2 = await setup([ACTIVE]);
  env2.EXPANSION_SITE = { fetch: async () => { throw new Error('no such entrypoint'); } };
  assert.equal((await open(env2, '/expansion-website')).status, 503);
}

// 12. rateCard hands the bare address to the same route (the router sends it there first anyway)
{
  const env = await setup([ACTIVE]);
  const req = new Request(ORIGIN + '/expansion-website?invite=clive-active-1');
  const c = ctx();
  const res = await rateCard(req, new URL(req.url), env, c);
  await c.done();
  assert.equal(res.status, 200);
  assert.equal(env.EXPANSION_SITE.seen.length, 1);
}

// 13. Every site served by invite link can be chosen under New link in the admin, and is in the four lists that name it there
{
  const admin = readFileSync(new URL('../private/admin.html', import.meta.url), 'utf8');
  for (const [key, page] of Object.entries(PAGES).filter(([, p]) => p.mount)) {
    assert.ok(admin.includes(`<option value="${key}">`), `${key} (${page.path}) is missing from New link`);
    assert.equal(admin.split(`'${key}': '`).length - 1, 4, `${key} needs its line in PAGE_NAME, PAGE_COPY, PAGES_PATH and the activity list`);
  }
}

// 14. Sent here from another website with no invite (back from Stripe, where the browser leaves the Strict admin cookie
//     off): the same address opens once more from our own page. Never twice, and never for anything but a page open.
{
  const env = await setup([ACTIVE]);
  const from = (path, extra = {}, init = {}) => open(env, path, { ...init, headers: { 'Sec-Fetch-Dest': 'document', 'Sec-Fetch-Site': 'cross-site', 'User-Agent': BROWSER, ...extra } });
  const back = '/expansion-website/office/features?offer=bookings&back=paid&buy=ab12';
  const res = await from(back);
  assert.equal(res.status, 403);
  assert.match(res.headers.get('X-Robots-Tag'), /noindex/);
  assert.match(res.headers.get('Cache-Control'), /no-store/);
  const html = await res.text();
  assert.ok(html.includes('content="0;url=/expansion-website/office/features?offer=bookings&amp;back=paid&amp;buy=ab12"'), html);
  assert.ok(!/by invitation/.test(html));
  const locked = async r => /This page is by invitation\./.test(await r.text());
  assert.ok(await locked(await from(back, { 'Sec-Fetch-Site': 'same-origin' })), 'the second request shows the invite page');
  assert.ok(await locked(await from(back, { 'Sec-Fetch-Dest': 'image' })), 'only a page open');
  assert.ok(await locked(await from(back, {}, { method: 'POST', body: 'a=1' })), 'never a form post');
  assert.match(await (await from(back, { Cookie: 'ph_ex=clive-expired-1' })).text(), /http-equiv="refresh"/, 'an old invite left in the browser does not stop it');
  assert.ok(await locked(await from('/expansion-website?invite=made-up-token')), 'a link that has stopped working says so at once');
  assert.ok(!/<script|"><b/.test(await (await from('/expansion-website/x?a="><b>1</b><script>')).text()), 'the address is escaped');
  assert.match(await (await from(back, { Cookie: 'ph_ex=clive-active-1' })).text(), /Welcome/, 'an invite opens it straight away');
}

console.log('mounted-site: all passed');

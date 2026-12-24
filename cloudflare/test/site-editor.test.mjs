// The admin's Website editor (cloudflare/src/site-editor.js): the Site place's API to the Site Platform's door (RPC
// methods on the PHILLIPS_SITE binding). Only the 23 pages, the signed-in address passed as who, the frame same-origin.
// A fake door: no network, no credentials.
// Run: node cloudflare/test/site-editor.test.mjs
import assert from 'node:assert/strict';
import { siteEditor, isSiteEditorPath, pagePath, pictureMagic, cleanLayout, cleanDetails } from '../src/site-editor.js';

const ORIGIN = 'https://www.phillips-uk.com';
const WHO = 'lewis@phillips-group.uk';

function door({ fail = false } = {}) {
  const calls = [];
  const rec = (name, ...args) => { calls.push([name, ...args]); if (fail) throw new Error('down'); };
  return {
    calls,
    async sitePages() { rec('sitePages'); return { groups: ['Main pages'], pages: [{ path: '/', name: 'Home', group: 'Main pages', status: 'Live', changedAt: null, visits: Array(14).fill(0), visitsTotal: 0 }], drafts: 0, days: [] }; },
    async sitePage(p) { rec('sitePage', p); return { path: p, name: 'About', parts: [] }; },
    async siteSave(p, values, who) { rec('siteSave', p, values, who); return { saved: Object.keys(values).length, errors: {}, page: { path: p } }; },
    async sitePublish(who) { rec('sitePublish', who); return { changed: ['/about'] }; },
    async siteUndo(p, who) { rec('siteUndo', p, who); return { ok: true }; },
    async siteLayout(p, layout, who) { rec('siteLayout', p, layout, who); return { errors: {}, page: { path: p } }; },
    async siteList(p, key, act, id, who, to) { rec('siteList', p, key, act, id, who, ...(to == null ? [] : [to])); return act === 'add' ? { ok: true, id: '9', page: { path: p } } : { ok: true, page: { path: p } }; },
    async sitePicture(p, id, files, who) { rec('sitePicture', p, id, files.map(f => [f.shape, f.width, f.type, f.data.byteLength]), who); return { ref: 'abc123' }; },
    async sitePreview(p) { rec('sitePreview', p); return '<html><head></head><body data-fs="hero">Preview ' + p + '</body></html>'; },
  };
}
const call = (env, path, init = {}) => {
  const req = new Request(ORIGIN + path, { ...init, ...(init.body ? { headers: { 'Content-Type': 'application/json', 'X-Admin': '1' } } : {}) });
  return siteEditor(req, new URL(req.url), env, WHO);
};

// addresses
assert.ok(isSiteEditorPath('/admin/api/site/pages'));
assert.ok(isSiteEditorPath('/admin/site/frame'));
assert.ok(!isSiteEditorPath('/admin/api/site'), 'the old site summary stays where it is');
assert.equal(pagePath('/about/'), '/about');
assert.equal(pagePath('/'), '/');
assert.equal(pagePath('/guides/google-shopping-feed'), '/guides/google-shopping-feed');
for (const p of ['/admin', '/office', '', null, '/about/../admin', '/ABOUT', 'about', '/guides/nope', '/a--b', '/x_y']) assert.equal(pagePath(p), null, String(p));

// the page list
{
  const env = { PHILLIPS_SITE: door() };
  const res = await call(env, '/admin/api/site/pages');
  assert.equal(res.status, 200);
  assert.equal((await res.json()).pages[0].name, 'Home');
  assert.match(res.headers.get('Cache-Control'), /no-store/);
}

// one page: only one of the 23, as the platform writes it
{
  const env = { PHILLIPS_SITE: door() };
  assert.equal((await call(env, '/admin/api/site/page?path=%2Fabout%2F')).status, 200);
  assert.deepEqual(env.PHILLIPS_SITE.calls[0], ['sitePage', '/about']);
  assert.equal((await call(env, '/admin/api/site/page?path=%2Fadmin')).status, 404);
  assert.equal(env.PHILLIPS_SITE.calls.length, 1);
}

// save: the signed-in address as who, only string values with field-shaped keys
{
  const env = { PHILLIPS_SITE: door() };
  const res = await call(env, '/admin/api/site/save', { method: 'POST', body: JSON.stringify({ path: '/about', values: { 'hero.heading': 'New words', 'bad key!': 'x', n: 5, 'hero.lede': 'x'.repeat(5000) } }) });
  assert.equal(res.status, 200);
  assert.deepEqual(env.PHILLIPS_SITE.calls[0], ['siteSave', '/about', { 'hero.heading': 'New words' }, WHO]);
  // an address that can't be a page of the platform's; a single-part one may be a page made in the editor (E4), which
  // the platform itself checks
  assert.equal((await call(env, '/admin/api/site/save', { method: 'POST', body: JSON.stringify({ path: '/guides/nope', values: {} }) })).status, 404);
  assert.equal((await call(env, '/admin/api/site/save', { method: 'POST', body: JSON.stringify({ path: '/admin', values: {} }) })).status, 404);
}

// publish and undo
{
  const env = { PHILLIPS_SITE: door() };
  assert.deepEqual(await (await call(env, '/admin/api/site/publish', { method: 'POST', body: '{}' })).json(), { changed: ['/about'] });
  assert.deepEqual(env.PHILLIPS_SITE.calls[0], ['sitePublish', WHO]);
  await call(env, '/admin/api/site/undo', { method: 'POST', body: JSON.stringify({ path: '/terms/' }) });
  assert.deepEqual(env.PHILLIPS_SITE.calls[1], ['siteUndo', '/terms', WHO]);
  assert.equal((await call(env, '/admin/api/site/publish')).status, 404, 'publish is a POST');
}

// the frame: the page with its drafts in, framed only by the admin itself, never indexed
{
  const env = { PHILLIPS_SITE: door() };
  const res = await call(env, '/admin/site/frame?page=%2Fguides');
  assert.equal(res.status, 200);
  assert.match(await res.text(), /Preview \/guides/);
  assert.equal(res.headers.get('X-Frame-Options'), 'SAMEORIGIN');
  assert.equal(res.headers.get('Content-Security-Policy'), "frame-ancestors 'self'");
  assert.match(res.headers.get('X-Robots-Tag'), /noindex/);
  assert.equal((await call(env, '/admin/site/frame?page=%2Fadmin')).status, 404);
}

// the platform down or not bound: a plain error, nothing thrown
assert.equal((await call({ PHILLIPS_SITE: door({ fail: true }) }, '/admin/api/site/pages')).status, 502);
assert.equal((await call({}, '/admin/api/site/pages')).status, 503);

// pictures: only the browser-made shapes, real WebP or JPEG, small, for one of the 23 pages
{
  const webp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0, 0]);
  const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
  assert.equal(pictureMagic(webp.buffer), 'image/webp');
  assert.equal(pictureMagic(jpg.buffer), 'image/jpeg');
  assert.equal(pictureMagic(new Uint8Array([0x89, 0x50, 0x4e, 0x47]).buffer), null, 'PNG is made into WebP or JPEG in the browser first');
  const send = (env, files, path = '/', id = 'ways.photo') => {
    const fd = new FormData(); fd.append('path', path); fd.append('id', id);
    for (const [name, bytes] of files) fd.append('file', new Blob([bytes]), name);
    const req = new Request(ORIGIN + '/admin/api/site/picture', { method: 'POST', body: fd });
    return siteEditor(req, new URL(req.url), env, WHO);
  };
  const env = { PHILLIPS_SITE: door() };
  let r = await send(env, [['computer-1192.webp', webp], ['computer-2384.webp', webp], ['phone-760.jpg', jpg]]);
  assert.equal(r.status, 200); assert.deepEqual(await r.json(), { ref: 'abc123' });
  assert.deepEqual(env.PHILLIPS_SITE.calls.at(-1), ['sitePicture', '/', 'ways.photo', [['computer', 1192, 'image/webp', 14], ['computer', 2384, 'image/webp', 14], ['phone', 760, 'image/jpeg', 6]], WHO]);
  const before = env.PHILLIPS_SITE.calls.length;
  assert.equal((await send(env, [['computer-1192.webp', jpg]])).status, 400, 'name and bytes must agree');
  assert.equal((await send(env, [['computer-1192.png', webp]])).status, 400, 'only webp or jpg names');
  assert.equal((await send(env, [['../x-1.webp', webp]])).status, 400);
  assert.equal((await send(env, [['computer-1192.webp', new Uint8Array(2 * 1024 * 1024).fill(0x52)]])).status, 400, 'too big');
  assert.equal((await send(env, Array(13).fill(['computer-1192.webp', webp]))).status, 400, 'too many');
  assert.equal((await send(env, [['computer-1192.webp', webp]], '/admin')).status, 404, 'only the 23 pages');
  assert.equal((await send(env, [['computer-1192.webp', webp]], '/', 'bad id!')).status, 404);
  assert.equal(env.PHILLIPS_SITE.calls.length, before, 'nothing refused reached the platform');
  const old = door(); delete old.sitePicture;
  assert.equal((await send({ PHILLIPS_SITE: old }, [['computer-1192.webp', webp]])).status, 503, 'a platform without pictures yet says so');
}

// moving, hiding and showing parts
{
  const env = { PHILLIPS_SITE: door() };
  const lay = (layout, path = '/') => call(env, '/admin/api/site/layout', { method: 'POST', body: JSON.stringify({ path, layout }) });
  let r = await lay({ order: ['how', 'experience', 'quote'], hidden: ['quote'] });
  assert.equal(r.status, 200);
  assert.deepEqual(env.PHILLIPS_SITE.calls.at(-1), ['siteLayout', '/', { order: ['how', 'experience', 'quote'], hidden: ['quote'] }, WHO]);
  const before = env.PHILLIPS_SITE.calls.length;
  assert.equal((await lay({ order: ['how', 'how'] })).status, 400, 'each part once');
  assert.equal((await lay({ order: ['how'], hidden: ['quote'] })).status, 400, 'hidden parts are in the order');
  assert.equal((await lay({ order: ['Bad key!'] })).status, 400, 'plain keys only');
  assert.equal((await lay({ order: [] })).status, 400, 'not empty');
  assert.equal((await lay({ order: 'how' })).status, 400);
  assert.equal((await lay({ order: ['how'] }, '/admin')).status, 404, 'only the pages');
  assert.equal(env.PHILLIPS_SITE.calls.length, before, 'nothing refused reached the platform');
  const old = door(); delete old.siteLayout;
  assert.equal((await call({ PHILLIPS_SITE: old }, '/admin/api/site/layout', { method: 'POST', body: JSON.stringify({ path: '/', layout: { order: ['how'] } }) })).status, 503, 'a platform without layouts yet says so');
}

// the items in a list: move, hide, show, add a question
{
  const env = { PHILLIPS_SITE: door() };
  const li = (b, path = '/') => call(env, '/admin/api/site/list', { method: 'POST', body: JSON.stringify(Object.assign({ path }, b)) });
  let r = await li({ key: 'faq', act: 'down', id: '2' });
  assert.equal(r.status, 200);
  assert.deepEqual(env.PHILLIPS_SITE.calls.at(-1), ['siteList', '/', 'faq', 'down', '2', WHO]);
  r = await li({ key: 'faq', act: 'add', id: 'ignored' });
  assert.equal((await r.json()).id, '9');
  assert.deepEqual(env.PHILLIPS_SITE.calls.at(-1), ['siteList', '/', 'faq', 'add', '', WHO], 'add takes no id');
  for (const a of ['hide', 'show', 'up']) { await li({ key: 'experience', act: a, id: '3' }); assert.equal(env.PHILLIPS_SITE.calls.at(-1)[3], a); }
  // stage E3: remove an added item, and a drag's new place
  await li({ key: 'faq', act: 'remove', id: '9' });
  assert.deepEqual(env.PHILLIPS_SITE.calls.at(-1), ['siteList', '/', 'faq', 'remove', '9', WHO]);
  await li({ key: 'faq', act: 'to', id: '2', to: 3 });
  assert.deepEqual(env.PHILLIPS_SITE.calls.at(-1), ['siteList', '/', 'faq', 'to', '2', WHO, 3]);
  const before = env.PHILLIPS_SITE.calls.length;
  assert.equal((await li({ key: 'faq', act: 'delete', id: '2' })).status, 400, 'only the changes the Editor makes');
  for (const to of [undefined, null, -1, 1.5, 100, '2']) assert.equal((await li({ key: 'faq', act: 'to', id: '2', to })).status, 400, 'a drag names a place: ' + to);
  assert.equal((await li({ key: 'Bad key', act: 'up', id: '2' })).status, 400, 'plain keys only');
  assert.equal((await li({ key: 'faq', act: 'up' })).status, 400, 'a move names its item');
  assert.equal((await li({ key: 'faq', act: 'up', id: '../x' })).status, 400, 'plain ids only');
  assert.equal((await li({ key: 'faq', act: 'up', id: '2' }, '/admin')).status, 404, 'only the pages');
  assert.equal(env.PHILLIPS_SITE.calls.length, before, 'nothing refused reached the platform');
  const old = door(); delete old.siteList;
  assert.equal((await call({ PHILLIPS_SITE: old }, '/admin/api/site/list', { method: 'POST', body: JSON.stringify({ path: '/', key: 'faq', act: 'up', id: '2' }) })).status, 503, 'a platform without lists yet says so');
}

console.log('site-editor: all passed');

// stage E3: the parts the owner added travel with the layout; anything else is refused
{
  assert.deepEqual(cleanLayout({ order: ['how', 'add-k3x9q2'], hidden: [], added: { 'add-k3x9q2': 'textPicture' } }), { order: ['how', 'add-k3x9q2'], hidden: [], added: { 'add-k3x9q2': 'textPicture' } });
  assert.deepEqual(cleanLayout({ order: ['how'], hidden: [], added: {} }), { order: ['how'], hidden: [] }, 'none added: no added');
  assert.equal(cleanLayout({ order: ['how'], hidden: [], added: { 'add-k3x9q2': 'textPicture' } }), null, 'an added part is in the order');
  assert.equal(cleanLayout({ order: ['how', 'add-k3x9q2'], hidden: [], added: { 'add-k3x9q2': '<b>' } }), null, 'designs are plain names');
  assert.equal(cleanLayout({ order: ['how', 'add-k3x9q2'], hidden: [], added: ['add-k3x9q2'] }), null);
  const env = { PHILLIPS_SITE: door() };
  await call(env, '/admin/api/site/layout', { method: 'POST', body: JSON.stringify({ path: '/', layout: { order: ['add-k3x9q2', 'how'], hidden: ['add-k3x9q2'], added: { 'add-k3x9q2': 'steps' }, extra: 1 } }) });
  assert.deepEqual(env.PHILLIPS_SITE.calls.at(-1), ['siteLayout', '/', { order: ['add-k3x9q2', 'how'], hidden: ['add-k3x9q2'], added: { 'add-k3x9q2': 'steps' } }, WHO]);
}
console.log('site-editor E3: all passed');

// Bookings (Editor E12): a known call and a small plain object go to the door with the signed-in address as who
{
  const env = { PHILLIPS_SITE: { calls: [], async sitePages() { return {}; }, async siteBookings(c, a, who) { this.calls.push([c, a, who]); return { ok: true }; }, async siteBookingsPlace(n, s, who, host) { this.calls.push(['place', n, s, who]); return { bookings: { name: n } }; } } };
  const post = (path, body) => call(env, path, { method: 'POST', body: JSON.stringify(body) });
  assert.equal((await post('/admin/api/site/bookings', { call: 'day', args: { day: '2026-12-21' } })).status, 200);
  assert.deepEqual(env.PHILLIPS_SITE.calls[0], ['day', { day: '2026-12-21' }, WHO]);
  for (const bad of [{ call: 'drop' }, { call: 'day', args: [] }, { call: 'day', args: 'x' }, { call: 'add', args: { name: 'x'.repeat(9000) } }]) assert.equal((await post('/admin/api/site/bookings', bad)).status, 400, JSON.stringify(bad).slice(0, 40));
  assert.equal(env.PHILLIPS_SITE.calls.length, 1);
  assert.equal((await post('/admin/api/site/bookings/place', { name: 'Appointments' })).status, 200);
  assert.deepEqual(env.PHILLIPS_SITE.calls[1], ['place', 'Appointments', null, WHO]);
}
console.log('site-editor: bookings ok');

// Opening hours (Editor E23): the hours travel as JSON text in Site details; the bank holidays ask the site with a region
{
  assert.deepEqual(cleanDetails({ phone: '01', hours: '{"week":{}}' }), { phone: '01', hours: '{"week":{}}' });
  assert.equal(cleanDetails({ hours: { week: {} } }), null, 'hours are text');
  assert.equal(cleanDetails({ hours: 'x'.repeat(12001) }), null, 'and not too long');
  const env = { PHILLIPS_SITE: { calls: [], async sitePages() { return {}; }, async siteBankHolidays(r) { this.calls.push(['bank', r]); return { region: r, days: [] }; } } };
  assert.equal((await call(env, '/admin/api/site/bankholidays?region=scotland')).status, 200);
  assert.deepEqual(env.PHILLIPS_SITE.calls[0], ['bank', 'scotland']);
  assert.equal((await call(env, '/admin/api/site/bankholidays?region=%3Cb%3E')).status, 404);
}
console.log('site-editor: opening hours ok');

// Add-ons (Editor E11 on, 24 Dec 2026): one address for every module that names its own calls; only plain, small calls
// go on, an address this Worker serves is named, and Stripe may only send the owner back to this admin
{
  const env = { PHILLIPS_SITE: { calls: [], async sitePages() { return {}; }, async siteAddon(...a) { this.calls.push(a); return { ok: true }; }, async siteAddonFrame(mod, id) { return mod === 'products' && id === 'a'.repeat(16) ? '<p>Product</p>' : null; }, async siteAddonPicture(mod, files, who) { this.calls.push(['picture', mod, files.length, who]); return { ref: 'abc' }; } } };
  const post = (path, body) => call(env, path, { method: 'POST', body: JSON.stringify(body) });
  assert.equal((await post('/admin/api/site/addon', { mod: 'products', call: 'product', args: { id: 'x' } })).status, 200);
  assert.deepEqual(env.PHILLIPS_SITE.calls.pop(), ['products', 'product', { id: 'x' }, WHO, null]);
  for (const bad of [{ call: 'state' }, { mod: '../x', call: 'state' }, { mod: 'products', call: 'a b' }, { mod: 'products', call: 'state', args: [] }, { mod: 'products', call: 'state', args: { x: 'y'.repeat(31000) } },
    { mod: 'products', call: 'connect', args: { back: 'https://example.com/admin' } }, { mod: 'products', call: 'connect', args: { back: ORIGIN + '/admin.example.com' } }, { mod: 'products', call: 'connect', args: { back: 5 } }]) assert.equal((await post('/admin/api/site/addon', bad)).status, 400, JSON.stringify(bad).slice(0, 80));
  assert.equal(env.PHILLIPS_SITE.calls.length, 0);
  assert.equal((await post('/admin/api/site/addon', { mod: 'products', call: 'connect', args: { back: ORIGIN + '/admin#editor/phillips-uk.com/shop-settings' } })).status, 200);
  assert.equal((await call(env, '/admin/site/addon-frame?mod=products&id=' + 'a'.repeat(16))).status, 200);
  for (const q of ['mod=products&id=nope', 'mod=products', 'mod=orders&id=' + 'a'.repeat(16)]) assert.equal((await call(env, '/admin/site/addon-frame?' + q)).status, 404, q);
  assert.equal((await call({ PHILLIPS_SITE: door() }, '/admin/api/site/addon', { method: 'POST', body: JSON.stringify({ mod: 'products', call: 'state' }) })).status, 503, 'an older platform');
}
console.log('site-editor: add-ons ok');

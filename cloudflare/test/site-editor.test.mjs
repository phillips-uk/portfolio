// The admin's Website editor (cloudflare/src/site-editor.js): the Site place's API to the Site Platform's door (RPC
// methods on the PHILLIPS_SITE binding). Only the 27 pages, the signed-in address passed as who, the frame same-origin.
// A fake door: no network, no credentials.
// Run: node cloudflare/test/site-editor.test.mjs
import assert from 'node:assert/strict';
import { siteEditor, isSiteEditorPath, pagePath } from '../src/site-editor.js';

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
for (const p of ['/admin', '/office', '', null, '/about/../admin', '/ABOUT', 'about']) assert.equal(pagePath(p), null, String(p));

// the page list
{
  const env = { PHILLIPS_SITE: door() };
  const res = await call(env, '/admin/api/site/pages');
  assert.equal(res.status, 200);
  assert.equal((await res.json()).pages[0].name, 'Home');
  assert.match(res.headers.get('Cache-Control'), /no-store/);
}

// one page: only one of the 27, as the platform writes it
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
  assert.equal((await call(env, '/admin/api/site/save', { method: 'POST', body: JSON.stringify({ path: '/nope', values: {} }) })).status, 404);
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

console.log('site-editor: all passed');

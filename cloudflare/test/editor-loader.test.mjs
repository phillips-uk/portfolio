// The Editor loaded from the Site Platform (stage E0, 16 Dec 2026; vault 01_Phillips/03_Portfolio/Editor - product plan.md,
// "E0 build notes"): the admin hands on the platform's editor script and styles at /admin/site/editor.js and .css
// (cloudflare/src/site-editor.js editorAsset), and admin.html loads them and mounts the editor with the admin adapter.
// A fake platform: no network, no credentials.
// Run: node --import ./cloudflare/test/html-loader.mjs cloudflare/test/editor-loader.test.mjs
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';
import { editorAsset, isEditorAsset, EDITOR_ASSETS, isSiteEditorPath } from '../src/site-editor.js';
import { isAdminPath, admin } from '../src/admin.js';

const ORIGIN = 'https://www.phillips-uk.com';
const JS = 'window.PhillipsEditor = {};';
const ETAG = '"e0-0000abcd-1a"';

// the platform's /_p/editor/ answers, as src/editor/index.js gives them
function platform({ fail = false, status = 200 } = {}) {
  const seen = [];
  return {
    seen,
    async fetch(req) {
      seen.push({ url: req.url, method: req.method, inm: req.headers.get('If-None-Match'), cookie: req.headers.get('Cookie') });
      if (fail) throw new Error('down');
      if (status !== 200) return new Response('no', { status });
      const css = req.url.endsWith('.css');
      if (req.headers.get('If-None-Match') === ETAG) return new Response(null, { status: 304, headers: { ETag: ETAG } });
      return new Response(css ? '.se-grid{}' : JS, { headers: { 'Content-Type': css ? 'text/css; charset=utf-8' : 'text/javascript; charset=utf-8', ETag: ETAG, 'Set-Cookie': 'sp_x=1' } });
    },
  };
}
const get = (env, path, init = {}) => { const req = new Request(ORIGIN + path, init); return editorAsset(req, new URL(req.url), env); };

// addresses: the two files only, routed to the admin, not to the editor's signed-in API
assert.deepEqual(Object.keys(EDITOR_ASSETS), ['/admin/site/editor.js', '/admin/site/editor.css']);
for (const p of ['/admin/site/editor.js', '/admin/site/editor.css']) { assert.ok(isEditorAsset(p), p); assert.ok(isAdminPath(p), p); assert.ok(!isSiteEditorPath(p), p); }
for (const p of ['/admin/site/editor', '/admin/site/editor.js/', '/admin/site/x.js', '/admin/site/__proto__', '/_p/editor/editor.js']) assert.ok(!isEditorAsset(p), p);

// the script, straight from the platform's /_p/editor/, with its type and tag; checked on each load; no cookies either way
{
  const site = platform();
  const r = await get({ PHILLIPS_SITE: site }, '/admin/site/editor.js', { headers: { Cookie: 'ph_admin=secret' } });
  assert.equal(r.status, 200);
  assert.equal(await r.text(), JS);
  assert.equal(r.headers.get('Content-Type'), 'text/javascript; charset=utf-8');
  assert.equal(r.headers.get('ETag'), ETAG);
  assert.equal(r.headers.get('Cache-Control'), 'no-cache');
  assert.equal(r.headers.get('Set-Cookie'), null, 'the platform sets no cookie through the admin');
  assert.match(r.headers.get('X-Robots-Tag'), /noindex/);
  assert.deepEqual(site.seen, [{ url: ORIGIN + '/_p/editor/editor.js', method: 'GET', inm: null, cookie: null }], 'the admin cookie is never sent on');
  const c = await get({ PHILLIPS_SITE: site }, '/admin/site/editor.css');
  assert.equal(c.headers.get('Content-Type'), 'text/css; charset=utf-8');
  assert.equal(site.seen[1].url, ORIGIN + '/_p/editor/editor.css');
}
// the browser's copy is still current: 304, no body
{
  const site = platform();
  const r = await get({ PHILLIPS_SITE: site }, '/admin/site/editor.js', { headers: { 'If-None-Match': ETAG } });
  assert.equal(r.status, 304);
  assert.equal(await r.text(), '');
  assert.equal(site.seen[0].inm, ETAG);
  assert.equal((await get({ PHILLIPS_SITE: site }, '/admin/site/editor.js', { method: 'HEAD' })).status, 200);
}
// only GET and HEAD; the platform missing, down or not answering is a plain 503 (the admin page still opens)
assert.equal((await get({ PHILLIPS_SITE: platform() }, '/admin/site/editor.js', { method: 'POST', body: 'x' })).status, 405);
assert.equal((await get({}, '/admin/site/editor.js')).status, 503);
assert.equal((await get({ PHILLIPS_SITE: platform({ fail: true }) }, '/admin/site/editor.js')).status, 503);
assert.equal((await get({ PHILLIPS_SITE: platform({ status: 404 }) }, '/admin/site/editor.js')).status, 503);

// served before the sign-in, like admin.html (the page loads it before anyone signs in), and with the front door off
{
  const env = { PHILLIPS_SITE: platform(), FRONT_DOOR: 'off' };
  const req = new Request(ORIGIN + '/admin/site/editor.js');
  const r = await admin(req, new URL(req.url), env);
  assert.equal(r.status, 200);
  assert.equal(await r.text(), JS);
  const api = new Request(ORIGIN + '/admin/api/site/pages');
  assert.equal((await admin(api, new URL(api.url), env)).status, 401, 'the editor’s data still needs the sign-in');
}

// admin.html loads the platform's files and keeps none of the editor itself
const html = readFileSync(new URL('../private/admin.html', import.meta.url), 'utf8');
assert.ok(html.includes('</style>\n<link rel="stylesheet" href="/admin/site/editor.css">'), 'the styles straight after the admin’s own, as before');
assert.equal(html.split('/admin/site/editor.css').length - 1, 2, 'one link (and its comment)');
assert.ok(html.includes('<script src="/admin/site/editor.js"></script>\n<script>\n(function () {'), 'the script before the admin’s, so it is there when the admin mounts it');
assert.ok(html.includes('<section data-pane="sitepage" hidden></section>'), 'the Editor draws its own pane');
assert.ok(html.includes('<section data-pane="editor" hidden></section>'), 'and its place (stage E1)');
for (const fn of ['openPart', 'renderSitePage', 'pictureField', 'listBlock', 'savePart', 'publishSite', 'undoSite', 'frameReady', 'fitFrame', 'wordField']) assert.ok(!new RegExp('function ' + fn + '\\b').test(html), fn + ' is the platform’s now');
for (const s of ['.se-grid', '.se-panel', '.se-fit {', 'se-tbox']) assert.ok(!html.includes(s), s + ' is in the platform’s styles now');
assert.ok(html.includes("window.PhillipsEditor.adminAdapter(api)"));
assert.match(html, /toast: toast, ask: ask, listRow: listRow,/);
assert.match(html, /toastLink: function \(text, label, href\) \{ toast\(text, false, \{ label: label, href: href \}\); \}/, 'Open the site is a link, never an undo');
// a real link in a new tab, so the admin stays open (Editor Tester fixes 4, rule 10: the E7 blind tester lost the editor)
assert.ok(html.includes("var a = el('a', 'toast-act', act.label); a.href = act.href; a.target = '_blank'; a.rel = 'noopener';"));
assert.ok(!/act\.href[\s\S]{0,200}lastUndo = act/.test(html.slice(html.indexOf('function toast('), html.indexOf('function toast(') + 900)), 'never an undo');
assert.match(html, /site: \{ host: 'phillips-uk\.com', initial: 'P', me: 'LP', url: '\/', mark: '<svg /);
assert.ok(html.includes("place: document.querySelector('[data-pane=\"editor\"]'),"));
assert.ok(html.includes("base: '#editor',"));
assert.ok(html.includes("var edScreen = view === 'editor' ? (editor ? editor.route(h.slice('editor'.length)) : 'sites') : null;"), 'the Editor says which screen an address is');
assert.ok(html.includes("document.body.classList.toggle('se-full', edScreen === 'page');"), 'only a page open is full screen');
assert.ok(!/\bse\.(pages|page|part)\b/.test(html), 'the admin keeps none of the editor’s state');
assert.ok(html.includes('body.se-full #adm-side, body.se-full #adm-top, body.se-full #tabbar { display: none !important; }'), 'the admin hides its own bars in full screen');

// With the Site Platform beside this repo: the admin adapter asks only addresses site-editor.js answers, and the admin's
// options are all the mount needs. Skipped (and said) when the platform repo isn't on this Mac.
const platformDir = [process.env.SITE_PLATFORM, join(homedir(), 'Developer', 'site-platform'), join(homedir(), 'Projects', 'site-platform')].filter(Boolean).find(d => existsSync(join(d, 'src', 'editor', 'editor.browser.js')));
if (!platformDir) console.log('editor-loader: Site Platform editor not found beside this repo (set SITE_PLATFORM); its contract checks skipped');
else {
  const src = readFileSync(join(platformDir, 'src', 'editor', 'editor.browser.js'), 'utf8');
  const window = {};
  vm.runInNewContext(src, { window, FormData, Blob, encodeURIComponent });
  const asked = [];
  const A = window.PhillipsEditor.adminAdapter((path, opts) => { asked.push([path, opts && opts.method]); return Promise.resolve({}); });
  await Promise.all([A.pages(), A.page('/about'), A.save('/', {}), A.publish(), A.undo('/'), A.layout('/', { order: [], hidden: [] }), A.list('/', 'faq', 'add', ''), A.timing({}), A.picture('/', 'x', [])]);
  for (const [p, m] of asked) assert.ok(isSiteEditorPath(new URL(ORIGIN + p).pathname), p);
  assert.ok(asked.every(([p, m]) => (/\/(pages|page)$|page\?/.test(p) ? !m : m === 'POST')), 'reads are GET, changes are POST');
  assert.ok(isSiteEditorPath(new URL(ORIGIN + A.frame('/about')).pathname));
  // the options admin.html passes are the ones the mount reads
  const read = new Set([...src.slice(src.indexOf('function mount('), src.indexOf("// Our admin's calls")).matchAll(/\bopts\.(\w+)/g)].map(m => m[1]));
  // office: only a client's office gives it (Editor E9); our admin leaves it out
  const given = ['adapter', 'ui', 'place', 'base', 'site'], optional = ['office'];
  for (const k of read) assert.ok(given.includes(k) || optional.includes(k), 'the mount reads opts.' + k + ', which admin.html does not give');
  for (const k of given) assert.ok(read.has(k), 'the mount no longer reads opts.' + k);
  for (const k of given) assert.ok(new RegExp('\\b' + k + ': ').test(html.slice(html.indexOf('PhillipsEditor.mount('))), k);
  // the ui parts the mount uses are the ones the admin gives
  const uiRead = new Set([...src.matchAll(/\bUI\.(\w+)/g)].map(m => m[1]));
  for (const k of uiRead) assert.ok(new RegExp('\\b' + k + ': ').test(html.slice(html.indexOf('PhillipsEditor.mount('))), 'ui.' + k);
  console.log('editor-loader: checked against ' + platformDir);
}

console.log('editor-loader: all passed');

// Stage E1 in the admin (16 Dec 2026; Copy Desk ui-admin-editor-place X01, X08, X09; Figma page 18)
{
  const nav = html.slice(html.indexOf('<p class="adm-grp">Publishing</p>'), html.indexOf('<p class="adm-grp">Group</p>'));
  assert.ok(/data-view="list"[^]*data-view="editor"[^]*data-view="site"/.test(nav), 'Editor sits under Publishing, before Site');
  assert.ok(nav.includes('<span>Editor<small>Edit your website</small></span>'), 'T501 (tester fixes 5)');
  assert.ok(html.includes('<p class="adm-prod-line">Every website I build includes Editor: edit words, pictures and Google details, preview and publish.</p>'), 'X08');
  assert.ok(html.includes('<a class="btn" href="#editor">Open Editor</a>'), 'X09');
  // Site keeps Free checks and Audits; its Pages tab moved to the Editor
  const site = html.slice(html.indexOf('<section data-pane="site" hidden>'), html.indexOf('<section data-pane="sitepage"'));
  assert.ok(!site.includes('data-t="pages"') && !site.includes('se-rows'), 'no Pages tab in Site');
  assert.ok(site.includes('data-t="checks" aria-selected="true"') && site.includes('data-t="audits"'));
  assert.ok(html.includes("var sTab = 'checks';"));
  // old addresses keep working: #sitepage/<path> opens that page in the Editor
  assert.ok(html.includes("if (view === 'sitepage') { h = 'editor/phillips-uk.com/page/' + h.split('/').slice(1).join('/'); history.replaceState(null, '', '#' + h); view = 'editor'; }"));
  // the old Draft words and the Visits column are the Editor's no more
  assert.ok(!html.includes('Visits, 14 days</th></tr></thead><tbody id="se-rows"'));
  // test-tokens: no raw #000 in the admin's own rules
  assert.ok(!html.includes('#000 4%'));
  console.log('editor-loader: E1 admin checks passed');
}

// Editor E7: on the Editor the ? opens the Editor's Help, and it stays in the top bar at every size; Need a hand? opens
// the contact form with the screen named
assert.ok(html.includes("if (b.getAttribute('data-menu') === 'adm-help-menu' && /^#editor/.test(location.hash) && typeof editor !== 'undefined' && editor && editor.help) { closeMenu(); editor.help(); return; }"), 'the ? opens the Editor Help');
assert.ok(!html.includes('.dash .top .adm-help, .dash .top .adm-bell { display: none; }'), 'the ? shows below 1024');
assert.ok(html.includes("contact: function (screen) { window.open('/?from=' + encodeURIComponent(screen) + '#contact', '_blank', 'noopener'); }"), 'Need a hand?');

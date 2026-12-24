// The admin's Website editor (Site place, Pages tab; Lewis approved the design and words on 11 Dec 2026). The admin draws
// the editor itself; the words live on the Site Platform's phillips-site Worker, asked through the PHILLIPS_SITE binding's
// RPC methods (site-platform src/door.js), never over HTTP. Every call here comes after the admin's own Google sign-in
// (admin.js) and passes the signed-in address as `who`.
// Design: Figma group file, page 18, "Admin · P. Site · Visual editor". Words: Copy Desk ui-admin-site-pages (approved).
//
//   GET  /admin/api/site/pages               every page, its status, last change and 14 days of visits
//   GET  /admin/api/site/page?path=/about    one page's parts and fields
//   POST /admin/api/site/save    { path, values: { fieldId: text } }
//   POST /admin/api/site/publish { units? }  only the ticked pages and parts go live (E9 design round, 18 Dec 2026)
//   GET  /admin/api/site/waiting             Choose what goes live: one row a page or part, who changed it and when
//   POST /admin/api/site/unpublish { at }    Undo a publish while nothing on it has changed since -> { ok } | { error }
//   POST /admin/api/site/undo    { path }  Discard all changes: this page's own drafts, never the footer's (E2)
//   POST /admin/api/site/drafts  { path, drafts: { own, shared } }  Undo and Redo (E2)
//   POST /admin/api/site/share   { path, act: get | make | stop }  Share preview (E2)
//   POST /admin/api/site/topmove { path, dir: foot | top, id }  a top bar link to the footer, or back (E26)
//   POST /admin/api/site/newpage { design, name, slug, group }  New page (E4) -> { path } or { error, name? }
//   POST /admin/api/site/address { path, slug }  a new page's address before its first publish (E4)
//   POST /admin/api/site/down    { path, to }  take a page down (to: where visitors go) or put it back (to '') (E4)
//   POST /admin/api/site/picture multipart: path, id, file (each shape 1x and 2x, made in the browser) -> { ref }
//   GET  /admin/api/site/pictures            Pictures (Editor E6): every picture, where each is used, counts
//   POST /admin/api/site/pictures/add  multipart: file (the original, at most 3000 wide), tile? (480 wide JPEG) -> { picture, existing? }
//   POST /admin/api/site/pictures/tile multipart: id, tile (an older picture's 480 wide JPEG) -> { ok } | { error }
//   POST /admin/api/site/pictures/words  { id, alt }  set on every page that uses it, as drafts -> { picture, pages } | { error }
//   POST /admin/api/site/pictures/remove { id, act: remove | back } -> { ok } | { error }
//   GET  /admin/api/site/details             Site details (Editor E6)
//   POST /admin/api/site/details { values }  kept as drafts, like words (E23: values.hours, the opening hours as JSON)
//   GET  /admin/api/site/bankholidays?region= GOV.UK's bank holidays (Editor E23)
//   GET  /admin/api/site/privacy             Cookies and privacy (Editor E28)
//   POST /admin/api/site/privacy { values }  the notice's four answers, kept as drafts
//   GET  /admin/api/site/sharepic            the site's sharing picture (Editor E29)
//   POST /admin/api/site/sharepic { value }  kept as a draft with the site details; /sharepic/send takes its shapes
//   GET  /admin/site/frame?page=/about       the page with its drafts in, for the click-to-edit frame and Preview
//   GET  /admin/site/frame?page=/about&at=T  the page as published at T ('built': as first built), View version
//   GET  /admin/api/site/versions?path=/about&offset=0  Earlier versions of this page (Tester fixes 1), 20 at a time
//   POST /admin/api/site/versions/put { path, at }  put that version back as the page's drafts -> { errors, page }
import { FRONT_PAGES } from './front-door.js';

const NO_INDEX = { 'X-Robots-Tag': 'noindex, nofollow, noarchive', 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...NO_INDEX } });

// Only the platform's own pages, written as the platform keeps them ('/', '/about', never '/about/'): the 23 built
// pages, or a page made in the editor at a single-part address (E4; the platform checks it is one of its own).
export function pagePath(p) {
  const s = String(p || '').trim();
  const n = s.length > 1 ? s.replace(/\/+$/, '') : s;
  return FRONT_PAGES.includes(n) || (/^\/[a-z0-9]+(-[a-z0-9]+)*$/.test(n) && n.length <= 61 && !RESERVED.includes(n)) ? n : null;
}
// this Worker's own places, never a page of the platform's
const RESERVED = ['/admin', '/office', '/desk', '/tools', '/api', '/auth', '/r', '/enquiry', '/monument', '/brief'];
// What this Worker answers itself, set by worker.js (hostOwns): a new page can't take one of those addresses (E4)
let hostOwns = async () => false;
export function registerHostOwns(fn) { hostOwns = fn; }
const HOST_NAME = 'Phillips.';
const SLUG = s => (typeof s === 'string' && s.length <= 60 ? s : '');

// The Editor's own files (stage E0, 16 Dec 2026): the Site Platform keeps the editor's script and styles once for every
// site (site-platform src/editor/) and serves them at /_p/editor/. The admin hands them on at its own addresses, straight
// from phillips-site over the binding, so the editor never depends on the front door's switch. They hold no data, so they
// are served before the sign-in, like admin.html itself; each load checks its copy (ETag), so a platform deploy shows at once.
export const EDITOR_ASSETS = { '/admin/site/editor.js': '/_p/editor/editor.js', '/admin/site/editor.css': '/_p/editor/editor.css' };
export function isEditorAsset(path) { return Object.prototype.hasOwnProperty.call(EDITOR_ASSETS, path); }
export async function editorAsset(request, url, env) {
  const path = url.pathname;
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
  const site = env.PHILLIPS_SITE;
  if (!site || typeof site.fetch !== 'function') return new Response('', { status: 503, headers: NO_INDEX });
  const headers = new Headers();
  const seen = request.headers.get('If-None-Match');
  if (seen) headers.set('If-None-Match', seen);
  let res;
  try { res = await site.fetch(new Request(url.origin + EDITOR_ASSETS[path], { method: request.method, headers })); }
  catch (err) { console.error('site editor asset', path, err && err.message); return new Response('', { status: 503, headers: NO_INDEX }); }
  if (res.status !== 200 && res.status !== 304) { if (res.body) res.body.cancel().catch(() => {}); return new Response('', { status: 503, headers: NO_INDEX }); }
  const out = new Headers({ 'X-Robots-Tag': 'noindex, nofollow, noarchive', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
  for (const h of ['Content-Type', 'ETag']) if (res.headers.get(h)) out.set(h, res.headers.get(h));
  return new Response(res.status === 304 || request.method === 'HEAD' ? null : res.body, { status: res.status, headers: out });
}

// A form's id, as the platform makes them (Editor E17)
const FORM_ID = v => (typeof v === 'string' && /^[a-f0-9]{12}$/.test(v) ? v : null);

export function isSiteEditorPath(path) {
  return path === '/admin/site/frame' || path === '/admin/site/article-frame' || path === '/admin/site/form-frame' || path === '/admin/site/addon-frame' || path.startsWith('/admin/api/site/');
}

// Values typed in the editor: only short strings, keyed by field id. The platform checks each against its field.
function cleanValues(v) {
  const out = {};
  if (!v || typeof v !== 'object') return out;
  for (const [k, val] of Object.entries(v)) if (/^[\w.-]{1,80}$/.test(k) && typeof val === 'string' && val.length <= 4000) out[k] = val;
  return out;
}

// Every editor call is timed in the Worker's log ("site editor <path> <ms>ms"), so a slow step shows in the logs
// (speed, Lewis, 13 Dec 2026).
export async function siteEditor(request, url, env, email) {
  const t0 = Date.now();
  const res = await editorCall(request, url, env, email);
  console.log('site editor', request.method, url.pathname, res && res.status, (Date.now() - t0) + 'ms');
  return res;
}

async function editorCall(request, url, env, email) {
  const path = url.pathname.replace(/\/+$/, '');
  const method = request.method;
  const site = env.PHILLIPS_SITE;
  if (!site || typeof site.sitePages !== 'function') return json({ error: 'Something went wrong. Try again.' }, 503);

  try {
    if (path === '/admin/site/frame' && method === 'GET') {
      const p = pagePath(url.searchParams.get('page'));
      if (!p) return new Response('Not found', { status: 404, headers: NO_INDEX });
      // View version (Tester fixes 1): at, one of the page's Publish times or 'built'; the platform checks it is one
      const at = url.searchParams.get('at');
      if (at != null && !VERSION_AT(at)) return new Response('Not found', { status: 404, headers: NO_INDEX });
      // the footer's or top bar's own versions (D1 blind fixes F01): every names their sections; the platform checks them
      const every = url.searchParams.get('every');
      if (every != null && !EVERY(every)) return new Response('Not found', { status: 404, headers: NO_INDEX });
      const html = every != null ? await site.sitePreview(p, at, every) : at != null ? await site.sitePreview(p, at) : await site.sitePreview(p);
      // Same origin only: the admin reaches into this frame to outline and select the parts of the page.
      return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'X-Frame-Options': 'SAMEORIGIN', 'Content-Security-Policy': "frame-ancestors 'self'", ...NO_INDEX } });
    }
    // Add-ons (Editor E11 on, 24 Dec 2026): a module's own preview, such as a product as it would look. The platform checks
    // the module and the id (site-platform src/platform.js, addonFrame).
    if (path === '/admin/site/addon-frame' && method === 'GET') {
      const mod = ADDON_ID(url.searchParams.get('mod')), id = ART_ID(url.searchParams.get('id'));
      const html = mod && id && typeof site.siteAddonFrame === 'function' ? await site.siteAddonFrame(mod, id) : null;
      if (!html) return new Response('Not found', { status: 404, headers: NO_INDEX });
      return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'X-Frame-Options': 'SAMEORIGIN', 'Content-Security-Policy': "frame-ancestors 'self'", ...NO_INDEX } });
    }
    // an article as it would look (Editor E10): its draft, or an earlier version (v)
    if (path === '/admin/site/article-frame' && method === 'GET') {
      const id = ART_ID(url.searchParams.get('id')), v = url.searchParams.get('v');
      if (!id || typeof site.siteArticlePreview !== 'function' || (v != null && !/^\d{1,9}$/.test(v))) return new Response('Not found', { status: 404, headers: NO_INDEX });
      const html = await site.siteArticlePreview(id, v == null ? null : Number(v));
      return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'X-Frame-Options': 'SAMEORIGIN', 'Content-Security-Policy': "frame-ancestors 'self'", ...NO_INDEX } });
    }
    // Forms (Editor E17): a form as visitors will see it, and every Forms call in one; the platform checks it all again
    // (site-platform src/editor/formsapi.js): sub is the address after /forms, the query and body pass on as they are
    if (path === '/admin/site/form-frame' && method === 'GET') {
      const id = FORM_ID(url.searchParams.get('id'));
      if (!id || typeof site.siteFormPreview !== 'function') return new Response('Not found', { status: 404, headers: NO_INDEX });
      const html = await site.siteFormPreview(id);
      return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'X-Frame-Options': 'SAMEORIGIN', 'Content-Security-Policy': "frame-ancestors 'self'", ...NO_INDEX } });
    }
    if (path === '/admin/api/site/forms' || path.startsWith('/admin/api/site/forms/')) {
      if (typeof site.siteForms !== 'function') return json({ error: 'Something went wrong. Try again.' }, 503);
      const sub = path.slice('/admin/api/site/forms'.length);
      if (!/^(\/[a-z]{1,12})?$/.test(sub) || (method !== 'GET' && method !== 'POST')) return json({ error: 'Not found' }, 404);
      let fb = {};
      if (method === 'POST') { try { fb = await request.json(); } catch { /* empty */ } }
      if (JSON.stringify(fb).length > 80000) return json({ error: 'Bad request' }, 400);
      const query = {};
      for (const [k, v] of url.searchParams) if (/^[a-z]{1,12}$/.test(k)) query[k] = String(v).slice(0, 40);
      return json(await site.siteForms(method, sub, query, fb, email));
    }
    // Features and Articles (Editor E10)
    if (path === '/admin/api/site/features' && method === 'GET') return typeof site.siteFeatures === 'function' ? json(await site.siteFeatures()) : json({ error: 'Something went wrong. Try again.' }, 503);
    if (path === '/admin/api/site/articles' && method === 'GET') return typeof site.siteArticles === 'function' ? json(await site.siteArticles()) : json({ error: 'Something went wrong. Try again.' }, 503);
    if (path === '/admin/api/site/article' && method === 'GET') {
      const id = ART_ID(url.searchParams.get('id'));
      return id && typeof site.siteArticle === 'function' ? json(await site.siteArticle(id) || { error: 'Not found' }) : json({ error: 'Not found' }, 404);
    }
    if (path === '/admin/api/site/article/versions' && method === 'GET') {
      const id = ART_ID(url.searchParams.get('id')), off = Number(url.searchParams.get('offset') || 0);
      if (!id || !Number.isInteger(off) || off < 0 || off > 100000) return json({ error: 'Not found' }, 404);
      return json(await site.siteArticleVersions(id, off));
    }
    if (path === '/admin/api/site/article/picture' && method === 'POST') return await articlePictureUpload(request, site, email);
    // an add-on's picture (Editor E11 on), sent as an article's is
    if (path === '/admin/api/site/addon/picture' && method === 'POST') return await articlePictureUpload(request, site, email, true);
    if (path === '/admin/api/site/pages' && method === 'GET') return json(await site.sitePages());
    // Choose what goes live (E9 design round): a site Worker from before it answers 404, and the Editor then publishes all
    if (path === '/admin/api/site/waiting' && method === 'GET') {
      if (typeof site.siteWaiting !== 'function') return json({ error: 'Not found' }, 404);
      return json(await site.siteWaiting(email));
    }
    if (path === '/admin/api/site/page' && method === 'GET') {
      const p = pagePath(url.searchParams.get('path'));
      return p ? json(await site.sitePage(p)) : json({ error: 'Not found' }, 404);
    }
    if (path === '/admin/api/site/picture' && method === 'POST') return await pictureUpload(request, site, email);
    if (path === '/admin/api/site/sharepic/send' && method === 'POST') return typeof site.siteSharePicSend === 'function' ? await pictureUpload(request, site, email, files => site.siteSharePicSend(files, email)) : json({ error: 'Something went wrong. Try again.' }, 503);
    if (path === '/admin/api/site/sharepic' && method === 'GET') return typeof site.siteSharePic === 'function' ? json(await site.siteSharePic()) : json({ error: 'Something went wrong. Try again.' }, 503);
    // Pictures and Site details (Editor E6)
    if (path === '/admin/api/site/pictures' && method === 'GET') return typeof site.sitePictures === 'function' ? json(await site.sitePictures()) : json({ error: 'Something went wrong. Try again.' }, 503);
    if (path === '/admin/api/site/pictures/add' && method === 'POST') return await libraryUpload(request, site, email);
    // a picture added before tiles: the tile the editor made from its original (Editor E10 round blind run)
    if (path === '/admin/api/site/pictures/tile' && method === 'POST') {
      if (typeof site.sitePictureTile !== 'function') return json({ error: 'Something went wrong. Try again.' }, 503);
      let form; try { form = await request.formData(); } catch { return json({ error: 'Bad request' }, 400); }
      const t = form.get('tile');
      return json(await site.sitePictureTile(String(form.get('id') || ''), t && typeof t === 'object' && t.size <= 300 * 1024 ? await t.arrayBuffer() : null));
    }
    if (path === '/admin/api/site/versions' && method === 'GET') {
      const p = pagePath(url.searchParams.get('path')), off = Number(url.searchParams.get('offset') || 0);
      if (!p || !Number.isInteger(off) || off < 0 || off > 100000) return json({ error: 'Not found' }, 404);
      const every = url.searchParams.get('every');
      if (every != null && !EVERY(every)) return json({ error: 'Not found' }, 404);
      return typeof site.siteVersions === 'function' ? json(await site.siteVersions(p, off, every, email)) : json({ error: 'Something went wrong. Try again.' }, 503);
    }
    // the Overview and All changes (Editor E7): the signed-in address, so their own changes say "You"
    if (path === '/admin/api/site/overview' && method === 'GET') return typeof site.siteOverview === 'function' ? json(await site.siteOverview(email)) : json({ error: 'Something went wrong. Try again.' }, 503);
    if (path === '/admin/api/site/changes' && method === 'GET') return typeof site.siteChanges === 'function' ? json(await site.siteChanges(email)) : json({ error: 'Something went wrong. Try again.' }, 503);
    if (path === '/admin/api/site/details' && method === 'GET') return typeof site.siteDetails === 'function' ? json(await site.siteDetails()) : json({ error: 'Something went wrong. Try again.' }, 503);
    // Opening hours (Editor E23, H08): GOV.UK's bank holidays for one part of the UK, read by the site at most once a day
    if (path === '/admin/api/site/bankholidays' && method === 'GET') {
      const region = String(url.searchParams.get('region') || '');
      if (!/^[a-z-]{0,40}$/.test(region)) return json({ error: 'Not found' }, 404);
      return typeof site.siteBankHolidays === 'function' ? json(await site.siteBankHolidays(region)) : json({ error: 'Something went wrong. Try again.' }, 503);
    }
    // Old addresses (Editor E24): the tab
    if (path === '/admin/api/site/addresses' && method === 'GET') return typeof site.siteAddresses === 'function' ? json(await site.siteAddresses()) : json({ error: 'Something went wrong. Try again.' }, 503);
    // Cookies and privacy (Editor E28): what the site uses, the banner and the notice's four answers
    if (path === '/admin/api/site/privacy' && method === 'GET') return typeof site.sitePrivacy === 'function' ? json(await site.sitePrivacy()) : json({ error: 'Something went wrong. Try again.' }, 503);
    // the browser's own times for one picture swap (read, make, send, save, in ms), logged and nothing kept
    if (path === '/admin/api/site/timing' && method === 'POST') {
      let t = {};
      try { t = await request.json(); } catch { /* empty */ }
      const n = k => (Number.isFinite(+t[k]) ? Math.round(+t[k]) : null);
      console.log('site editor picture timing', JSON.stringify({ kb: n('kb'), px: String(t.px || '').slice(0, 20), read: n('read'), make: n('make'), sentKb: n('sentKb'), send: n('send'), save: n('save') }));
      return json({ ok: true });
    }
    if (method === 'POST') {
      let body = {};
      try { body = await request.json(); } catch { /* empty */ }
      if (path === '/admin/api/site/save') {
        const p = pagePath(body.path);
        if (!p) return json({ error: 'Not found' }, 404);
        return json(await site.siteSave(p, cleanValues(body.values), email));
      }
      if (path === '/admin/api/site/publish') {
        // units: the pages ('/about') and parts on every page ('top', 'footer', 'details', 'deals') ticked to go live
        const u = body.units;
        if (u != null && !(Array.isArray(u) && u.length && u.length <= 500 && u.every(x => typeof x === 'string' && x.length < 300))) return json({ error: 'Bad request' }, 400);
        return json(await site.sitePublish(email, u || null));
      }
      // Undo a publish (P08), from its toast
      if (path === '/admin/api/site/unpublish') {
        const at = String(body.at || '').slice(0, 40);
        if (!at || typeof site.siteUnpublish !== 'function') return json({ error: 'Not found' }, 404);
        return json(await site.siteUnpublish(email, at));
      }
      // moving, hiding and showing parts (Copy Desk ui-admin-site-move-parts): the page's new order and hidden parts
      if (path === '/admin/api/site/layout') {
        const p = pagePath(body.path);
        if (!p) return json({ error: 'Not found' }, 404);
        if (typeof site.siteLayout !== 'function') return json({ error: 'Something went wrong. Try again.' }, 503);
        const layout = cleanLayout(body.layout);
        if (!layout) return json({ error: 'Bad request' }, 400);
        return json(await site.siteLayout(p, layout, email));
      }
      // One change to a list on a page (Copy Desk ui-admin-site-lists, ui-admin-editor-parts-items): move an item (one
      // place, or to a place by dragging), hide or show it, add one, or remove one the owner added (E3).
      if (path === '/admin/api/site/list') {
        const p = pagePath(body.path);
        if (!p) return json({ error: 'Not found' }, 404);
        if (typeof site.siteList !== 'function') return json({ error: 'Something went wrong. Try again.' }, 503);
        const key = String(body.key || ''), act = String(body.act || ''), id = String(body.id || '');
        // to: a drag puts the item at that place among the items shown (E3)
        const to = act === 'to' && typeof body.to === 'number' ? body.to : null;
        if (!/^[a-z][a-z0-9-]{0,39}$/.test(key) || !LIST_ACTS.includes(act) || !/^[a-z0-9-]{0,40}$/.test(id) || (act !== 'add' && !id)
          || (act === 'to' && !(Number.isInteger(to) && to >= 0 && to < 100))) return json({ error: 'Bad request' }, 400);
        return json(await site.siteList(p, key, act, act === 'add' ? '' : id, email, to));
      }
      // Discard all changes (Editor E2): this page's own drafts; the footer's stay. Returns { ok, page }.
      if (path === '/admin/api/site/undo') {
        const p = pagePath(body.path);
        return p ? json(await site.siteUndo(p, email)) : json({ error: 'Not found' }, 404);
      }
      // Undo and Redo (Editor E2): a page's drafts put back exactly as the Editor kept them before or after one change
      // Earlier versions of this page (Tester fixes 1): put one back as the page's drafts
      if (path === '/admin/api/site/versions/put') {
        const p = pagePath(body.path), at = String(body.at || '');
        if (!p || !VERSION_AT(at)) return json({ error: 'Not found' }, 404);
        if (typeof site.siteVersionPut !== 'function') return json({ error: 'Something went wrong. Try again.' }, 503);
        const every = body.every == null ? null : String(body.every);
        if (every != null && !EVERY(every)) return json({ error: 'Not found' }, 404);
        return json(every != null ? await site.siteVersionPut(p, at, email, every) : await site.siteVersionPut(p, at, email));
      }
      if (path === '/admin/api/site/drafts') {
        const p = pagePath(body.path);
        if (!p) return json({ error: 'Not found' }, 404);
        if (typeof site.siteDrafts !== 'function') return json({ error: 'Something went wrong. Try again.' }, 503);
        const drafts = cleanDrafts(body.drafts);
        return drafts ? json(await site.siteDrafts(p, drafts, email)) : json({ error: 'Bad request' }, 400);
      }
      // Top bar links (Editor E26): a link moves to the footer (dir foot, id the link's), or a footer link to the top bar
      // (dir top, id '<column>:<item>')
      if (path === '/admin/api/site/topmove') {
        const p = pagePath(body.path), dir = String(body.dir || ''), id = String(body.id || '');
        if (!p) return json({ error: 'Not found' }, 404);
        if (typeof site.siteTopMove !== 'function') return json({ error: 'Something went wrong. Try again.' }, 503);
        if (!['foot', 'top'].includes(dir) || !/^(foot\d:)?[0-9]{1,3}$/.test(id)) return json({ error: 'Bad request' }, 400);
        return json(await site.siteTopMove(dir, id, p, email));
      }
      // Share preview (Editor E2): the page's link (get), a link (make: the one that works, never a second), or stop
      if (path === '/admin/api/site/share') {
        const p = pagePath(body.path), act = String(body.act || '');
        if (!p) return json({ error: 'Not found' }, 404);
        if (typeof site.siteShare !== 'function') return json({ error: 'Something went wrong. Try again.' }, 503);
        if (!['get', 'make', 'stop'].includes(act)) return json({ error: 'Bad request' }, 400);
        return json(await site.siteShare(p, act, email));
      }
      if (path === '/admin/api/site/pictures/words') {
        const id = PIC_ID(body.id);
        if (!id || typeof body.alt !== 'string') return json({ error: 'Not found' }, 404);
        return json(await site.sitePictureWords(id, body.alt.slice(0, 1000), email));
      }
      if (path === '/admin/api/site/pictures/remove') {
        const id = PIC_ID(body.id);
        if (!id || !['remove', 'back'].includes(body.act)) return json({ error: 'Not found' }, 404);
        return json(await site.sitePictureRemove(id, body.act, email));
      }
      // the getting started list: Mark as done, Hide this list, Show the getting started list (Editor E7)
      if (path === '/admin/api/site/overview') {
        if (!['look', 'hide', 'show'].includes(body.act)) return json({ error: 'Not found' }, 404);
        return typeof site.siteOverviewMark === 'function' ? json(await site.siteOverviewMark(body.act, email)) : json({ error: 'Something went wrong. Try again.' }, 503);
      }
      // Cookies and privacy (Editor E28): the four answers as typed, kept as drafts; the site checks each one
      if (path === '/admin/api/site/privacy') {
        const v = body.values && typeof body.values === 'object' ? Object.fromEntries(Object.entries(body.values).filter(([k, x]) => ['name', 'address', 'ico', 'keep'].includes(k) && typeof x === 'string').map(([k, x]) => [k, x.slice(0, 400)])) : null;
        if (!v) return json({ error: 'Bad request' }, 400);
        return typeof site.sitePrivacySave === 'function' ? json(await site.sitePrivacySave(v, email)) : json({ error: 'Something went wrong. Try again.' }, 503);
      }
      if (path === '/admin/api/site/details') {
        const v = cleanDetails(body.values);
        if (!v) return json({ error: 'Bad request' }, 400);
        return json(await site.siteDetailsSave(v, email));
      }
      if (path === '/admin/api/site/sharepic') {
        const x = body.value;
        const v = x === '' ? '' : x && typeof x === 'object' ? { ref: String(x.ref || '').slice(0, 200), alt: String(x.alt || '').slice(0, 1000), ...(typeof x.pic === 'string' ? { pic: x.pic.slice(0, 80) } : {}) } : null;
        if (v === null) return json({ error: 'Bad request' }, 400);
        return typeof site.siteSharePicSave === 'function' ? json(await site.siteSharePicSave(v, email)) : json({ error: 'Something went wrong. Try again.' }, 503);
      }
      // New page (Editor E4): a copy of one of the site's page designs at /<slug>
      if (path === '/admin/api/site/newpage') {
        if (typeof site.siteCreate !== 'function') return json({ error: 'Something went wrong. Try again.' }, 503);
        const slug = SLUG(body.slug), design = String(body.design || '').slice(0, 40), name = String(body.name || '').slice(0, 200), group = String(body.group || '').slice(0, 60);
        const owned = /^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) && await hostOwns('/' + slug, env) ? HOST_NAME : null;
        return json(await site.siteCreate(design, name, slug, group, email, owned));
      }
      if (path === '/admin/api/site/address') {
        const p = pagePath(body.path), slug = SLUG(body.slug);
        if (!p) return json({ error: 'Not found' }, 404);
        if (typeof site.siteAddress !== 'function') return json({ error: 'Something went wrong. Try again.' }, 503);
        const owned = /^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) && '/' + slug !== p && await hostOwns('/' + slug, env) ? HOST_NAME : null;
        return json(await site.siteAddress(p, slug, email, owned));
      }
      // Old addresses (Editor E24): the tab and its changes, which the site checks again; a live page's new address can't be
      // one this Worker answers itself
      if (path.startsWith('/admin/api/site/addresses/')) {
        if (typeof site.siteAddressSave !== 'function') return json({ error: 'Something went wrong. Try again.' }, 503);
        const A = v => (typeof v === 'string' && v.length <= 500 ? v : '');
        const act = path.slice('/admin/api/site/addresses/'.length);
        if (act === 'save') {
          const o = { path: A(body.path), was: body.was ? A(body.was) : null };
          if (body.url != null) o.url = A(body.url); else o.page = pagePath(body.page);
          return json(await site.siteAddressSave(o, email));
        }
        if (act === 'remove') return json(await site.siteAddressRemove(A(body.path), email));
        if (act === 'restore') {
          const r = body.row && typeof body.row === 'object' ? body.row : null;
          return json(await site.siteAddressRestore(r ? { path: A(r.path), to_page: r.to_page ? pagePath(r.to_page) : null, to_url: r.to_url ? A(r.to_url) : null, made: String(r.made || ''), at: A(r.at) } : null, email));
        }
        if (act === 'hide') return json(await site.siteAddressHide(A(body.path), !!body.on));
        if (act === 'sheet') {
          const rows = Array.isArray(body.rows) ? body.rows.slice(0, 5000).map(r => (Array.isArray(r) ? [A(r[0]), A(r[1])] : ['', ''])) : [];
          return json(await site.siteAddressSheet(rows, !!body.apply, email));
        }
        return json({ error: 'Not found' }, 404);
      }
      if (path === '/admin/api/site/address/live') {
        const p = pagePath(body.path), slug = SLUG(body.slug);
        if (!p) return json({ error: 'Not found' }, 404);
        if (typeof site.siteAddressLive !== 'function') return json({ error: 'Something went wrong. Try again.' }, 503);
        const owned = /^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) && '/' + slug !== p && await hostOwns('/' + slug, env) ? HOST_NAME : null;
        return json(await site.siteAddressLive(p, slug, email, owned));
      }
      // Features (Editor E10): a switch, and the list page's name and address
      if (path === '/admin/api/site/features') {
        if (typeof site.siteFeatureSet !== 'function') return json({ error: 'Something went wrong. Try again.' }, 503);
        const id = String(body.id || '');
        if (!/^[a-z]{1,20}$/.test(id) || typeof body.on !== 'boolean') return json({ error: 'Bad request' }, 400);
        return json(await site.siteFeatureSet(id, body.on, email));
      }
      if (path === '/admin/api/site/features/place') {
        if (typeof site.siteArticlesPlace !== 'function') return json({ error: 'Something went wrong. Try again.' }, 503);
        const name = String(body.name || '').slice(0, 200), slug = body.slug == null ? null : SLUG(body.slug);
        const want = slug || slugFrom(name);
        const owned = /^[a-z0-9]+(-[a-z0-9]+)*$/.test(want) && await hostOwns('/' + want, env) ? HOST_NAME : null;
        return json(await site.siteArticlesPlace(name, slug, email, owned));
      }
      // Add-ons (Editor E11 on): one address for every module that names its own calls (Products and Orders first), so a
      // new one needs no change here. The platform checks the module, the call and the args. Two things only this Worker
      // knows: which addresses it serves itself, and where Stripe may send the owner back to.
      if (path === '/admin/api/site/addon') {
        if (typeof site.siteAddon !== 'function') return json({ error: 'Something went wrong. Try again.' }, 503);
        const mod = ADDON_ID(body.mod), call = typeof body.call === 'string' && /^[a-zA-Z]{1,40}$/.test(body.call) ? body.call : null;
        const args = body.args == null ? {} : body.args;
        if (!mod || !call || typeof args !== 'object' || Array.isArray(args) || JSON.stringify(args).length > 30000) return json({ error: 'Bad request' }, 400);
        if (args.back != null && !(typeof args.back === 'string' && args.back.length <= 300 && (args.back === url.origin + '/admin' || args.back.startsWith(url.origin + '/admin#')))) return json({ error: 'Bad request' }, 400);
        let owned = null;
        if (call === 'place') { const want = SLUG(args.slug) || slugFrom(args.name); owned = /^[a-z0-9]+(-[a-z0-9]+)*$/.test(want) && await hostOwns('/' + want, env) ? HOST_NAME : null; }
        return json(await site.siteAddon(mod, call, args, email, owned));
      }
      // Bookings (Editor E12): one call for every screen (the platform's src/bookings/door.js names them), and the
      // booking page's name and address (the Features tab)
      if (path === '/admin/api/site/bookings') {
        if (typeof site.siteBookings !== 'function') return json({ error: 'Something went wrong. Try again.' }, 503);
        const call = typeof body.call === 'string' && BOOKING_CALLS.includes(body.call) ? body.call : null;
        const args = body.args == null ? {} : body.args;
        if (!call || !args || typeof args !== 'object' || Array.isArray(args) || JSON.stringify(args).length > 8000) return json({ error: 'Bad request' }, 400);
        return json(await site.siteBookings(call, args, email));
      }
      if (path === '/admin/api/site/bookings/place') {
        if (typeof site.siteBookingsPlace !== 'function') return json({ error: 'Something went wrong. Try again.' }, 503);
        const name = String(body.name || '').slice(0, 200), slug = body.slug == null ? null : SLUG(body.slug);
        const want = slug || slugFrom(name);
        const owned = /^[a-z0-9]+(-[a-z0-9]+)*$/.test(want) && await hostOwns('/' + want, env) ? HOST_NAME : null;
        return json(await site.siteBookingsPlace(name, slug, email, owned));
      }
      // the list page's link in the footer (Editor E10 design round): act add or remove, a waiting change
      if (path === '/admin/api/site/features/link') {
        if (typeof site.siteArticlesFooterLink !== 'function') return json({ error: 'Something went wrong. Try again.' }, 503);
        // publish: only the News link goes live; with:<id> / without: it goes live with a scheduled first article (19 Dec 2026)
        const act = /^(add|remove|publish|without|with:[a-f0-9]{16})$/.test(String(body.act || '')) ? body.act : null;
        if (!act) return json({ error: 'Bad request' }, 400);
        return json(await site.siteArticlesFooterLink(act, email));
      }
      // Articles (Editor E10): ids are the platform's own
      if (path.startsWith('/admin/api/site/article')) {
        if (typeof site.siteArticleCreate !== 'function') return json({ error: 'Something went wrong. Try again.' }, 503);
        if (path === '/admin/api/site/article/new') return json(await site.siteArticleCreate(email));
        const id = ART_ID(body.id);
        if (!id) return json({ error: 'Not found' }, 404);
        if (path === '/admin/api/site/article/save') {
          const a = body.article === null ? null : cleanArticle(body.article);
          if (a === undefined) return json({ error: 'Bad request' }, 400);
          return json(await site.siteArticleSave(id, a, email));
        }
        if (path === '/admin/api/site/article/address') return json(await site.siteArticleAddress(id, SLUG(body.slug), email));
        if (path === '/admin/api/site/article/publish') {
          const act = String(body.act || '');
          if (!['now', 'schedule', 'draft'].includes(act)) return json({ error: 'Bad request' }, 400);
          const day = act === 'schedule' ? String(body.day || '').slice(0, 10) : null, time = act === 'schedule' ? String(body.time || '').slice(0, 5) : null;
          return json(await site.siteArticlePublish(id, act, email, day, time));
        }
        if (path === '/admin/api/site/article/down') return json(await site.siteArticleDown(id, !!body.down, email));
        if (path === '/admin/api/site/article/versions/put') {
          if (!Number.isInteger(body.vid) || body.vid < 1) return json({ error: 'Not found' }, 404);
          return json(await site.siteArticleVersionPut(id, body.vid, email));
        }
        if (path === '/admin/api/site/article/share') {
          if (!['get', 'make', 'stop'].includes(body.act)) return json({ error: 'Bad request' }, 400);
          return json(await site.siteArticleShare(id, body.act, email));
        }
      }
      // Take a page down, or put it back (Editor E4): to is a page of the site, or '' to put it back
      if (path === '/admin/api/site/down') {
        const p = pagePath(body.path), to = body.to === '' ? '' : pagePath(body.to);
        if (!p || to == null) return json({ error: 'Not found' }, 404);
        if (typeof site.siteDown !== 'function') return json({ error: 'Something went wrong. Try again.' }, 503);
        return json(await site.siteDown(p, to, email));
      }
    }
  } catch (err) {
    console.error('site editor', path, err && err.message);
    return json({ error: 'Something went wrong. Try again.' }, 502);
  }
  return json({ error: 'Not found' }, 404);
}

// Articles (Editor E10): an article's id, and what was typed. The platform tidies and checks every word; this only keeps
// junk out (plain strings, a few hundred blocks at most).
export const ART_ID = v => (typeof v === 'string' && /^[0-9a-f]{16}$/.test(v) ? v : null);
// the Bookings calls the platform's door takes (site-platform src/bookings/door.js CALLS; keep the two lists the same)
const BOOKING_CALLS = ['state', 'serviceSave', 'serviceTaking', 'rulesSave', 'hoursSave', 'personSave', 'personRemove', 'offSave', 'offRemove', 'day', 'list', 'booking', 'free', 'add', 'block', 'blockRemove', 'move', 'cancel', 'noshow', 'notes', 'resend', 'seen', 'reminders'];
const ADDON_ID = v => (typeof v === 'string' && /^[a-z]{1,20}$/.test(v) ? v : null);
const slugFrom = n => String(n || '').toLowerCase().replace(/&/g, ' and ').replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');
export function cleanArticle(a) {
  if (!a || typeof a !== 'object' || Array.isArray(a)) return undefined;
  const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
  const pic = p => (p && typeof p === 'object' ? { ...(typeof p.ref === 'string' ? { ref: p.ref.slice(0, 60) } : {}), ...(typeof p.src === 'string' ? { src: p.src.slice(0, 300) } : {}), alt: str(p.alt, 1000), ...(typeof p.pic === 'string' ? { pic: p.pic.slice(0, 300) } : {}) } : null);
  if (a.body != null && (!Array.isArray(a.body) || a.body.length > 300)) return undefined;
  const body = (a.body || []).filter(b => b && typeof b === 'object').map(b => b.t === 'ul' ? { t: 'ul', items: (Array.isArray(b.items) ? b.items : []).slice(0, 50).map(i => str(i, 1000)) } : b.t === 'pic' ? { t: 'pic', ...pic(b) } : { t: str(b.t, 4), x: str(b.x, 8000) });
  // the article's own sharing picture (E29 article, Lewis 20 Dec 2026), passed on only when it has a picture
  const share = a.share && typeof a.share === 'object' && typeof a.share.ref === 'string' ? pic(a.share) : null;
  return { title: str(a.title, 1000), summary: str(a.summary, 2000), pic: pic(a.pic), ...(share ? { share } : {}), body };
}
async function articlePictureUpload(request, site, email, addon = false) {
  if (typeof (addon ? site.siteAddonPicture : site.siteArticlePicture) !== 'function') return json({ error: 'Something went wrong. Try again.' }, 503);
  let form;
  try { form = await request.formData(); } catch { return json({ error: 'Something went wrong. Try again.' }, 400); }
  const spot = form.get('spot') === 'body' ? 'body' : 'main', mod = ADDON_ID(form.get('mod'));
  if (addon && !mod) return json({ error: 'Bad request' }, 400);
  const files = form.getAll('file');
  if (!files.length || files.length > PIC_MAX_FILES) return json({ error: 'Something went wrong. Try again.' }, 400);
  const out = [];
  for (const f of files) {
    const m = typeof f === 'object' && f && PIC_NAME.exec(f.name || '');
    if (!m || f.size > PIC_MAX_BYTES) return json({ error: 'Something went wrong. Try again.' }, 400);
    const data = await f.arrayBuffer();
    const type = pictureMagic(data);
    if (!type || (type === 'image/webp') !== (m[3] === 'webp')) return json({ error: 'Something went wrong. Try again.' }, 400);
    out.push({ shape: m[1], width: Number(m[2]), type, data });
  }
  return json(addon ? await site.siteAddonPicture(mod, out, email) : await site.siteArticlePicture(spot, out, email));
}

// A new picture for a picture field. The browser has already fitted and resized it into every shape the spot needs;
// only those small files come here. Checked here (type, size, names) and again by the platform, which keeps them in R2.
const LIST_ACTS = ['up', 'down', 'hide', 'show', 'add', 'remove', 'to'];
// Drafts put back by Undo and Redo: { own, shared }, each { fieldId: text or null }. The platform checks every field
// belongs to the page and every value's format; this only keeps junk out.
export function cleanDrafts(d) {
  if (!d || typeof d !== 'object') return null;
  const out = { own: {}, shared: {} };
  let n = 0;
  for (const side of ['own', 'shared']) {
    const v = d[side];
    if (v == null) continue;
    if (typeof v !== 'object' || Array.isArray(v)) return null;
    for (const [k, x] of Object.entries(v)) {
      if (!/^[\w.-]{1,80}$/.test(k) || !(x === null || (typeof x === 'string' && x.length <= 20000)) || ++n > 400) return null;
      out[side][k] = x;
    }
  }
  return out;
}
// A layout is the page's part keys in order and the hidden ones: short plain keys, each once, hidden ones among them.
// Added parts (Editor E3) say which of the site's designs each one is: { key: design }, every key in the order.
// The platform checks them against the page (fixed and linked parts, the site's designs); this only keeps junk out.
const PART_KEY = /^[a-z0-9][a-z0-9-]{0,39}$/, DESIGN = /^[A-Za-z][A-Za-z0-9]{0,39}$/;
export function cleanLayout(l) {
  if (!l || !Array.isArray(l.order) || !Array.isArray(l.hidden || [])) return null;
  const order = l.order, hidden = l.hidden || [];
  if (order.length < 1 || order.length > 60 || hidden.length > order.length) return null;
  if (!order.every(k => typeof k === 'string' && PART_KEY.test(k)) || new Set(order).size !== order.length) return null;
  if (!hidden.every(k => order.includes(k)) || new Set(hidden).size !== hidden.length) return null;
  const added = l.added == null ? null : l.added;
  if (added !== null) {
    if (typeof added !== 'object' || Array.isArray(added)) return null;
    const e = Object.entries(added);
    if (e.length > 20 || !e.every(([k, v]) => order.includes(k) && typeof v === 'string' && DESIGN.test(v))) return null;
  }
  return { order: [...order], hidden: [...hidden], ...(added && Object.keys(added).length ? { added: { ...added } } : {}) };
}

// A version of a page (Tester fixes 1): a Publish time as the platform keeps it, or 'built' (as first built)
export const VERSION_AT = v => typeof v === 'string' && (v === 'built' || /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(v));
// the footer's or top bar's sections, for their own Earlier versions (D1 blind fixes F01): 'foot,foot1' or 'top'
export const EVERY = v => typeof v === 'string' && /^[a-z][a-z0-9]{0,30}(,[a-z][a-z0-9]{0,30}){0,9}$/.test(v);
// A picture in Pictures (Editor E6): one added there, one the site was built with (its address), or a ref
export const PIC_ID = v => (typeof v === 'string' && (/^lib:[0-9a-f]{32}\.(webp|jpg|png)$/.test(v) || /^[0-9a-f]{32}\.(webp|jpg)$/.test(v) || /^\/[\w./-]{1,200}\.(webp|jpe?g|png)$/i.test(v)) ? v : null);
// Site details as typed: short text boxes and at most 6 social links; the platform checks each one
const DETAIL_TEXT = ['name', 'phone', 'address', 'areas', 'coName', 'coNumber', 'coOffice'];
export function cleanDetails(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const out = {};
  for (const k of DETAIL_TEXT) if (k in v) { if (typeof v[k] !== 'string' || v[k].length > 400) return null; out[k] = v[k]; }
  // Opening hours (Editor E23): JSON text; the site checks every part (src/hours.js)
  if ('hours' in v) { if (typeof v.hours !== 'string' || v.hours.length > 12000) return null; out.hours = v.hours; }
  if ('social' in v) {
    if (!Array.isArray(v.social) || v.social.length > 6) return null;
    if (!v.social.every(x => x && typeof x.site === 'string' && x.site.length <= 40 && typeof x.url === 'string' && x.url.length <= 500)) return null;
    out.social = v.social.map(x => ({ site: x.site, url: x.url }));
  }
  return out;
}
// A picture's original for Pictures (E6): the browser has made it at most 3000 wide
const LIB_MAX_BYTES = 12 * 1024 * 1024;
async function libraryUpload(request, site, email) {
  if (typeof site.sitePictureAdd !== 'function') return json({ error: 'Something went wrong. Try again.' }, 503);
  let form;
  try { form = await request.formData(); } catch { return json({ error: 'Something went wrong. Try again.' }, 400); }
  const f = form.get('file');
  if (!f || typeof f !== 'object' || f.size > LIB_MAX_BYTES) return json({ error: 'This file is over 20 MB. Choose a smaller one.' }, 400);
  const data = await f.arrayBuffer();
  const b = new Uint8Array(data.slice(0, 8));
  const png = b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
  if (!pictureMagic(data) && !png) return json({ error: 'We can\u2019t use this file. Choose a JPEG, PNG or WebP picture.' }, 400);
  // the small tile the browser made (Editor E10 round build note); the platform keeps it only if it is a JPEG
  const t = form.get('tile');
  const tile = t && typeof t === 'object' && t.size <= 300 * 1024 ? await t.arrayBuffer() : null;
  try { return json(await site.sitePictureAdd(data, email, tile)); } catch (err) { return json({ error: (err && err.message) || 'Something went wrong. Try again.' }, 400); }
}

const PIC_MAX_FILES = 12, PIC_MAX_BYTES = 1.5 * 1024 * 1024;
const PIC_NAME = /^([a-z]{1,20})-(\d{2,5})\.(webp|jpg)$/;
export function pictureMagic(bytes) {
  const b = new Uint8Array(bytes.slice(0, 12));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (String.fromCharCode(...b.slice(0, 4)) === 'RIFF' && String.fromCharCode(...b.slice(8, 12)) === 'WEBP') return 'image/webp';
  return null;
}
async function pictureUpload(request, site, email, send = null) {
  if (!send && typeof site.sitePicture !== 'function') return json({ error: 'Something went wrong. Try again.' }, 503);
  let form;
  try { form = await request.formData(); } catch { return json({ error: 'Something went wrong. Try again.' }, 400); }
  const p = pagePath(form.get('path'));
  const id = String(form.get('id') || '');
  if (!send && (!p || !/^[\w.-]{1,80}$/.test(id))) return json({ error: 'Not found' }, 404);
  const files = form.getAll('file');
  if (!files.length || files.length > PIC_MAX_FILES) return json({ error: 'Something went wrong. Try again.' }, 400);
  const out = [];
  for (const f of files) {
    const m = typeof f === 'object' && f && PIC_NAME.exec(f.name || '');
    if (!m || f.size > PIC_MAX_BYTES) return json({ error: 'Something went wrong. Try again.' }, 400);
    const data = await f.arrayBuffer();
    const type = pictureMagic(data);
    if (!type || (type === 'image/webp') !== (m[3] === 'webp')) return json({ error: 'Something went wrong. Try again.' }, 400);
    out.push({ shape: m[1], width: Number(m[2]), type, data });
  }
  return json(await (send ? send(out) : site.sitePicture(p, id, out, email)));
}

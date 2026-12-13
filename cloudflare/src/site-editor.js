// The admin's Website editor (Site place, Pages tab; Lewis approved the design and words on 11 Dec 2026). The admin draws
// the editor itself; the words live on the Site Platform's phillips-site Worker, asked through the PHILLIPS_SITE binding's
// RPC methods (site-platform src/door.js), never over HTTP. Every call here comes after the admin's own Google sign-in
// (admin.js) and passes the signed-in address as `who`.
// Design: Figma group file, page 18, "Admin · P. Site · Visual editor". Words: Copy Desk ui-admin-site-pages (approved).
//
//   GET  /admin/api/site/pages               every page, its status, last change and 14 days of visits
//   GET  /admin/api/site/page?path=/about    one page's parts and fields
//   POST /admin/api/site/save    { path, values: { fieldId: text } }
//   POST /admin/api/site/publish
//   POST /admin/api/site/undo    { path }
//   POST /admin/api/site/picture multipart: path, id, file (each shape 1x and 2x, made in the browser) -> { ref }
//   GET  /admin/site/frame?page=/about       the page with its drafts in, for the click-to-edit frame and Preview
import { FRONT_PAGES } from './front-door.js';

const NO_INDEX = { 'X-Robots-Tag': 'noindex, nofollow, noarchive', 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...NO_INDEX } });

// Only the platform's own pages, written as the platform keeps them ('/', '/about', never '/about/').
export function pagePath(p) {
  const s = String(p || '').trim();
  const n = s.length > 1 ? s.replace(/\/+$/, '') : s;
  return FRONT_PAGES.includes(n) ? n : null;
}

export function isSiteEditorPath(path) {
  return path === '/admin/site/frame' || path.startsWith('/admin/api/site/');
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
      const html = await site.sitePreview(p);
      // Same origin only: the admin reaches into this frame to outline and select the parts of the page.
      return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'X-Frame-Options': 'SAMEORIGIN', 'Content-Security-Policy': "frame-ancestors 'self'", ...NO_INDEX } });
    }
    if (path === '/admin/api/site/pages' && method === 'GET') return json(await site.sitePages());
    if (path === '/admin/api/site/page' && method === 'GET') {
      const p = pagePath(url.searchParams.get('path'));
      return p ? json(await site.sitePage(p)) : json({ error: 'Not found' }, 404);
    }
    if (path === '/admin/api/site/picture' && method === 'POST') return await pictureUpload(request, site, email);
    if (method === 'POST') {
      let body = {};
      try { body = await request.json(); } catch { /* empty */ }
      if (path === '/admin/api/site/save') {
        const p = pagePath(body.path);
        if (!p) return json({ error: 'Not found' }, 404);
        return json(await site.siteSave(p, cleanValues(body.values), email));
      }
      if (path === '/admin/api/site/publish') return json(await site.sitePublish(email));
      if (path === '/admin/api/site/undo') {
        const p = pagePath(body.path);
        return p ? json(await site.siteUndo(p, email)) : json({ error: 'Not found' }, 404);
      }
    }
  } catch (err) {
    console.error('site editor', path, err && err.message);
    return json({ error: 'Something went wrong. Try again.' }, 502);
  }
  return json({ error: 'Not found' }, 404);
}

// A new picture for a picture field. The browser has already fitted and resized it into every shape the spot needs;
// only those small files come here. Checked here (type, size, names) and again by the platform, which keeps them in R2.
const PIC_MAX_FILES = 12, PIC_MAX_BYTES = 1.5 * 1024 * 1024;
const PIC_NAME = /^([a-z]{1,20})-(\d{2,5})\.(webp|jpg)$/;
export function pictureMagic(bytes) {
  const b = new Uint8Array(bytes.slice(0, 12));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (String.fromCharCode(...b.slice(0, 4)) === 'RIFF' && String.fromCharCode(...b.slice(8, 12)) === 'WEBP') return 'image/webp';
  return null;
}
async function pictureUpload(request, site, email) {
  if (typeof site.sitePicture !== 'function') return json({ error: 'Something went wrong. Try again.' }, 503);
  let form;
  try { form = await request.formData(); } catch { return json({ error: 'Something went wrong. Try again.' }, 400); }
  const p = pagePath(form.get('path'));
  const id = String(form.get('id') || '');
  if (!p || !/^[\w.-]{1,80}$/.test(id)) return json({ error: 'Not found' }, 404);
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
  return json(await site.sitePicture(p, id, out, email));
}

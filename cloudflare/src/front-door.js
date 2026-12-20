// The front door to the Site Platform (10 Dec 2026, Lewis's option B; vault 04_Projects/Client Dashboard Kit/
// 05_Phillips Site on the Platform Plan.md). The 23 word pages below and the platform's own routes under /_p/ (a page
// counting its view) are answered by the phillips-site Worker (~/Developer/site-platform, sites/phillips) through the
// PHILLIPS_SITE service binding (entrypoint FrontSite, never reachable over HTTP). This Worker keeps the domain and
// everything else: the admin, the free tools, the Monday Brief, the contact form (/enquiry), the styles and pictures the
// pages load, and GTM plus the consent banner, which it still adds to every page it gets back (withGtm in worker.js).
//
// Off switch: set FRONT_DOOR to false (or the var FRONT_DOOR to "off" in wrangler.jsonc) and every address goes back to
// today's files in this repo, exactly as before. If the platform fails or errors on a page, that page falls back to
// today's file too; /_p/ has no fallback.
// /office is closed here since 11 Dec 2026: for our own site the admin is the office (Site place, Pages tab,
// site-editor.js, which asks the platform through the same binding's RPC methods). Client sites keep their offices.
//
// The list must match `pages` in site-platform's sites/phillips/site.config.js (front-door.test.mjs checks it when that
// checkout is on this Mac). A page added there is served here only once it is added below.

export const FRONT_DOOR = true;

export const FRONT_PAGES = [
  '/', '/about', '/work',
  '/consultancy', '/google-ads', '/web-design', '/local-seo', '/marketing-systems',
  '/free-checks',
  '/guides',
  '/guides/fix-google-ads-conversion-tracking',
  '/guides/fix-performance-max-assets',
  '/guides/ga4-imports-break-smart-bidding',
  '/guides/google-ads-ad-assets',
  '/guides/google-ads-audiences',
  '/guides/google-ads-audit-checklist',
  '/guides/google-ads-bidding-strategy',
  '/guides/google-ads-landing-pages',
  '/guides/google-shopping-feed',
  '/guides/improve-google-ads-quality-score',
  '/guides/target-cpa-few-conversions',
  '/privacy', '/terms',
];
const PAGE_SET = new Set(FRONT_PAGES);

export function frontDoorOn(env) {
  return FRONT_DOOR && !!(env && env.PHILLIPS_SITE) && String((env && env.FRONT_DOOR) || '').toLowerCase() !== 'off';
}

// What the platform answers for this address: 'page' (one of the 23, with or without the trailing slash), 'platform'
// (/_p/...), or null (this Worker answers it, as before).
export function frontKind(pathname) {
  if (pathname.startsWith('/_p/')) return 'platform';
  const p = pathname.length > 1 ? pathname.replace(/\/$/, '') : pathname;
  return PAGE_SET.has(p) ? 'page' : null;
}

// The request as the platform sees it: the same address (a page without its trailing slash, as the platform's files are
// kept), only the platform's own sp_ cookies (never the admin's or the free tools'), redirects handed back as they are.
function forwardRequest(request, url, kind) {
  const to = new URL(url.href);
  if (kind === 'page' && to.pathname.length > 1) to.pathname = to.pathname.replace(/\/$/, '');
  const headers = new Headers(request.headers);
  const own = (request.headers.get('Cookie') || '').split(';').map(c => c.trim()).filter(c => c.startsWith('sp_'));
  if (own.length) headers.set('Cookie', own.join('; '));
  else headers.delete('Cookie');
  const hasBody = request.method !== 'GET' && request.method !== 'HEAD';
  return new Request(to.href, { method: request.method, headers, body: hasBody ? request.body : null, redirect: 'manual', duplex: 'half', cf: request.cf });
}

// Returns the answer, or null when this Worker should serve the address itself (the switch is off, the address is not
// the platform's, or a page could not be had from the platform, so today's file is served).
// `tag` is withGtm; `finish` lets the caller finish a page first (the /guides latest-issue card).
export async function frontDoor(request, url, env, { tag, finish } = {}) {
  if (!frontDoorOn(env)) return null;
  const kind = frontKind(url.pathname);
  if (!kind) return null;

  if (kind === 'page') {
    if (request.method !== 'GET' && request.method !== 'HEAD') return null;
    // One address per page, as today: /about to /about/ (301). The home page is only ever '/'.
    if (url.pathname !== '/' && !url.pathname.endsWith('/')) return Response.redirect(new URL(url.pathname + '/' + url.search, url).href, 301);
  }

  let res = null;
  try { res = await env.PHILLIPS_SITE.fetch(forwardRequest(request, url, kind)); }
  catch (err) { console.error('phillips-site failed', url.pathname, err && err.message); }

  if (kind !== 'page') {
    // The platform's routes are not public pages: no GTM, no banner, never indexed.
    if (!res) return new Response(null, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    const out = new Response(res.body, res);
    out.headers.set('X-Robots-Tag', 'noindex, nofollow');
    return out;
  }

  // A page the platform could not give: today's file instead, so a visitor never sees an error for it.
  if (!res || res.status >= 500 || (res.status !== 200 && res.status !== 304 && !(res.status >= 300 && res.status < 400))) {
    if (res && res.body) res.body.cancel().catch(() => {});
    return null;
  }
  if (finish) res = await finish(res);
  return tag ? tag(res) : res;
}

// Pages made in the editor (Editor E4, 17 Dec 2026), and Articles (E10): a one or two part address such as /google-ads-for-trades that no file
// here answers. route() in worker.js asks the platform for it last, only when this Worker's own files have nothing there.
export function madeKind(pathname) {
  const p = pathname.length > 1 ? pathname.replace(/\/$/, '') : pathname;
  // one part (a made page, or the articles' list page) or two (an article, Editor E10: /news/<slug>)
  return /^\/[a-z0-9]+(-[a-z0-9]+)*(\/[a-z0-9]+(-[a-z0-9]+)*)?$/.test(p) && p.length <= 130 && !PAGE_SET.has(p);
}
// The platform's answer for such an address, or null (not one of its pages, or the switch is off): a page (with GTM via
// tag, the address with its trailing slash as every page here), or the temporary move of a page taken down.
export async function frontMade(request, url, env, { tag } = {}) {
  if (!frontDoorOn(env) || !madeKind(url.pathname) || (request.method !== 'GET' && request.method !== 'HEAD')) return null;
  let res = null;
  try { res = await env.PHILLIPS_SITE.fetch(forwardRequest(request, url, 'page')); }
  catch (err) { console.error('phillips-site failed', url.pathname, err && err.message); }
  if (!res) return null;
  if (res.status >= 300 && res.status < 400) return res;
  if (res.status !== 200) { if (res.body) res.body.cancel().catch(() => {}); return null; }
  if (!url.pathname.endsWith('/')) { if (res.body) res.body.cancel().catch(() => {}); return Response.redirect(new URL(url.pathname + '/' + url.search, url).href, 301); }
  return tag ? tag(res) : res;
}

// Old addresses (Editor E24, 20 Dec 2026): any other address nothing here answers goes to the platform once, which sends
// visitors on from an old address (a permanent 301), or counts the address as tried for the editor's Old addresses tab
// (junk such as /wp-admin is never counted). Only a move comes back; anything else stays this Worker's own 404 page.
export async function frontOld(request, url, env) {
  if (!frontDoorOn(env) || request.method !== 'GET' || url.pathname.length > 300 || url.pathname.startsWith('/_p/')) return null;
  let res = null;
  try { res = await env.PHILLIPS_SITE.fetch(forwardRequest(request, url, 'page')); }
  catch (err) { console.error('phillips-site failed', url.pathname, err && err.message); }
  if (!res) return null;
  if (res.status === 301 || res.status === 302) return res;
  if (res.body) res.body.cancel().catch(() => {});
  return null;
}

// sitemap.xml with the editor's changes (E4): a page taken down leaves it, a page made in the editor joins it once live.
// xml: this Worker's own sitemap. If the platform can't say, the sitemap is served as it is.
export async function sitemapPages(xml, env, site = 'https://www.phillips-uk.com') {
  if (!frontDoorOn(env) || typeof env.PHILLIPS_SITE.siteListing !== 'function') return xml;
  let l = null;
  try { l = await env.PHILLIPS_SITE.siteListing(); } catch (err) { console.error('phillips-site listing failed', err && err.message); }
  if (!l) return xml;
  let out = String(xml);
  for (const p of l.down || []) {
    const loc = site + (p === '/' ? '/' : p + '/');
    out = out.replace(new RegExp('[ \\t]*<url>\\s*<loc>' + loc.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '</loc>[\\s\\S]*?</url>\\n?', 'g'), '');
  }
  const add = (l.made || []).filter(p => !out.includes('<loc>' + site + p + '/</loc>')).map(p => `  <url><loc>${site}${p}/</loc></url>`).join('\n');
  return add ? out.replace('</urlset>', add + '\n</urlset>') : out;
}

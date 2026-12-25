// Lewis's admin page at /admin: Google sign-in, clients (summaries synced from Obsidian), the prospects funnel
// (pipeline.js: deals made here plus the prospect notes, with comments and files on each card),
// rate card invite links (Search Desk demo invites each get their own Search Desk share link, desk-demo.js) and a short summary of the site.
// Session: an HMAC-signed cookie (ADMIN_SESSION_KEY secret), 12 hours. Only emails on ALLOWED_AUDIT_EMAILS get in.
import { EMAIL_CAP } from './accounts.js';
import { billingAdmin, xeroRoutes } from './client-billing.js';
import { xeroSetup, PATH as XERO_SETUP_PATH } from './xero-setup.js';
import { deskClients } from './desk-clients.js';
import adminHtml from '../private/admin.html';
import { getInvite, putInvite, updateInvite, listInvites, inviteState, invitePages, newToken, PAGES } from './rate-card.js';
import { cleanOffer, dayOf } from './offer.js';
import { deals } from './pipeline.js';
import { getDeskDemo, deskDemoSummary, revokeDeskDemo } from './desk-demo.js';
import { briefAdmin } from './brief.js';
import { linkedinRoutes } from './linkedin.js';
import { getPricing, getVersion, listVersions, savePricing, validate, quote, hourlyRate, SAMPLES } from './pricing.js';
import { usageByWeek } from './tool-leads.js';
import { runShapeCheck, getShapeCheck } from './shape-check.js';
import { homeAnswer } from './home.js';
import { ga4Answer } from './ga4-live.js';
import { getSeo, runSeoSnapshot } from './seo-snapshot.js';
import { serviceAccount } from './google-auth.js';
import { isSiteEditorPath, siteEditor, isEditorAsset, editorAsset } from './site-editor.js';

const COOKIE = 'ph_admin';
const SESSION_SECONDS = 12 * 3600;
export const GOOGLE_CLIENT_IDS = ['339165209514-jn3kstpi7on9jtl160afc8el2j5a4h1m.apps.googleusercontent.com'];
// lewis@phillips-group.uk is the Google Workspace sign-in since 12 Nov 2026; lewis@phillips-uk.com is an alias now.
const DEFAULT_ALLOWED = 'lewis@phillips-group.uk,lewis@phillips-uk.com,lewisdp87@gmail.com';

const NO_INDEX = { 'X-Robots-Tag': 'noindex, nofollow, noarchive', 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' };

function json(body, status = 200, extra = {}) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...NO_INDEX, ...extra } });
}

// Also used by /tool-access (tool-access.js), the sign-in check on the paused free tools.
export function allowed(env) {
  return (env.ALLOWED_AUDIT_EMAILS || DEFAULT_ALLOWED).toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
}

async function hmac(env, text) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.ADMIN_SESSION_KEY), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(text)));
  return btoa(String.fromCharCode(...sig)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// The signed-in admin email, or null. Used by /rate-card too, so Lewis can preview it.
export async function adminEmail(request, env) {
  if (!env.ADMIN_SESSION_KEY) return null;
  const m = (request.headers.get('Cookie') || '').match(/(?:^|;\s*)ph_admin=([^;]+)/);
  if (!m) return null;
  const [email64, exp, sig] = decodeURIComponent(m[1]).split('.');
  if (!email64 || !exp || !sig || Number(exp) < Date.now() / 1000) return null;
  const expected = await hmac(env, `${email64}.${exp}`);
  if (expected.length !== sig.length) return null;
  let diff = 0;
  for (let i = 0; i < sig.length; i++) diff |= expected.charCodeAt(i) ^ sig.charCodeAt(i);
  if (diff !== 0) return null;
  const email = atob(email64.replace(/-/g, '+').replace(/_/g, '/'));
  return allowed(env).includes(email) ? email : null;
}

async function login(request, env) {
  if (!env.ADMIN_SESSION_KEY) return json({ error: 'Admin is not set up yet.' }, 503);
  let body = {};
  try { body = await request.json(); } catch { /* empty body */ }
  const credential = typeof body.credential === 'string' ? body.credential : '';
  if (!credential) return json({ error: 'Sign in with Google first.' }, 400);
  const res = await fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(credential));
  if (!res.ok) return json({ error: 'Google could not confirm that sign-in. Try again.' }, 401);
  const info = await res.json();
  const email = String(info.email || '').toLowerCase();
  if (!GOOGLE_CLIENT_IDS.includes(info.aud) || info.email_verified === 'false' || !allowed(env).includes(email)) {
    console.warn('admin login refused', email || 'no email');
    return json({ error: 'This Google account does not have access.' }, 403);
  }
  const exp = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
  const email64 = btoa(email).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const value = `${email64}.${exp}.${await hmac(env, `${email64}.${exp}`)}`;
  return json({ email }, 200, { 'Set-Cookie': `${COOKIE}=${encodeURIComponent(value)}; Path=/; Max-Age=${SESSION_SECONDS}; HttpOnly; Secure; SameSite=Strict` });
}

function publicInvite(inv, origin) {
  return {
    token: inv.token,
    name: inv.name,
    note: inv.note || '',
    createdAt: inv.createdAt,
    startsAt: inv.startsAt || null,
    expiresAt: inv.expiresAt || null,
    state: inviteState(inv),
    archived: !!inv.archived,
    archivedAt: inv.archivedAt || null,
    views: inv.views || 0,
    previews: inv.previews || 0,
    // Devices: the old visitor ids, plus (since ph_vid was dropped, 22 Nov 2026) one per device and place among visits without one
    browsers: new Set([...(inv.visitors || []), ...(Array.isArray(inv.visits) ? inv.visits : []).filter(v => !v.preview && !v.visitor).map(v => [v.device, v.browser, v.os, v.city, v.country].join('|'))]).size,
    lastViewedAt: inv.lastViewedAt || null,
    lastCountry: inv.lastCountry || '',
    pages: invitePages(inv),
    offer: inv.offer || null,
    offerFixed: !!(inv.offer && inv.views),
    pageViews: inv.pageViews || (inv.views ? { 'rate-card': inv.views } : {}),
    links: Object.fromEntries(invitePages(inv).map(k => [k, `${origin}${PAGES[k].path}?invite=${inv.token}`])),
    link: `${origin}${PAGES[invitePages(inv)[0]].path}?invite=${inv.token}`,
  };
}

// A UK calendar date (YYYY-MM-DD) as an ISO time: the start of that day, or its last second, in Europe/London.
function londonDay(date, endOfDay) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ''))) return null;
  const [y, m, d] = date.split('-').map(Number);
  const utc = Date.UTC(y, m - 1, d, endOfDay ? 23 : 0, endOfDay ? 59 : 0, endOfDay ? 59 : 0);
  const londonHour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', hourCycle: 'h23' }).format(new Date(utc)));
  const offset = (londonHour - new Date(utc).getUTCHours() + 24) % 24; // 0 in winter, 1 in summer
  return new Date(utc - offset * 3600000).toISOString();
}

// The live window from a request body: { from, until } as dates, or the older { days } after today.
function liveWindow(body, now) {
  const startsAt = body.from ? londonDay(body.from, false) : null;
  let expiresAt = body.until ? londonDay(body.until, true) : null;
  if (body.from && !startsAt) return { error: 'The start date is not a date.' };
  if (body.until && !expiresAt) return { error: 'The end date is not a date.' };
  if (!body.until && !('from' in body || 'until' in body)) {
    const days = Number(body.days);
    expiresAt = days > 0 && days <= 3650 ? new Date(now.getTime() + days * 86400000).toISOString() : null;
  }
  if (startsAt && expiresAt && expiresAt <= startsAt) return { error: 'The end date has to be after the start date.' };
  if (expiresAt && expiresAt < now.toISOString()) return { error: 'The end date has already passed.' };
  return { startsAt, expiresAt };
}

async function createInvite(request, env, origin) {
  let body = {};
  try { body = await request.json(); } catch { /* empty body */ }
  const name = String(body.name || '').trim().slice(0, 80);
  const note = String(body.note || '').trim().slice(0, 200);
  const pages = (Array.isArray(body.pages) ? body.pages : ['rate-card']).filter((k, i, a) => PAGES[k] && a.indexOf(k) === i);
  if (!name) return json({ error: 'Add who the link is for.' }, 400);
  if (!pages.length) return json({ error: 'Choose what the link opens.' }, 400);
  const now = new Date();
  const win = liveWindow(body, now);
  if (win.error) return json({ error: win.error }, 400);
  // a demo that shows an offer (rate-card.js, PAGES offer): its prices and dates are checked here, not only in the form
  let offer = null;
  if (body.offer && pages.some(k => PAGES[k].offer)) {
    const got = offerFrom(body.offer, win, now);
    if (got.errors) return json({ error: got.errors[0].text + '.', errors: got.errors }, 400);
    offer = got.offer;
  }
  const inv = {
    token: newToken(),
    name, note,
    createdAt: now.toISOString(),
    startsAt: win.startsAt,
    expiresAt: win.expiresAt,
    pages,
    ...(offer ? { offer } : {}),
    revoked: false, views: 0, pageViews: {}, visitors: [], recent: [],
  };
  await putInvite(env, inv);
  return json(publicInvite(inv, origin), 201);
}

async function setDates(request, env, token, origin) {
  let body = {};
  try { body = await request.json(); } catch { /* empty body */ }
  const win = liveWindow({ from: body.from || '', until: body.until || '' }, new Date());
  if (win.error) return json({ error: win.error }, 400);
  let late = null;
  const inv = await updateInvite(env, token, i => {
    late = closesTooSoon(i.offer, win);
    if (late) return false;
    i.startsAt = win.startsAt; i.expiresAt = win.expiresAt;
  });
  if (late) return json({ error: late }, 400);
  if (!inv) return json({ error: 'That link no longer exists.' }, 404);
  return json(publicInvite(inv, origin));
}

const offerFrom = (raw, win, now) => cleanOffer(raw, { closes: win.expiresAt ? dayOf(win.expiresAt) : '', from: win.startsAt ? dayOf(win.startsAt) : '', today: dayOf(now) });

// A demo stays open at least until its offer ends
function closesTooSoon(offer, win) {
  if (!offer) return null;
  if (!win.expiresAt) return 'Choose the day the demo closes.';
  return offer.lastDay && dayOf(win.expiresAt) < offer.lastDay ? 'The demo has to stay open until the offer ends.' : null;
}

// Edit link: the name, note and dates of a demo link, and its offer until the client first opens it. The check is made
// on the link as it is at the moment of saving, so an open in between still fixes the offer.
async function editInvite(request, env, token, origin) {
  let body = {};
  try { body = await request.json(); } catch { /* empty body */ }
  const name = String(body.name || '').trim().slice(0, 80);
  if (!name) return json({ error: 'Add who the link is for.' }, 400);
  const now = new Date(), win = liveWindow({ from: body.from || '', until: body.until || '' }, now);
  if (win.error) return json({ error: win.error }, 400);
  let no = null;
  const inv = await updateInvite(env, token, i => {
    no = null;
    if (!i.offer && !invitePages(i).some(k => PAGES[k].offer)) no = { error: 'This link has no offer to edit.' };
    else if (i.offer && i.views) { const late = closesTooSoon(i.offer, win); if (late) no = { error: late }; }
    else {
      const got = offerFrom(body.offer, win, now);
      if (got.errors) no = { error: got.errors[0].text + '.', errors: got.errors };
      else i.offer = got.offer;
    }
    if (no) return false;
    i.name = name; i.note = String(body.note || '').trim().slice(0, 200); i.startsAt = win.startsAt; i.expiresAt = win.expiresAt;
  });
  if (!inv) return json({ error: 'That link no longer exists.' }, 404);
  return no ? json(no, 400) : json(publicInvite(inv, origin));
}

// Archiving only tidies the admin list: the link keeps working until it is switched off or runs out.
async function setArchived(env, token, archived, origin) {
  const inv = await updateInvite(env, token, i => { i.archived = archived; i.archivedAt = archived ? new Date().toISOString() : null; });
  if (!inv) return json({ error: 'That link no longer exists.' }, 404);
  return json(publicInvite(inv, origin));
}

// One link with every visit kept, for its detail panel.
async function inviteDetail(env, token, origin) {
  const inv = await getInvite(env, token);
  if (!inv) return json({ error: 'That link no longer exists.' }, 404);
  return json({ ...publicInvite(inv, origin), visits: Array.isArray(inv.visits) ? inv.visits : [], recent: Array.isArray(inv.recent) ? inv.recent : [] });
}

async function setRevoked(env, token, revoked, origin) {
  const inv = await updateInvite(env, token, i => { i.revoked = revoked; });
  if (!inv) return json({ error: 'That link no longer exists.' }, 404);
  // Its Search Desk share link goes too, signing its guests out at once; switching it back on makes a new one on the next open
  if (revoked && invitePages(inv).includes('search-desk')) await revokeDeskDemo(env, inv);
  return json(publicInvite(inv, origin));
}

// Landing page audits are the site's main tool; each finished audit writes a small lead record.
async function siteSummary(env) {
  const keys = [];
  let cursor;
  do {
    const page = await env.BLOBS.list({ prefix: 'landing-audit-leads/', cursor });
    for (const o of page.objects) keys.push(o.key);
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  keys.sort().reverse();
  const day = k => (k.match(/lead-(\d{4}-\d{2}-\d{2})/) || [])[1] || '';
  const since = d => new Date(Date.now() - d * 86400000).toISOString().slice(0, 10);
  const recent = [];
  for (const k of keys.slice(0, 10)) {
    const obj = await env.BLOBS.get(k);
    if (!obj) continue;
    try {
      const r = JSON.parse(await obj.text());
      recent.push({ domain: r.domain || '', score: r.score ?? null, band: r.band || '', keyword: r.keyword || '', auditedAt: r.auditedAt || '', report: r.jobId ? `/r/${r.jobId}` : null });
    } catch { /* skip a bad record */ }
  }
  return {
    audits: { total: keys.length, last7: keys.filter(k => day(k) >= since(7)).length, last30: keys.filter(k => day(k) >= since(30)).length },
    recent,
    checks: await checkReports(env),
  };
}

// Every saved report from the two free checks, newest first, for /admin#site.
// Reports live 30 days (reports/), or longer when kept with a visitor's account (kept/).
// Since 11 Dec 2026 each report carries its summary in R2 custom metadata (name, preview, fixes);
// older ones are opened to read it, the newest READ_OLD only, so the list stays quick.
const CHECK_TOOLS = [
  { tool: 'ads', prefix: 'tools/google-ads-check/', url: id => `/google-ads-audit/r/${id}`, name: r => r.accountName },
  { tool: 'web', prefix: 'tools/website-check/', url: id => `/website-check/r/${id}`, name: r => r.domain },
];
const READ_OLD = 40;

async function listAll(env, prefix) {
  const out = [];
  let cursor;
  do {
    const page = await env.BLOBS.list({ prefix, cursor, include: ['customMetadata'] });
    out.push(...page.objects);
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return out;
}

export async function checkReports(env) {
  const byId = new Map();
  for (const t of CHECK_TOOLS) {
    for (const sub of ['reports/', 'kept/']) {
      for (const o of await listAll(env, t.prefix + sub)) {
        const id = o.key.split('/').pop().replace(/\.json$/, '');
        if (!/^[a-f0-9]{32}$/.test(id)) continue;
        const seen = byId.get(id);
        if (seen) { seen.kept = seen.kept || sub === 'kept/'; continue; }
        const m = o.customMetadata || {};
        byId.set(id, {
          tool: t.tool, id, key: o.key, at: new Date(o.uploaded).toISOString(), url: t.url(id), kept: sub === 'kept/',
          name: m.name || '', preview: m.preview === '1', fixes: m.fixes != null && m.fixes !== '' ? Number(m.fixes) : null,
          _t: t, _full: m.fixes != null && m.fixes !== '',
        });
      }
    }
  }
  const list = [...byId.values()].sort((a, b) => (a.at < b.at ? 1 : -1));
  // Older reports have no summary in their metadata: open the newest of them to read it
  const toRead = list.filter(r => !r._full).slice(0, READ_OLD);
  for (let i = 0; i < toRead.length; i += 8) {
    await Promise.all(toRead.slice(i, i + 8).map(async r => {
      try {
        const obj = await env.BLOBS.get(r.key);
        if (!obj) return;
        const rep = await obj.json();
        r.name = r._t.name(rep) || r.name;
        r.preview = !!rep.preview;
        r.fixes = Array.isArray(rep.weaknesses) ? rep.weaknesses.length : null;
        if (rep.checkedAt) r.at = rep.checkedAt;
      } catch { /* leave the row as listed */ }
    }));
  }
  const since = d => new Date(Date.now() - d * 86400000).toISOString();
  return {
    last7: list.filter(r => r.at >= since(7)).length,
    last30: list.filter(r => r.at >= since(30)).length,
    reports: list.map(({ tool, id, at, url, kept, name, preview, fixes }) => ({
      tool, id, at, url, kept, preview, fixes,
      name: name || (tool === 'ads' ? 'Google Ads account' : 'Website'),
    })),
  };
}

// Client and prospect summaries, uploaded from the Obsidian vault by cloudflare/scripts/sync-clients.mjs.
async function clientsSummary(env, origin) {
  const obj = await env.BLOBS.get('admin/clients-index.json');
  if (!obj) return { syncedAt: null, clients: [], prospects: [] };
  // Prospects are served merged with the saved funnel by /admin/api/deals.
  return obj.json();
}

// One document from the latest-files bundle the sync uploads (admin/docs.json).
async function getDoc(env, id) {
  const obj = await env.BLOBS.get('admin/docs.json');
  if (!obj) return null;
  const bundle = await obj.json();
  const d = bundle.docs && bundle.docs[id];
  return d ? { id, ...d, syncedAt: bundle.syncedAt } : null;
}

export function isAdminPath(path) {
  return path === '/admin' || path.startsWith('/admin/api/') || path.startsWith('/admin/xero/') || path.startsWith('/admin/linkedin/') || path === '/admin/site/frame' || path === '/admin/site/article-frame' || path === '/admin/site/form-frame' || isEditorAsset(path);
}

export async function admin(request, url, env) {
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const method = request.method;

  if (path === '/admin') {
    if (method !== 'GET' && method !== 'HEAD') return new Response('Method not allowed', { status: 405 });
    return new Response(adminHtml, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'X-Frame-Options': 'DENY', ...NO_INDEX } });
  }
  // the Editor's script and styles, from the Site Platform (site-editor.js): no data in them, so before the sign-in like the page
  if (isEditorAsset(path)) return editorAsset(request, url, env);

  // Writes need a JSON body and a custom header, which a form on another site cannot send.
  if (method === 'POST' && request.headers.get('X-Admin') !== '1') return json({ error: 'Bad request' }, 400);

  if (path === '/admin/api/login' && method === 'POST') return login(request, env);
  if (path === '/admin/api/logout' && method === 'POST') {
    return json({ ok: true }, 200, { 'Set-Cookie': `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict` });
  }

  // Xero's return comes from another site, so the Strict admin cookie is not sent: client-billing.js checks it itself
  if (path === '/admin/xero/callback' && method === 'GET') return xeroRoutes(request, url, env, null);
  // LinkedIn's return, the same way (linkedin.js): the Monday Brief's daily posts from Lewis's own profile
  if (path === '/admin/linkedin/callback' && method === 'GET') return linkedinRoutes(request, url, env, null);
  const email = await adminEmail(request, env);
  if (!email) return path.startsWith('/admin/xero/') || path.startsWith('/admin/linkedin/') || path === '/admin/site/frame' || path === '/admin/site/article-frame' || path === '/admin/site/form-frame' ? Response.redirect(url.origin + '/admin', 302) : json({ error: 'Signed out' }, 401);
  if (path.startsWith('/admin/linkedin/') && method === 'GET') return linkedinRoutes(request, url, env, email);

  // Xero's sign-in round trip for client billing (cloudflare/src/client-billing.js)
  if (path.startsWith('/admin/xero/') && method === 'GET') return xeroRoutes(request, url, env, email);
  // Settings: this month's emails against the cap (accounts.js), the rest of the page reads the other endpoints
  if (path === '/admin/api/settings' && method === 'GET') {
    const month = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' }).slice(0, 7);
    let sent = null;
    try { const r = env.ACCOUNTS_DB && await env.ACCOUNTS_DB.prepare('SELECT n FROM email_months WHERE month = ?').bind(month).first(); sent = r ? r.n : 0; } catch { /* table missing */ }
    return json({ email: { month, sent, cap: EMAIL_CAP } });
  }
  // The Overview's commercial view (Lewis, 28 Nov 2026): our own records for the time filter (home.js), Google Analytics
  // (ga4-live.js, asked at most once a minute) and the Search Console snapshot (seo-snapshot.js, taken daily, never here)
  if (path === '/admin/api/home' && method === 'GET') return json(await homeAnswer(env, url.searchParams.get('range')));
  if (path === '/admin/api/ga4' && method === 'GET') { const r = await ga4Answer(env, url.searchParams.get('range')); return json(r.body, r.status); }
  if (path === '/admin/api/seo' && method === 'GET') return json(await googleStatus(env));
  if (path === '/admin/api/seo/snapshot' && method === 'POST') { await runSeoSnapshot(env, { by: 'now' }); return json(await googleStatus(env)); }
  // The data shape check (shape-check.js): the latest result, or run it now from Settings ("Check now")
  if (path === '/admin/api/health/shape' && method === 'GET') return json({ result: await getShapeCheck(env) });
  if (path === '/admin/api/health/shape' && method === 'POST') return json({ result: await runShapeCheck(env, { by: 'now', budgetMs: 25000 }) });
  // Search Desk findings for the clients linked on their Billing card (desk-clients.js)
  if (path === '/admin/api/desk' && method === 'GET') {
    const o = await env.BLOBS.get('admin/client-billing.json');
    const billing = o ? await o.json().catch(() => ({})) : {};
    const ids = Object.values(billing).filter(b => b && !b.former && b.deskId).map(b => b.deskId);
    return json(await deskClients(env, ids));
  }
  // A won deal set up in Xero from its card: contact, first invoice, Billing card, client folder request (xero-setup.js)
  if (XERO_SETUP_PATH.test(path)) return xeroSetup(request, path, env, email);
  // Client billing, former clients and the Xero sync
  if (path.startsWith('/admin/api/billing') || path.startsWith('/admin/api/xero/')) return billingAdmin(request, path, env);

  if (path === '/admin/api/me') return json({ email });
  // The Website editor (Site place, Pages tab): the words on the Site Platform's phillips-site Worker (site-editor.js)
  if (isSiteEditorPath(path)) return siteEditor(request, url, env, email);
  if (path === '/admin/api/invites' && method === 'GET') {
    const [invites, desk] = await Promise.all([listInvites(env), getDeskDemo(env)]);
    return json({ invites: invites.map(inv => publicInvite(inv, url.origin)), deskDemo: deskDemoSummary(desk) });
  }
  if (path === '/admin/api/invites' && method === 'POST') return createInvite(request, env, url.origin);
  const act = path.match(/^\/admin\/api\/invites\/([A-Za-z0-9._-]{8,80})\/(revoke|restore)$/);
  if (act && method === 'POST') return setRevoked(env, act[1], act[2] === 'revoke', url.origin);
  const arch = path.match(/^\/admin\/api\/invites\/([A-Za-z0-9._-]{8,80})\/(archive|unarchive)$/);
  if (arch && method === 'POST') return setArchived(env, arch[1], arch[2] === 'archive', url.origin);
  const one = path.match(/^\/admin\/api\/invites\/([A-Za-z0-9._-]{8,80})$/);
  if (one && method === 'GET') return inviteDetail(env, one[1], url.origin);
  const dates = path.match(/^\/admin\/api\/invites\/([A-Za-z0-9._-]{8,80})\/dates$/);
  if (dates && method === 'POST') return setDates(request, env, dates[1], url.origin);
  const edit = path.match(/^\/admin\/api\/invites\/([A-Za-z0-9._-]{8,80})\/edit$/);
  if (edit && method === 'POST') return editInvite(request, env, edit[1], url.origin);
  if (path === '/admin/api/site') return json(await siteSummary(env));
  if (path === '/admin/api/clients') return json(await clientsSummary(env, url.origin));
  if (path === '/admin/api/deals' || path.startsWith('/admin/api/deals/')) {
    return deals(request, path, env, { 'Content-Type': 'application/json', ...NO_INDEX }, async token => {
      const inv = await getInvite(env, token);
      return inv ? publicInvite(inv, url.origin) : null;
    }, email);
  }
  // The Monday Brief: drafts, previews, test sends and Lewis's approval (cloudflare/src/brief.js)
  if (path === '/admin/api/brief' || path.startsWith('/admin/api/brief/')) return briefAdmin(request, path, env, email, { 'Content-Type': 'application/json', ...NO_INDEX });
  // The free tools' use, week by week (cloudflare/src/tool-leads.js)
  if (path === '/admin/api/tool-usage' && method === 'GET') return json({ weeks: await usageByWeek(env, 8) });
  // The pricing calculator behind the free tools' reports (cloudflare/src/pricing.js)
  if (path === '/admin/api/pricing' || path.startsWith('/admin/api/pricing/')) return pricingAdmin(request, path, env, email);
  const doc = path.match(/^\/admin\/api\/doc\/([a-f0-9]{16})$/);
  if (doc) {
    const d = await getDoc(env, doc[1]);
    return d ? json(d) : json({ error: 'That document is no longer in the latest sync. Open it in Obsidian instead.' }, 404);
  }

  return json({ error: 'Not found' }, 404);
}

// Settings, Google data: which service account reads Google, the GA4 property, and how the last Search Console snapshot went
async function googleStatus(env) {
  const { snapshot, run } = await getSeo(env);
  const sa = serviceAccount(env);
  return {
    account: sa ? sa.email : null, propertyId: String(env.GA4_PROPERTY_ID || '').trim() || null,
    run, snapshot: snapshot ? { takenAt: snapshot.takenAt, asOf: snapshot.asOf, property: snapshot.property, days: (snapshot.daily || []).length, sitemaps: snapshot.sitemaps } : null,
  };
}

// /admin#pricing: every rate and limit the free tools use. Each save is a new version; reports keep the version they used.
async function pricingAdmin(request, path, env, email) {
  const method = request.method;
  let body = {};
  if (method === 'POST') { try { body = await request.json(); } catch { /* empty */ } }
  if (path === '/admin/api/pricing' && method === 'GET') {
    const [current, versions, reports] = await Promise.all([getPricing(env), listVersions(env), recentAdsReports(env)]);
    return json({
      current, versions, hourlyRate: Math.round(hourlyRate(current.settings) * 100) / 100,
      samples: Object.fromEntries(Object.entries(SAMPLES).map(([k, v]) => [k, v.label])),
      reports,
    });
  }
  if (path === '/admin/api/pricing' && method === 'POST') {
    const v = validate(body.settings || {});
    if (v.error) return json({ error: v.error }, 400);
    const saved = await savePricing(env, v.settings, email, body.note);
    return json({ current: saved, versions: await listVersions(env) });
  }
  if (path === '/admin/api/pricing/preview' && method === 'POST') {
    const v = validate(body.settings || {});
    if (v.error) return json({ error: v.error }, 400);
    let weaknesses = null, label = '';
    const sample = String(body.sample || 'small');
    let workload = null;
    if (SAMPLES[sample]) { weaknesses = SAMPLES[sample].weaknesses; label = SAMPLES[sample].label; workload = SAMPLES[sample].workload || null; }
    const rep = sample.match(/^report:([a-f0-9]{32})$/);
    if (rep) {
      const obj = await env.BLOBS.get('tools/google-ads-check/reports/' + rep[1] + '.json');
      if (obj) { const r = await obj.json(); weaknesses = r.weaknesses || []; workload = r.workload || null; label = 'Report for ' + (r.accountName || r.customerId || 'an account'); }
    }
    if (!weaknesses) return json({ error: 'Choose a sample account or a report.' }, 400);
    return json({ label, quote: quote({ version: 'preview', settings: v.settings }, weaknesses, new Date(), workload), hourlyRate: Math.round(hourlyRate(v.settings) * 100) / 100 });
  }
  const one = path.match(/^\/admin\/api\/pricing\/versions\/(\d{1,6})$/);
  if (one && method === 'GET') {
    const v = await getVersion(env, one[1]);
    return v ? json(v) : json({ error: 'That version does not exist.' }, 404);
  }
  return json({ error: 'Not found' }, 404);
}

// The latest Google Ads Check reports, for the pricing preview ("see what this report would cost with these numbers").
async function recentAdsReports(env) {
  const page = await env.BLOBS.list({ prefix: 'tools/google-ads-check/reports/', include: ['customMetadata'] });
  return page.objects
    .sort((a, b) => new Date(b.uploaded) - new Date(a.uploaded))
    .slice(0, 20)
    .map(o => ({ id: o.key.split('/').pop().replace('.json', ''), name: (o.customMetadata && o.customMetadata.name) || 'Google Ads Check', at: o.uploaded }));
}

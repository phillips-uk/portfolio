// The daily Search Console snapshot for the admin's Overview (Google search panel), adapted from Before You Pay's
// netlify/functions/seo-snapshot.js (vault note 04_Projects/Before You Pay/160_Admin Home - Commercial View.md).
// Runs with the 05:15 UTC cron, and from "Take snapshot now" on the admin's Settings. Never on a page load: the Overview reads the
// stored snapshot. Free: the Search Console API has no charge. Read only: the webmasters.readonly scope.
//
// Access: the service account in GA4_SERVICE_ACCOUNT_JSON must be a Restricted user on the Search Console property, and
// the Google Search Console API must be on in that account's Google Cloud project. Lewis does both himself. The property is
// the Domain one (sc-domain:phillips-uk.com, the main property since 19 Nov 2026), else the www URL-prefix one; when access
// is missing the job says which step is missing, with Google's own reason.
//
// What is kept (R2 admin/seo/snapshot.json): clicks, times shown and average position a day for the last 90 days, the top
// 25 searches and top ten pages for the last 7 days with data (clicks, times shown and average position each), and the sitemaps with their status. A failed run keeps the last
// good snapshot and records the failure (admin/seo/last-run.json), so the page shows a dated figure and says the job failed.
import { googleToken, serviceAccount, SCOPES } from './google-auth.js';

export const SNAPSHOT_KEY = 'admin/seo/snapshot.json';
export const RUN_KEY = 'admin/seo/last-run.json';
const SITES = 'https://www.googleapis.com/webmasters/v3/sites';
export const PROPERTIES = ['sc-domain:phillips-uk.com', 'https://www.phillips-uk.com/'];

const ymd = d => d.toISOString().slice(0, 10);
const daysBefore = (date, n) => ymd(new Date(Date.parse(date + 'T12:00:00Z') - n * 86400000));
const round1 = x => Math.round(x * 10) / 10;

async function google(url, token, body) {
  const r = await fetch(url, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(20000) });
  if (r.ok) return r.json();
  const text = await r.text().catch(() => '');
  if (r.status === 403) throw new Error(refused(text));
  throw new Error(`Search Console ${r.status}${/^\s*</.test(text) ? '' : ': ' + text.replace(/\s+/g, ' ').slice(0, 160)}`);
}
// Google's own reason for a 403, with the step that fixes it
export function refused(text) {
  let why = ''; try { why = (JSON.parse(text).error || {}).message || ''; } catch { why = ''; }
  why = why.replace(/\s+/g, ' ').slice(0, 200);
  if (/has not been used|is disabled|SERVICE_DISABLED|accessNotConfigured/i.test(why + text)) {
    return `Search Console refused access: the Google Search Console API is off in the service account's Google Cloud project. Turn it on (APIs and services, Library, Google Search Console API, Enable), then press Take snapshot now.${why ? ' Google said: ' + why : ''}`;
  }
  return `Search Console refused access. Add the service account as a Restricted user on the ${PROPERTIES[0]} property.${why ? ' Google said: ' + why : ''}`;
}

async function property(env, token) {
  const list = ((await google(SITES, token)).siteEntry || []).filter(x => x.permissionLevel && x.permissionLevel !== 'siteUnverifiedUser').map(x => x.siteUrl);
  const hit = PROPERTIES.find(p => list.includes(p));
  if (hit) return hit;
  const sa = serviceAccount(env);
  throw new Error(`Search Console: ${sa ? sa.email : 'the service account'} cannot see ${PROPERTIES.join(' or ')}${list.length ? ` (it can see: ${list.join(', ')})` : ' (it can see no properties)'}. Add it as a Restricted user under Settings, Users and permissions, then press Take snapshot now.`);
}

export async function take(env, now = Date.now()) {
  const token = await googleToken(env, SCOPES.search, now);
  const site = await property(env, token);
  const api = `${SITES}/${encodeURIComponent(site)}`;
  const query = body => google(`${api}/searchAnalytics/query`, token, { dataState: 'final', ...body }).then(d => d.rows || []);
  // Search Console's data ends 2 to 3 days back; asking up to yesterday returns whatever exists
  const end = ymd(new Date(now - 86400000));
  const daily = (await query({ startDate: ymd(new Date(now - 91 * 86400000)), endDate: end, dimensions: ['date'], rowLimit: 200 }))
    .map(r => ({ date: r.keys[0], clicks: r.clicks || 0, impressions: r.impressions || 0, position: round1(r.position || 0) }))
    .sort((a, b) => a.date.localeCompare(b.date));
  const asOf = daily.length ? daily[daily.length - 1].date : null;
  const last7 = { startDate: asOf ? daysBefore(asOf, 6) : ymd(new Date(now - 7 * 86400000)), endDate: asOf || end };
  const [pages, queries, maps] = await Promise.all([
    query({ ...last7, dimensions: ['page'], rowLimit: 10 }),
    query({ ...last7, dimensions: ['query'], rowLimit: 25 }),
    google(`${api}/sitemaps`, token).catch(() => null),
  ]);
  const top = rows => rows.map(r => ({ key: r.keys[0], clicks: r.clicks || 0, impressions: r.impressions || 0, position: round1(r.position || 0) }));
  return {
    takenAt: new Date(now).toISOString(), property: site, asOf, daily,
    top: { from: last7.startDate, to: last7.endDate, pages: top(pages), queries: top(queries) },
    sitemaps: maps ? (maps.sitemap || []).map(s => ({ path: s.path, lastDownloaded: s.lastDownloaded || null, errors: Number(s.errors || 0), warnings: Number(s.warnings || 0) })) : null,
  };
}

// The job: take a snapshot and keep it; on a failure keep the last good one and say why. Never throws.
export async function runSeoSnapshot(env, { by = 'daily' } = {}) {
  const at = new Date().toISOString();
  if (!serviceAccount(env)) {
    const run = { at, by, ok: false, error: 'Not connected yet: the GA4_SERVICE_ACCOUNT_JSON secret is not set' };
    await env.BLOBS.put(RUN_KEY, JSON.stringify(run)).catch(() => {});
    return run;
  }
  try {
    const snap = await take(env);
    await env.BLOBS.put(SNAPSHOT_KEY, JSON.stringify(snap), { httpMetadata: { contentType: 'application/json' } });
    const run = { at, by, ok: true, asOf: snap.asOf, property: snap.property };
    await env.BLOBS.put(RUN_KEY, JSON.stringify(run));
    return run;
  } catch (err) {
    console.error('seo snapshot failed:', err.message);
    const run = { at, by, ok: false, error: String(err.message).slice(0, 400) };
    await env.BLOBS.put(RUN_KEY, JSON.stringify(run)).catch(() => {});
    return run;
  }
}

export async function getSeo(env) {
  const read = k => env.BLOBS.get(k).then(o => (o ? o.json() : null)).catch(() => null);
  const [snapshot, run] = await Promise.all([read(SNAPSHOT_KEY), read(RUN_KEY)]);
  return { snapshot, run };
}

// clicks, times shown and the average position (weighted by times shown) over a run of days
export function totals(days) {
  const sum = k => days.reduce((a, d) => a + (d[k] || 0), 0);
  const impressions = sum('impressions'), w = days.reduce((a, d) => a + (d.position || 0) * (d.impressions || 0), 0);
  return { clicks: sum('clicks'), impressions, position: impressions ? round1(w / impressions) : null };
}

// The Overview's Google search part for a time filter: the snapshot's last n days with data against the n before (one day
// for Today and Yesterday, as Search Console runs 2 to 3 days behind), and the top 25 searches and top five pages (always its
// last 7 days). null when there is no snapshot yet.
export function googlePart(snapshot, range) {
  const all = snapshot && Array.isArray(snapshot.daily) ? snapshot.daily : [];
  if (!all.length) return null;
  const n = range === '30d' ? 30 : range === '7d' ? 7 : 1;
  const last = all.slice(-n), before = all.slice(-2 * n, -n), full = before.length === n;
  const t = totals(last), b = full ? totals(before) : null;
  const top = snapshot.top || {};
  return {
    days: n, asOf: all[all.length - 1].date, from: last[0].date,
    clicks: t.clicks, prev: b ? b.clicks : null, impressions: t.impressions, prevImpressions: b ? b.impressions : null,
    position: t.position, prevPosition: b ? b.position : null,
    top: { from: top.from || null, to: top.to || null, queries: (top.queries || []).slice(0, 25), pages: (top.pages || []).slice(0, 5) },
    takenAt: snapshot.takenAt, property: snapshot.property,
  };
}

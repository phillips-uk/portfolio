// GET /admin/api/home?range=today|yesterday|7d|30d: the admin Overview's own records for one time filter and the period
// before (Lewis, 28 Nov 2026: the commercial view; vault note 04_Projects/Before You Pay/160_Admin Home - Commercial
// View.md). Google Analytics comes from /admin/api/ga4 (ga4-live.js), kept apart so a slow Google never holds these up.
//   enquiries  questions sent through the contact form, from R2 admin/enquiries/ (the time is in each key, so nothing is
//              read but the list). Today is against yesterday up to the same time.
//   checks     free checks visitors finished (Website Check and Google Ads Check), from R2 admin/tool-usage/<day>.json.
//              Counted by day, so today has no "same time yesterday": it gives yesterday's whole day instead.
//   revenue    Phillips. invoices paid in full in the period, by the day Xero says they were paid (admin/xero-invoices.json,
//              read from Xero at 05:15 each morning). By day too, so today gives yesterday's figure instead.
//   daily      enquiries and revenue a day, for the chart (the same days as the visitors chart)
//   google     the Search Console snapshot's part for this filter (seo-snapshot.js), and how its last run went
// Each part fails on its own (null), so a failure hides only its own figure.
import { getSeo, googlePart } from './seo-snapshot.js';
import { daysAgo, RANGES } from './ga4-live.js';

const ENQ = 'admin/enquiries/';
const USAGE = 'admin/tool-usage/';
const INVOICES = 'admin/xero-invoices.json';

// The start of a London calendar day, in ms
export function londonStart(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  const utc = Date.UTC(y, m - 1, d, 12);
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', hourCycle: 'h23' }).format(new Date(utc)));
  return Date.UTC(y, m - 1, d) - (hour - 12) * 3600000;
}

// The period and the one before: as times (for records with a time) and as London days (for records kept by day)
export function windows(range, now) {
  const r = RANGES.includes(range) ? range : 'today';
  const n = r === '30d' ? 30 : r === '7d' ? 7 : 1, back = r === 'yesterday' ? 1 : 0;
  const days = (from, to) => Array.from({ length: from - to + 1 }, (_, i) => daysAgo(from - i, now));
  const curDays = days(n - 1 + back, back), prevDays = days(2 * n - 1 + back, n + back);
  const today = daysAgo(0, now);
  const cur = r === 'today' ? { from: londonStart(today), to: now } : { from: londonStart(curDays[0]), to: r === 'yesterday' ? londonStart(today) : now };
  const prev = r === 'today' ? { from: londonStart(daysAgo(1, now)), to: now - 86400000 } : { from: londonStart(prevDays[0]), to: cur.from };
  const chartN = r === '30d' ? 30 : 7;
  const chart = days(2 * chartN - 1 + back, back);
  return { range: r, n, curDays, prevDays, cur, prev, today, chart: { days: chart.slice(chartN), before: chart.slice(0, chartN) } };
}

// "2026-11-28T10-12-33-123Z-ab12cd34.json" -> ms
export function enquiryTime(key) {
  const m = String(key).slice(ENQ.length).match(/^(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z/);
  return m ? Date.parse(`${m[1]}T${m[2]}:${m[3]}:${m[4]}.${m[5]}Z`) : null;
}
const LONDON = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' });
const dayOf = ms => LONDON.format(new Date(ms));

async function enquiries(env, w) {
  const first = Math.min(w.prev.from, londonStart(w.chart.before[0]));
  const times = [];
  let cursor;
  do {
    const page = await env.BLOBS.list({ prefix: ENQ, startAfter: ENQ + new Date(first - 86400000).toISOString().slice(0, 10), cursor });
    for (const o of page.objects) { const t = enquiryTime(o.key); if (t != null && t >= first) times.push(t); }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  const inside = (a, b) => times.filter(t => t >= a && t < b).length;
  const per = {};
  for (const t of times) { const d = dayOf(t); per[d] = (per[d] || 0) + 1; }
  return {
    now: inside(w.cur.from, w.cur.to + 1), prev: inside(w.prev.from, w.prev.to + (w.range === 'today' ? 1 : 0)),
    daily: w.chart.days.map(d => per[d] || 0), dailyBefore: w.chart.before.map(d => per[d] || 0),
  };
}

async function checks(env, w) {
  const want = [...new Set([...w.curDays, ...w.prevDays])];
  const got = {};
  await Promise.all(want.map(async d => {
    const o = await env.BLOBS.get(USAGE + d + '.json');
    if (!o) return;
    let rec; try { rec = await o.json(); } catch { return; }
    const t = rec.tools || {};
    got[d] = { web: (t['website-check'] || {}).completed || 0, ads: (t['google-ads-check'] || {}).completed || 0 };
  }));
  const sum = days => days.reduce((a, d) => ({ web: a.web + ((got[d] || {}).web || 0), ads: a.ads + ((got[d] || {}).ads || 0) }), { web: 0, ads: 0 });
  const now = sum(w.curDays), prev = sum(w.prevDays);
  return { now: now.web + now.ads, web: now.web, ads: now.ads, prev: w.range === 'today' ? null : prev.web + prev.ads, byDay: true };
}

async function revenue(env, w) {
  const o = await env.BLOBS.get(INVOICES);
  if (!o) return null;
  const inv = await o.json();
  const per = {};
  for (const i of inv.invoices || []) {
    if (i.status !== 'PAID' || !i.paidOn || !(i.paid > 0)) continue;
    per[i.paidOn] = Math.round(((per[i.paidOn] || 0) + i.paid) * 100) / 100;
  }
  const sum = days => Math.round(days.reduce((a, d) => a + (per[d] || 0), 0) * 100) / 100;
  return {
    now: sum(w.curDays), prev: w.range === 'today' ? null : sum(w.prevDays), syncedAt: inv.syncedAt || null, byDay: true,
    daily: w.chart.days.map(d => per[d] || 0), dailyBefore: w.chart.before.map(d => per[d] || 0),
  };
}

export async function homeAnswer(env, rawRange, now = Date.now()) {
  const w = windows(rawRange, now);
  const soft = (name, p) => p.catch(err => { console.error('admin home (' + name + '):', err && err.message); return null; });
  const [enq, chk, rev, seo] = await Promise.all([soft('enquiries', enquiries(env, w)), soft('checks', checks(env, w)), soft('revenue', revenue(env, w)), soft('seo', getSeo(env))]);
  // yesterday's whole day, for the figures kept by day when the filter is Today
  let yesterday = null;
  if (w.range === 'today') {
    const wy = windows('yesterday', now);
    const [cy, ry] = await Promise.all([soft('checks', checks(env, wy)), soft('revenue', revenue(env, wy))]);
    yesterday = { checks: cy ? cy.now : null, revenue: ry ? ry.now : null };
  }
  return {
    range: w.range, days: w.chart.days, from: new Date(w.cur.from).toISOString(), asOf: new Date(now).toISOString(),
    enquiries: enq ? { now: enq.now, prev: enq.prev } : null,
    checks: chk, revenue: rev ? { now: rev.now, prev: rev.prev, syncedAt: rev.syncedAt } : null, yesterday,
    daily: { days: w.chart.days, enquiries: enq ? enq.daily : null, prevEnquiries: enq ? enq.dailyBefore : null, revenue: rev ? rev.daily : null, prevRevenue: rev ? rev.dailyBefore : null },
    google: seo ? googlePart(seo.snapshot, w.range) : null,
    seoRun: seo ? seo.run : null,
  };
}

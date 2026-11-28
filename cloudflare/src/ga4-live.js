// GET /admin/api/ga4?range=today|yesterday|7d|30d: everything the admin's Overview takes from Google Analytics, in one answer
// (Lewis, 28 Nov 2026: "it shows us exactly what needs our attention today or in the near future but tells us also what's
// working"; the pattern is vault note 04_Projects/Before You Pay/160_Admin Home - Commercial View.md, adapted from Before
// You Pay's netlify/functions/admin-ga4-live.js).
//   visitorsNow  people on the site in the last 30 minutes (GA4 realtime)
//   visitors     people (activeUsers) in the period; prevVisitors the period before. Today is against yesterday up to the
//                same hour (GA4 counts hours in the property's time zone, Europe/London). GA4 runs a few hours behind, so that
//                hour is the latest one GA4 shows a visit today, not the clock's; countedTo says when that cut the day short
//                (12 = today's figures run to 12:00). Before You Pay found the gap live on 28 Nov 2026.
//   daily        visitors a day for the chart: 7 days (30 for the 30 day filter) and the same number before
//   channels     visits (sessions, which add up) by GA4 channel, with AI assistants taken out as their own line, each with
//                its leads
//   pages        the top eight landing pages (the path only, never a query string) with their visits and leads
//   leads        enquiries and free checks GA4 saw, in all
// Leads are counted with eventCount on named events only, so a key event left on by mistake never inflates them:
//   generate_lead            the contact form ("Ask me a question"), the same name on all five group sites
//   website_check_complete   a visitor finished a free Website Check (each makes a Lead card on the board)
//   ads_check_complete       a visitor finished a free Google Ads Check (the same)
// The site has no sale event: Stripe checkout is built but switched off, and revenue comes from Xero.
//
// UK visitors only (UK_ONLY): Phillips. sells to UK businesses (Ely and Cambridgeshire first, consultancy across the UK), so
// a visit from abroad is almost always a crawler or someone reading the CV, and on a site this size a few hundred crawler
// visits would swamp the real figures (Before You Pay saw 1,772 crawler sessions in one day and filters the same way).
// The enquiries and free checks the Overview shows as figures are our own records, so this filter never hides a lead.
//
// Asked rarely: the answer is kept in R2 for 60 seconds, so however many admin tabs are open Google is asked at most about
// once a minute per time filter. Free: the GA4 Data API has no charge. Read only: the analytics.readonly scope.
// Each part fails on its own (null); a failure of the visitor counts is an error, and the page then says "not available".
import { googleToken, serviceAccount, SCOPES } from './google-auth.js';

export const UK_ONLY = true;
export const LEADS = { generate_lead: 'enquiries', website_check_complete: 'checks', ads_check_complete: 'checks' };
export const RANGES = ['today', 'yesterday', '7d', '30d'];
const KEEP_MS = 60 * 1000;
const CACHE = 'admin/cache/ga4-';
const UK = { filter: { fieldName: 'country', stringFilter: { matchType: 'EXACT', value: 'United Kingdom' } } };

export function ukOnly(body) {
  if (!UK_ONLY) return body;
  const b = { ...(body || {}) }, f = b.dimensionFilter;
  if (!f) b.dimensionFilter = UK;
  else if (f.andGroup) b.dimensionFilter = { andGroup: { expressions: [...f.andGroup.expressions, UK] } };
  else b.dimensionFilter = { andGroup: { expressions: [f, UK] } };
  return b;
}

export function london(date) {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(date);
  const v = t => p.find(x => x.type === t).value;
  return { ymd: `${v('year')}-${v('month')}-${v('day')}`, hour: parseInt(v('hour'), 10) };
}
export const daysAgo = (n, now) => london(new Date(now - n * 86400000)).ymd;

// The period and the one before, as London dates. today: today so far (the hour cut is added per report); yesterday: that
// day against the day before; 7d and 30d: the last n days, today included, against the n before.
export function periods(range, now) {
  const y = range === 'yesterday', n = range === '30d' ? 30 : range === '7d' ? 7 : 1, back = y ? 1 : 0;
  return {
    n, back, today: london(new Date(now)).ymd, hour: london(new Date(now)).hour,
    cur: { startDate: daysAgo(n - 1 + back, now), endDate: daysAgo(back, now) },
    prev: { startDate: daysAgo(2 * n - 1 + back, now), endDate: daysAgo(n + back, now) },
    chartN: range === '30d' ? 30 : 7,
  };
}

async function ga(propertyId, token, method, body, { allCountries = false } = {}) {
  const res = await fetch(`https://analyticsdata.googleapis.com/v1beta/properties/${propertyId}:${method}`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(allCountries ? body : ukOnly(body)), signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    let why = ''; try { why = ((await res.json()).error || {}).message || ''; } catch { /* not JSON */ }
    throw new Error(`GA4 ${method} failed (${res.status})${why ? ': ' + why.replace(/\s+/g, ' ').slice(0, 160) : ''}`);
  }
  return res.json();
}
const num = report => parseInt(((((report || {}).rows || [])[0] || {}).metricValues || [{}])[0].value || '0', 10) || 0;
const dims = row => (row.dimensionValues || []).map(x => x.value);
const count = row => parseInt(((row.metricValues || [])[0] || {}).value || '0', 10) || 0;

// The latest hour of today GA4 shows a visit in, or null when it has none yet or the question fails (then the clock's hour).
// Every country counts here: it asks how far Google has got, not who visited, and on a site this size the UK alone can go
// quiet for hours. A quiet spell still cuts the comparison earlier than the clock, which the page says ("to 12:00").
export async function lastHourCounted(propertyId, token, today) {
  try {
    const rep = await ga(propertyId, token, 'runReport', { dateRanges: [{ startDate: today, endDate: today }], dimensions: [{ name: 'hour' }], metrics: [{ name: 'sessions' }], limit: 24 }, { allCountries: true });
    const hs = (rep.rows || []).map(r => parseInt(dims(r)[0], 10)).filter(Number.isFinite);
    return hs.length ? Math.max(...hs) : null;
  } catch (err) { console.error('admin ga4 (hour counted):', err.message); return null; }
}

// Which AI assistant a GA4 session source is (ChatGPT and Perplexity add utm_source to their links; the others arrive as a
// referrer). The same list as Before You Pay's SEO page.
const AI = [
  ['ChatGPT', /chatgpt|openai/i], ['Perplexity', /perplexity/i], ['Gemini', /gemini\.google|bard\.google/i],
  ['Copilot', /copilot/i], ['Claude', /claude\.ai|anthropic/i],
  ['Other AI', /(^|\.)you\.com|phind|deepseek|meta\.ai|mistral|grok|x\.ai/i],
];
export function aiAssistant(source) { const hit = AI.find(([, re]) => re.test(String(source || ''))); return hit ? hit[0] : null; }
export const channelOf = (group, source) => (aiAssistant(source) ? 'AI assistants' : (group || 'Unassigned'));

// GA4 rows -> the three parts. With two named date ranges GA4 adds the range name ('now' or 'prev') as the last dimension.
export function sourcesAnswer(chan, pageVisits, leadRows) {
  const blank = () => ({ enquiries: 0, checks: 0 });
  const add = (o, kind, n) => { o[kind] += n; return o; };
  const leads = { total: blank(), byChannel: {}, byPage: {} };
  if (leadRows) for (const row of leadRows.rows || []) {
    const [page, group, source, event] = dims(row), kind = LEADS[event], n = count(row), ch = channelOf(group, source);
    if (!kind) continue;
    add(leads.total, kind, n); add(leads.byChannel[ch] || (leads.byChannel[ch] = blank()), kind, n);
    if (page && page !== '(not set)') add(leads.byPage[page] || (leads.byPage[page] = blank()), kind, n);
  }
  const leadsOf = (map, k) => (leadRows ? map[k] || blank() : null);
  let channels = null;
  if (chan) {
    const by = {};
    for (const row of chan.rows || []) {
      const d = dims(row), name = channelOf(d[0], d[1]), when = d[d.length - 1] === 'prev' ? 'prev' : 'now';
      (by[name] || (by[name] = { name, now: 0, prev: 0, leads: leadsOf(leads.byChannel, name) }))[when] += count(row);
    }
    channels = Object.values(by).filter(c => c.now || c.prev).sort((a, b) => b.now - a.now || b.prev - a.prev || a.name.localeCompare(b.name));
  }
  let pages = null;
  if (pageVisits) {
    const by = {};
    for (const row of pageVisits.rows || []) {
      const d = dims(row), path = d[0], when = d[d.length - 1] === 'prev' ? 'prev' : 'now';
      if (!path || path === '(not set)') continue;
      (by[path] || (by[path] = { path, now: 0, prev: 0, leads: leadsOf(leads.byPage, path) }))[when] += count(row);
    }
    const n = p => (p.leads ? p.leads.enquiries + p.leads.checks : 0);
    pages = Object.values(by).filter(p => p.now).sort((a, b) => b.now - a.now || n(b) - n(a) || a.path.localeCompare(b.path)).slice(0, 8);
  }
  return { channels, pages, leads: leadRows ? leads.total : null };
}

export async function fromGa(env, range, now = Date.now()) {
  const propertyId = String(env.GA4_PROPERTY_ID || '').trim();
  if (!/^\d+$/.test(propertyId)) throw new Error('not connected: GA4_PROPERTY_ID is not set');
  const token = await googleToken(env, SCOPES.ga4, now);
  const P = periods(range, now), t = range === 'today';
  // GA4's hour values are "0" to "23", not zero-padded ("09" matches nothing, so today would count only from 10:00)
  const counted = t ? await lastHourCounted(propertyId, token, P.today) : null;
  const upTo = counted == null ? P.hour : Math.min(counted, P.hour);
  const hours = Array.from({ length: upTo + 1 }, (_, i) => String(i));
  const upToNow = { dimensionFilter: { filter: { fieldName: 'hour', inListFilter: { values: hours } } } };
  const yday = daysAgo(1, now);
  const ranges = t ? [{ startDate: P.today, endDate: P.today, name: 'now' }, { startDate: yday, endDate: yday, name: 'prev' }]
    : [{ ...P.cur, name: 'now' }, { ...P.prev, name: 'prev' }];
  const soft = p => p.catch(err => { console.error('admin ga4 (part):', err.message); return null; });
  const [rt, cur, prev, days, chan, pageVisits, leadRows] = await Promise.all([
    soft(ga(propertyId, token, 'runRealtimeReport', { metrics: [{ name: 'activeUsers' }] })),
    ga(propertyId, token, 'runReport', { dateRanges: [P.cur], metrics: [{ name: 'activeUsers' }] }),
    ga(propertyId, token, 'runReport', t ? { dateRanges: [{ startDate: yday, endDate: yday }], metrics: [{ name: 'activeUsers' }], ...upToNow }
      : { dateRanges: [P.prev], metrics: [{ name: 'activeUsers' }] }),
    ga(propertyId, token, 'runReport', { dateRanges: [{ startDate: daysAgo(2 * P.chartN - 1 + P.back, now), endDate: daysAgo(P.back, now) }], dimensions: [{ name: 'date' }], metrics: [{ name: 'activeUsers' }], limit: 100 }),
    soft(ga(propertyId, token, 'runReport', { dateRanges: ranges, dimensions: [{ name: 'sessionDefaultChannelGroup' }, { name: 'sessionSource' }], metrics: [{ name: 'sessions' }], limit: 1000, ...(t ? upToNow : {}) })),
    soft(ga(propertyId, token, 'runReport', { dateRanges: ranges, dimensions: [{ name: 'landingPage' }], metrics: [{ name: 'sessions' }], orderBys: [{ metric: { metricName: 'sessions' }, desc: true }], limit: 60, ...(t ? upToNow : {}) })),
    soft(ga(propertyId, token, 'runReport', { dateRanges: [{ startDate: ranges[0].startDate, endDate: ranges[0].endDate }], dimensions: [{ name: 'landingPage' }, { name: 'sessionDefaultChannelGroup' }, { name: 'sessionSource' }, { name: 'eventName' }],
      metrics: [{ name: 'eventCount' }], dimensionFilter: { filter: { fieldName: 'eventName', inListFilter: { values: Object.keys(LEADS) } } }, limit: 1000 })),
  ]);
  const byDay = {};
  for (const row of days.rows || []) byDay[dims(row)[0]] = count(row);
  const list = Array.from({ length: 2 * P.chartN }, (_, i) => daysAgo(2 * P.chartN - 1 + P.back - i, now));
  const v = d => byDay[d.replace(/-/g, '')] || 0;
  return {
    range, ukOnly: UK_ONLY, visitorsNow: rt ? num(rt) : null, visitors: num(cur), prevVisitors: num(prev),
    daily: { days: list.slice(P.chartN), visitors: list.slice(P.chartN).map(v), prevVisitors: list.slice(0, P.chartN).map(v) },
    ...sourcesAnswer(chan, pageVisits, leadRows),
    ...(t && upTo < P.hour ? { countedTo: upTo + 1 } : {}),
    at: new Date(now).toISOString(),
  };
}

// The route. Not connected yet (no key or no property): 200 with ready false, so the page says so. Any other failure: 503.
export async function ga4Answer(env, rawRange) {
  const range = RANGES.includes(rawRange) ? rawRange : 'today';
  if (!serviceAccount(env) || !/^\d+$/.test(String(env.GA4_PROPERTY_ID || '').trim())) {
    return { status: 200, body: { range, ready: false, error: 'Google Analytics is not connected yet', account: serviceAccount(env) } };
  }
  const key = CACHE + range + '.json';
  try {
    const hit = env.BLOBS ? await env.BLOBS.get(key).then(o => (o ? o.json() : null)).catch(() => null) : null;
    if (hit && Date.now() - Date.parse(hit.at) < KEEP_MS) return { status: 200, body: { ...hit, ready: true } };
    const fresh = await fromGa(env, range);
    if (env.BLOBS) await env.BLOBS.put(key, JSON.stringify(fresh), { httpMetadata: { contentType: 'application/json' } }).catch(() => {});
    return { status: 200, body: { ...fresh, ready: true } };
  } catch (err) {
    console.error('admin ga4 failed:', err.message);
    return { status: 503, body: { range, ready: true, error: 'Google Analytics is not available right now', why: String(err.message).slice(0, 200) } };
  }
}

// node cloudflare/test/commercial-view.test.mjs
// The admin Overview's commercial view (Lewis, 28 Nov 2026) against a made-up Google and R2: the GA4 answer (people, today
// against yesterday to the same hour, where visits came from with AI assistants as their own line, landing pages, leads
// counted on named events only, UK only, a failed part hiding only itself, asked at most once a minute, not connected said
// as such), the Search Console snapshot (the property, the reason access is refused, the last good snapshot kept, the
// Overview's part) and our own records (enquiries by time, free checks and Xero payments by day). Nothing is sent anywhere.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { webcrypto } from 'node:crypto';
import { fromGa, ga4Answer, sourcesAnswer, channelOf, periods, LEADS, UK_ONLY } from '../src/ga4-live.js';
import { googlePart, totals, runSeoSnapshot, getSeo, SNAPSHOT_KEY, RUN_KEY, refused } from '../src/seo-snapshot.js';
import { homeAnswer, windows, enquiryTime, londonStart } from '../src/home.js';
import { forgetTokens, serviceAccount } from '../src/google-auth.js';

// R2: a Map of key -> text, with list (prefix, startAfter)
function r2(init = {}) {
  const m = new Map(Object.entries(init).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
  return {
    m,
    async get(k) { if (!m.has(k)) return null; const v = m.get(k); return { json: async () => JSON.parse(v), text: async () => v }; },
    async put(k, v) { m.set(k, String(v)); return {}; },
    async list({ prefix = '', startAfter = '' } = {}) { return { objects: [...m.keys()].filter(k => k.startsWith(prefix) && k > startAfter).sort().map(key => ({ key })), truncated: false }; },
  };
}

const kp = await webcrypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const der = Buffer.from(await webcrypto.subtle.exportKey('pkcs8', kp.privateKey)).toString('base64');
const KEY = JSON.stringify({ client_email: 'example-dashboard@example-project.iam.gserviceaccount.com', private_key: `-----BEGIN PRIVATE KEY-----\n${der.match(/.{1,64}/g).join('\n')}\n-----END PRIVATE KEY-----\n` });

// Google, made up. 28 Nov 2026, 14:xx in London (GMT).
const NOW = Date.parse('2026-11-28T14:20:00Z');
const queryLimits = [];
let gaFail = { src: false, core: false, hour: false }, scMode = 'ok', lastHour = '14';
const asked = [], tokenAsks = [];
const rowsOf = list => ({ rows: list.map(r => ({ dimensionValues: r.slice(0, -1).map(value => ({ value })), metricValues: [{ value: String(r[r.length - 1]) }] })) });
const own = f => (f && f.andGroup ? f.andGroup.expressions.filter(x => x.filter.fieldName !== 'country')[0] || null : f && f.filter.fieldName === 'country' ? null : f);
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url), json = (s, b) => new Response(JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json' } });
  if (u === 'https://oauth2.googleapis.com/token') {
    const jwt = new URLSearchParams(opts.body).get('assertion').split('.');
    tokenAsks.push(JSON.parse(Buffer.from(jwt[1], 'base64url').toString()));
    return json(200, { access_token: 'example-token', expires_in: 3600 });
  }
  assert.equal(opts.headers.Authorization, 'Bearer example-token');
  if (u.startsWith('https://analyticsdata.googleapis.com/')) {
    const b = JSON.parse(opts.body); asked.push({ u, b });
    const d0 = b.dimensions && b.dimensions[0].name;
    if (u.endsWith(':runRealtimeReport')) return json(200, rowsOf([[3]]));
    if (gaFail.core) return json(403, { error: { message: 'User does not have sufficient permissions for this property.' } });
    if (d0 === 'sessionDefaultChannelGroup' || d0 === 'landingPage') {
      if (gaFail.src) return json(400, {});
      if (d0 === 'sessionDefaultChannelGroup') return json(200, rowsOf([['Organic Search', 'google', 'now', 40], ['Organic Search', 'google', 'prev', 30], ['Direct', '(direct)', 'now', 10], ['Referral', 'chatgpt.com', 'now', 4], ['Referral', 'example.org', 'prev', 2]]));
      if (b.metrics[0].name === 'sessions') return json(200, rowsOf([['/', 'now', 30], ['/', 'prev', 20], ['/web-design/', 'now', 12], ['(not set)', 'now', 5], ['/old/', 'prev', 3]]));
      return json(200, rowsOf([['/web-design/', 'Organic Search', 'google', 'generate_lead', 2], ['/', 'Referral', 'chatgpt.com', 'website_check_complete', 1], ['/', 'Direct', '(direct)', 'ads_check_complete', 1]]));
    }
    if (d0 === 'date') return json(200, rowsOf([['20261128', 40], ['20261127', 61], ['20261121', 33]]));
    // how far GA4 has counted today: hours as GA4 gives them, "0" to "23", never zero-padded
    if (d0 === 'hour') return gaFail.hour ? json(500, {}) : json(200, rowsOf([['3', 1], ['9', 4], [lastHour, 2]]));
    return json(200, rowsOf([[own(b.dimensionFilter) ? 30 : 55]]));
  }
  if (u.startsWith('https://www.googleapis.com/webmasters/v3/sites')) {
    asked.push({ u, b: opts.body ? JSON.parse(opts.body) : null });
    if (scMode === 'off') return json(403, { error: { message: 'Google Search Console API has not been used in project 123 before or it is disabled.' } });
    if (u.endsWith('/sites')) return json(200, { siteEntry: scMode === 'none' ? [] : [{ siteUrl: 'https://www.phillips-uk.com/', permissionLevel: 'siteRestrictedUser' }, { siteUrl: 'sc-domain:phillips-uk.com', permissionLevel: 'siteRestrictedUser' }] });
    assert.ok(u.includes(encodeURIComponent('sc-domain:phillips-uk.com')), 'the Domain property first');
    if (u.endsWith('/sitemaps')) return json(200, { sitemap: [{ path: 'https://www.phillips-uk.com/sitemap.xml', lastDownloaded: '2026-11-27T03:00:00Z', errors: '0', warnings: '0' }] });
    const b = JSON.parse(opts.body);
    assert.equal(b.dataState, 'final');
    if (b.dimensions[0] === 'date') return json(200, { rows: Array.from({ length: 20 }, (_, i) => ({ keys: [new Date(Date.parse('2026-11-06') + i * 864e5).toISOString().slice(0, 10)], clicks: i < 13 ? 2 : 4, impressions: 100, position: i < 13 ? 20 : 15 })) });
    if (b.dimensions[0] === 'query') queryLimits.push(b.rowLimit);
    if (b.dimensions[0] === 'query') return json(200, { rows: [{ keys: ['marketing consultant ely'], clicks: 6, impressions: 80, position: 3.44 }] });
    return json(200, { rows: [{ keys: ['https://www.phillips-uk.com/'], clicks: 9, impressions: 200, position: 8.1 }] });
  }
  throw new Error('unexpected request ' + u);
};

const env = (o = {}) => ({ GA4_SERVICE_ACCOUNT_JSON: KEY, GA4_PROPERTY_ID: '536911816', BLOBS: r2(), ...o });

// ---------- GA4 ----------
// 1. not connected: said as such, never a number, and nothing asked of Google
{
  asked.length = 0;
  let r = await ga4Answer({ BLOBS: r2() }, 'today');
  assert.equal(r.status, 200); assert.equal(r.body.ready, false); assert.equal(r.body.visitors, undefined); assert.equal(r.body.account, null);
  r = await ga4Answer({ BLOBS: r2(), GA4_SERVICE_ACCOUNT_JSON: KEY }, 'today');
  assert.equal(r.body.ready, false, 'a key without a property is not connected either');
  assert.equal(r.body.account.email, 'example-dashboard@example-project.iam.gserviceaccount.com');
  assert.equal(asked.length, 0);
  assert.equal(serviceAccount({ GA4_SERVICE_ACCOUNT_JSON: 'not json' }), null);
}

// 2. today: people, against yesterday up to the same hour; where visits came from; pages; leads on named events
{
  forgetTokens(); asked.length = 0; tokenAsks.length = 0;
  const r = await fromGa(env(), 'today', NOW);
  assert.equal(tokenAsks[0].scope, 'https://www.googleapis.com/auth/analytics.readonly', 'read only');
  assert.equal(tokenAsks[0].iss, 'example-dashboard@example-project.iam.gserviceaccount.com');
  assert.deepEqual([r.visitors, r.prevVisitors, r.visitorsNow], [55, 30, 3]);
  const hourAsk = asked.find(a => !a.b.dimensions && own(a.b.dimensionFilter));
  assert.deepEqual(hourAsk.b.dateRanges, [{ startDate: '2026-11-27', endDate: '2026-11-27' }]);
  assert.deepEqual(own(hourAsk.b.dimensionFilter).filter.inListFilter.values, Array.from({ length: 15 }, (_, i) => String(i)), 'yesterday from 0 to 14, GA4 hours never zero-padded');
  assert.equal(r.countedTo, undefined, 'Google has counted to this hour: nothing to say');
  const probe = asked.find(a => a.b.dimensions && a.b.dimensions[0].name === 'hour');
  assert.deepEqual(probe.b.dateRanges, [{ startDate: '2026-11-28', endDate: '2026-11-28' }]);
  assert.equal(probe.b.dimensionFilter, undefined, 'how far Google has counted: every country');
  assert.ok(asked.every(a => /\/properties\/536911816:run(Realtime)?Report$/.test(a.u)), 'only reads reports on the one property');
  assert.equal(UK_ONLY, true);
  assert.ok(asked.filter(a => !(a.b.dimensions && a.b.dimensions[0].name === 'hour')).every(a => JSON.stringify(a.b.dimensionFilter || {}).includes('"United Kingdom"')), 'UK visitors only, on every question about visitors');
  assert.deepEqual(r.daily.days, ['2026-11-22', '2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28']);
  assert.deepEqual([r.daily.visitors[5], r.daily.visitors[6], r.daily.prevVisitors[6]], [61, 40, 33]);
  assert.deepEqual(r.channels, [
    { name: 'Organic Search', now: 40, prev: 30, leads: { enquiries: 2, checks: 0 } },
    { name: 'Direct', now: 10, prev: 0, leads: { enquiries: 0, checks: 1 } },
    { name: 'AI assistants', now: 4, prev: 0, leads: { enquiries: 0, checks: 1 } },
    { name: 'Referral', now: 0, prev: 2, leads: { enquiries: 0, checks: 0 } },
  ]);
  assert.deepEqual(r.pages, [{ path: '/', now: 30, prev: 20, leads: { enquiries: 0, checks: 2 } }, { path: '/web-design/', now: 12, prev: 0, leads: { enquiries: 2, checks: 0 } }], 'no (not set), none without visits now');
  assert.deepEqual(r.leads, { enquiries: 2, checks: 2 });
  const chAsk = asked.find(a => a.b.dimensions && a.b.dimensions[0].name === 'sessionDefaultChannelGroup');
  assert.deepEqual(chAsk.b.dateRanges, [{ startDate: '2026-11-28', endDate: '2026-11-28', name: 'now' }, { startDate: '2026-11-27', endDate: '2026-11-27', name: 'prev' }]);
  assert.equal(own(chAsk.b.dimensionFilter).filter.inListFilter.values.slice(-1)[0], '14', 'today so far against yesterday to the same hour');
  const leadAsk = asked.find(a => a.b.metrics[0].name === 'eventCount');
  assert.deepEqual(own(leadAsk.b.dimensionFilter).filter.inListFilter.values, ['generate_lead', 'website_check_complete', 'ads_check_complete']);
  assert.deepEqual(Object.keys(LEADS), ['generate_lead', 'website_check_complete', 'ads_check_complete'], 'contact_click and linkedin_click are not leads');
}

// 2b. Google runs behind: today stops at the latest hour it shows a visit, and yesterday stops there too
{
  lastHour = '11'; asked.length = 0;
  const r = await fromGa(env(), 'today', NOW);
  assert.equal(r.countedTo, 12, 'today runs to 12:00');
  const ups = asked.filter(a => a.b.dimensionFilter && own(a.b.dimensionFilter) && own(a.b.dimensionFilter).filter.fieldName === 'hour');
  assert.equal(ups.length, 3, 'yesterday\'s people, sources and pages all stop at the same hour');
  assert.ok(ups.every(a => own(a.b.dimensionFilter).filter.inListFilter.values.join() === '0,1,2,3,4,5,6,7,8,9,10,11'));
  gaFail.hour = true; asked.length = 0;
  const f = await fromGa(env(), 'today', NOW);
  assert.equal(f.countedTo, undefined, 'the question fails: the clock hour, as before');
  assert.equal(own(asked.find(a => !a.b.dimensions && own(a.b.dimensionFilter)).b.dimensionFilter).filter.inListFilter.values.slice(-1)[0], '14');
  gaFail.hour = false; lastHour = '14';
  asked.length = 0; await fromGa(env(), '7d', NOW);
  assert.ok(!asked.some(a => a.b.dimensions && a.b.dimensions[0].name === 'hour'), 'only Today asks how far Google has counted');
}

// 3. 7 days and yesterday: whole days against the same number before, no hour cut
{
  asked.length = 0;
  await fromGa(env(), '7d', NOW);
  const ch = asked.find(a => a.b.dimensions && a.b.dimensions[0].name === 'sessionDefaultChannelGroup');
  assert.deepEqual(ch.b.dateRanges.map(x => [x.startDate, x.endDate, x.name]), [['2026-11-22', '2026-11-28', 'now'], ['2026-11-15', '2026-11-21', 'prev']]);
  assert.equal(own(ch.b.dimensionFilter), null, 'no hour cut outside today');
  asked.length = 0;
  const y = await fromGa(env(), 'yesterday', NOW);
  assert.deepEqual(asked.filter(a => !a.b.dimensions && !a.u.endsWith('Realtime' + 'Report')).map(a => a.b.dateRanges[0]).slice(0, 2), [{ startDate: '2026-11-27', endDate: '2026-11-27' }, { startDate: '2026-11-26', endDate: '2026-11-26' }]);
  assert.equal(y.daily.days[6], '2026-11-27');
  const p30 = periods('30d', NOW);
  assert.deepEqual([p30.cur.startDate, p30.cur.endDate, p30.prev.startDate, p30.prev.endDate, p30.chartN], ['2026-10-30', '2026-11-28', '2026-09-30', '2026-10-29', 30]);
}

// 4. a failed source question hides only its parts; a failed visitor count is an error, never a number
{
  gaFail.src = true;
  const r = await fromGa(env(), 'today', NOW);
  assert.deepEqual([r.channels, r.pages, r.leads, r.visitors], [null, null, null, 55]);
  gaFail = { src: false, core: true, hour: false };
  const e = env();
  const a = await ga4Answer(e, 'today');
  assert.equal(a.status, 503); assert.equal(a.body.visitors, undefined); assert.match(a.body.error, /not available/); assert.match(a.body.why, /sufficient permissions/);
  gaFail.core = false;
}

// 5. asked at most once a minute: the second answer comes from R2
{
  const e = env(); asked.length = 0;
  const a = await ga4Answer(e, '7d'); const n = asked.length;
  const b = await ga4Answer(e, '7d');
  assert.equal(a.body.ready, true); assert.equal(asked.length, n, 'no second call to Google within the minute');
  assert.equal(b.body.visitors, a.body.visitors);
  assert.ok(e.BLOBS.m.has('admin/cache/ga4-7d.json'));
  const old = JSON.parse(e.BLOBS.m.get('admin/cache/ga4-7d.json')); old.at = new Date(Date.now() - 61000).toISOString(); e.BLOBS.m.set('admin/cache/ga4-7d.json', JSON.stringify(old));
  await ga4Answer(e, '7d'); assert.ok(asked.length > n, 'asked again after a minute');
  assert.equal((await ga4Answer(e, 'nonsense')).body.range, 'today');
}

// 6. channel names: AI assistants on the source, whatever channel GA4 gave them
assert.equal(channelOf('Referral', 'perplexity.ai'), 'AI assistants');
assert.equal(channelOf('Organic Search', 'google'), 'Organic Search');
assert.equal(channelOf('', '(direct)'), 'Unassigned');
assert.deepEqual(sourcesAnswer(null, null, null), { channels: null, pages: null, leads: null });

// ---------- Search Console ----------
// 7. the daily snapshot: the Domain property, 90 days, top searches and pages, sitemaps; webmasters.readonly
{
  forgetTokens(); tokenAsks.length = 0; scMode = 'ok';
  const e = env();
  const run = await runSeoSnapshot(e);
  assert.equal(run.ok, true); assert.equal(run.property, 'sc-domain:phillips-uk.com'); assert.equal(run.asOf, '2026-11-25');
  assert.equal(tokenAsks[0].scope, 'https://www.googleapis.com/auth/webmasters.readonly');
  const { snapshot } = await getSeo(e);
  assert.equal(snapshot.daily.length, 20);
  assert.deepEqual(snapshot.top.queries, [{ key: 'marketing consultant ely', clicks: 6, impressions: 80, position: 3.4 }]);
  assert.deepEqual(queryLimits, [25], 'the top searches ask for 25 rows, with clicks, times shown and position, in the one call a day');
  assert.deepEqual([snapshot.top.from, snapshot.top.to], ['2026-11-19', '2026-11-25']);
  assert.equal(snapshot.sitemaps[0].errors, 0);
  // the Overview's part: the last 7 days with data against the 7 before; one day for Today
  const g = googlePart(snapshot, '7d');
  assert.deepEqual([g.clicks, g.prev, g.impressions, g.position, g.prevPosition, g.asOf, g.from], [28, 14, 700, 15, 20, '2026-11-25', '2026-11-19']);
  const d = googlePart(snapshot, 'today');
  assert.deepEqual([d.days, d.clicks, d.prev], [1, 4, 4]);
  assert.equal(googlePart(snapshot, '30d').prev, null, 'not enough days before: no comparison');
  assert.equal(googlePart(null, '7d'), null);
  // the Overview's table gets up to 25 searches, each with its times shown and position (ten show, then Show all); the pages stay five
  const many = { ...snapshot, top: { ...snapshot.top, queries: Array.from({ length: 30 }, (_, i) => ({ key: 'q' + i, clicks: 30 - i, impressions: 100 + i, position: 3 })), pages: Array.from({ length: 8 }, (_, i) => ({ key: 'p' + i, clicks: 1, impressions: 1, position: 1 })) } };
  const gm = googlePart(many, '7d');
  assert.equal(gm.top.queries.length, 25); assert.deepEqual(gm.top.queries[0], { key: 'q0', clicks: 30, impressions: 100, position: 3 }); assert.equal(gm.top.pages.length, 5);
  assert.deepEqual(totals([{ clicks: 1, impressions: 10, position: 2 }, { clicks: 3, impressions: 30, position: 6 }]), { clicks: 4, impressions: 40, position: 5 });
  // 8. a failed run keeps the last good snapshot and says why, with the step that fixes it
  scMode = 'off';
  const bad = await runSeoSnapshot(e, { by: 'now' });
  assert.equal(bad.ok, false); assert.match(bad.error, /Search Console API is off/);
  assert.ok(e.BLOBS.m.has(SNAPSHOT_KEY), 'the last good snapshot stays');
  assert.equal(JSON.parse(e.BLOBS.m.get(RUN_KEY)).by, 'now');
  scMode = 'none';
  assert.match((await runSeoSnapshot(e)).error, /example-dashboard@example-project\.iam\.gserviceaccount\.com cannot see sc-domain:phillips-uk\.com/);
  assert.match(refused('{}'), /Restricted user/);
  // not connected: no call to Google at all
  asked.length = 0;
  assert.match((await runSeoSnapshot({ BLOBS: r2() })).error, /not set/);
  assert.equal(asked.length, 0);
  scMode = 'ok';
}

// ---------- our own records ----------
// 9. the windows: London days and times
{
  const w = windows('today', NOW);
  assert.equal(new Date(w.cur.from).toISOString(), '2026-11-28T00:00:00.000Z');
  assert.equal(new Date(w.prev.to).toISOString(), '2026-11-27T14:20:00.000Z', 'yesterday up to the same time');
  assert.equal(new Date(londonStart('2026-07-01')).toISOString(), '2026-06-30T23:00:00.000Z', 'summer time');
  const w7 = windows('7d', NOW);
  assert.deepEqual([w7.curDays[0], w7.curDays[6], w7.prevDays[0], w7.prevDays[6]], ['2026-11-22', '2026-11-28', '2026-11-15', '2026-11-21']);
  assert.equal(windows('nonsense', NOW).range, 'today');
  assert.equal(enquiryTime('admin/enquiries/2026-11-28T10-12-33-123Z-ab12cd34.json'), Date.parse('2026-11-28T10:12:33.123Z'));
  assert.equal(enquiryTime('admin/enquiries/rubbish.json'), null);
}

// 10. enquiries by time, free checks and Xero payments by day, the Search Console part
{
  const enq = t => ['admin/enquiries/' + t.replace(/[:.]/g, '-') + '-abcd1234.json', { id: 'x' }];
  const usage = (web, ads) => ({ tools: { 'website-check': { completed: web }, 'google-ads-check': { completed: ads } }, cards: web + ads });
  const e = { BLOBS: r2(Object.fromEntries([
    enq('2026-11-28T09:00:00.000Z'), enq('2026-11-28T13:59:00.000Z'),          // today, before 14:20
    enq('2026-11-27T10:00:00.000Z'), enq('2026-11-27T15:00:00.000Z'),          // yesterday: one before 14:20, one after
    enq('2026-11-20T10:00:00.000Z'), enq('2026-10-01T10:00:00.000Z'),
    ['admin/tool-usage/2026-11-28.json', usage(2, 1)], ['admin/tool-usage/2026-11-27.json', usage(4, 0)], ['admin/tool-usage/2026-11-20.json', usage(1, 1)],
    ['admin/xero-invoices.json', { syncedAt: '2026-11-28T05:15:00Z', invoices: [
      { status: 'PAID', paid: 400, paidOn: '2026-11-27' }, { status: 'PAID', paid: 450, paidOn: '2026-11-24' }, { status: 'AUTHORISED', paid: 0, paidOn: null, total: 300 },
      { status: 'PAID', paid: 250, paidOn: '2026-11-18' }] }],
    [SNAPSHOT_KEY, { takenAt: '2026-11-28T05:15:00Z', property: 'sc-domain:phillips-uk.com', asOf: '2026-11-25', daily: [{ date: '2026-11-24', clicks: 3, impressions: 90, position: 12 }, { date: '2026-11-25', clicks: 5, impressions: 110, position: 10 }], top: { from: '2026-11-19', to: '2026-11-25', queries: [], pages: [] } }],
    [RUN_KEY, { at: '2026-11-28T05:15:00Z', by: 'daily', ok: true }],
  ])) };
  const t = await homeAnswer(e, 'today', NOW);
  assert.deepEqual(t.enquiries, { now: 2, prev: 1 }, 'today against yesterday to the same time');
  assert.deepEqual([t.checks.now, t.checks.web, t.checks.ads, t.checks.prev], [3, 2, 1, null], 'by day: no same-time comparison for today');
  assert.deepEqual(t.yesterday, { checks: 4, revenue: 400 });
  assert.deepEqual([t.revenue.now, t.revenue.prev, t.revenue.syncedAt], [0, null, '2026-11-28T05:15:00Z']);
  assert.deepEqual([t.google.clicks, t.google.prev, t.google.asOf], [5, 3, '2026-11-25']);
  assert.equal(t.seoRun.ok, true);
  assert.deepEqual(t.daily.days.slice(-2), ['2026-11-27', '2026-11-28']);
  assert.deepEqual(t.daily.enquiries.slice(-2), [2, 2]); assert.deepEqual(t.daily.prevEnquiries.slice(-2), [1, 0], '20 and 21 Nov, the week before');
  assert.deepEqual(t.daily.revenue.slice(-5), [450, 0, 0, 400, 0]);
  const w = await homeAnswer(e, '7d', NOW);
  assert.deepEqual([w.enquiries.now, w.enquiries.prev], [4, 1]);
  assert.deepEqual([w.checks.now, w.checks.prev], [7, 2]);
  assert.deepEqual([w.revenue.now, w.revenue.prev], [850, 250]);
  const y = await homeAnswer(e, 'yesterday', NOW);
  assert.deepEqual([y.enquiries.now, y.enquiries.prev, y.checks.now, y.checks.prev, y.revenue.now, y.yesterday], [2, 0, 4, 0, 400, null]);
  // a part that fails hides only itself
  const broken = { BLOBS: { ...e.BLOBS, list: async () => { throw new Error('R2 down'); }, get: e.BLOBS.get } };
  const b = await homeAnswer(broken, '7d', NOW);
  assert.equal(b.enquiries, null); assert.equal(b.checks.now, 7);
  // nothing stored yet: no Xero, no snapshot
  const none = await homeAnswer({ BLOBS: r2() }, '7d', NOW);
  assert.deepEqual([none.revenue, none.google, none.enquiries.now, none.checks.now], [null, null, 0, 0]);
}

console.log('PASS commercial view: GA4 (people, today to the same hour Google has counted, unpadded hours, sources with AI assistants, landing pages, leads on named events, UK only, parts fail alone, once a minute, not connected), Search Console snapshot (Domain property, refusals explained, last good kept, the Overview part) and own records (enquiries, free checks, Xero payments)');

// ---------- the admin's sortable tables (cloudflare/private/admin.html) ----------
// 12. the sort helpers as the page runs them: most clicks first, ties to times shown then the name, nothing-to-show last whichever way,
// a second press flips, another head starts highest first (Average position lowest first)
{
  const html = readFileSync(new URL('../private/admin.html', import.meta.url), 'utf8');
  const grab = name => { const m = html.match(new RegExp('  function ' + name + '\\([^\\n]*\\n(?:    [^\\n]*\\n)*?  \\}\\n|  function ' + name + '\\([^\\n]*\\}\\n')); assert.ok(m, name + ' is in the admin page'); return m[0]; };
  const { admSorted, admSortNext } = new Function(grab('admSorted') + grab('admSortNext') + 'return { admSorted, admSortNext };')();
  const rows = [{ key: 'b', clicks: 2, impressions: 10, position: 5 }, { key: 'a', clicks: 2, impressions: 10, position: null }, { key: 'c', clicks: 2, impressions: 30, position: 2 }, { key: 'd', clicks: 9, impressions: 1, position: 8 }, { key: 'e', clicks: 0, impressions: 5, position: 1 }];
  assert.deepEqual(admSorted(rows, 'clicks', 'desc', 'impressions', 'key').map(r => r.key), ['d', 'c', 'a', 'b', 'e'], 'most clicks first, ties to times shown, then the name');
  assert.deepEqual(admSorted(rows, 'clicks', 'asc', 'impressions', 'key').map(r => r.key), ['e', 'c', 'a', 'b', 'd'], 'lowest first flips the order, ties still to times shown');
  assert.deepEqual(admSorted(rows, 'position', 'asc', 'impressions', 'key').map(r => r.key), ['e', 'c', 'b', 'd', 'a'], 'average position, best first, a missing figure last');
  assert.deepEqual(admSorted(rows, 'position', 'desc', 'impressions', 'key').map(r => r.key), ['d', 'b', 'c', 'e', 'a'], 'a missing figure stays last the other way too');
  const st = { key: 'clicks', dir: 'desc' };
  admSortNext(st, 'clicks'); assert.deepEqual([st.key, st.dir], ['clicks', 'asc'], 'a second press flips');
  admSortNext(st, 'impressions'); assert.deepEqual([st.key, st.dir], ['impressions', 'desc'], 'another head starts highest first');
  admSortNext(st, 'position', 'asc'); assert.deepEqual([st.key, st.dir], ['position', 'asc'], 'Average position starts lowest first');
  // the markup rules the page keeps: a real button in the th, aria-sort, "Unavailable" for a screen reader, ten rows then Show all
  assert.match(html, /createElement\('button'|el\('button', 'adm-sort'/); assert.match(html, /setAttribute\('aria-sort'/); assert.match(html, /'Unavailable'/);
  // the Overview's layout as drawn in Figma: Sources and Pages side by side, Google search full width below them
  assert.ok(html.indexOf('id="o-sources"') < html.indexOf('id="o-landing"') && html.indexOf('id="o-landing"') < html.indexOf('id="o-search"'), 'Sources, Pages people land on, then Google search');
  assert.match(html, /@media \(min-width: 900px\) \{ #o-search \.dash-facts/, 'the four facts in two columns in the full-width panel');
  assert.match(html, /e\.detail === 0/, 'focus goes back to a head only after a keyboard press');
  assert.match(html, /var OV_TOP = 10/); assert.match(html, /'Show all'/); assert.match(html, /'Show fewer'/);
}
console.log('PASS admin tables: the sort order, ties and missing figures, the heads and Show all; Search Console asks for 25 searches');

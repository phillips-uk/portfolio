// The offer on a demo link: its rules (src/offer.js), the admin's New link and Edit link, what the demo is told
// (x-ph-offer), and the price sentence in the form. Stubbed R2 and a fake demo Worker: no network, no credentials.
// Run: node --import ./cloudflare/test/html-loader.mjs cloudflare/test/offer.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHmac } from 'node:crypto';
import { cleanOffer, offerHeader, pounds, dayOf } from '../src/offer.js';
import { mountedKey, mountedSite } from '../src/rate-card.js';
import { admin } from '../src/admin.js';

const ORIGIN = 'https://www.phillips-uk.com';
const today = dayOf(Date.now()), plus = n => new Date(Date.parse(today + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);

// money
assert.deepEqual(['45', '£1,040', ' 22.50 ', '0', '1,04', '22.505', '-5', '', 'free', null].map(pounds), [45, 1040, 22.5, 0, null, null, null, null, null, null]);
// UK days, either side of midnight in summer
assert.equal(dayOf('2027-06-30T22:59:59Z'), '2027-06-30'); assert.equal(dayOf('2027-06-30T23:00:00Z'), '2027-07-01');

// each kind keeps its own fields and nothing else
const at = { closes: '2027-01-22', from: '2026-12-25', today: '2026-12-25' }, ok = o => cleanOffer(o, at).offer, no = (o, w = at) => (cleanOffer(o, w).errors || []).map(e => e.field + ': ' + e.text);
assert.deepEqual(ok({ kind: 'features', monthly: '40', extras: '15', build: '995', wording: 'x', lastDay: '2027-01-08' }), { kind: 'features', monthly: 40, extras: 15, build: 0, lastDay: '2027-01-08' });
assert.deepEqual(ok({ kind: 'build', monthly: '45', build: '£995', lastDay: '2027-01-08' }), { kind: 'build', build: 995, monthly: 45, lastDay: '2027-01-08' });
assert.deepEqual(ok({ kind: 'none', monthly: '40', build: '0', lastDay: '2020-01-01' }), { kind: 'none', build: 0, monthly: 40 });
const custom = { kind: 'custom', wording: ' First 3  months half price ', offerBuild: '0', offerMonthly: '22.50', offerMonths: '3', build: '995', monthly: '45', lastDay: '2027-01-22' };
assert.deepEqual(ok(custom), { kind: 'custom', wording: 'First 3 months half price', offerBuild: 0, offerMonthly: 22.5, offerMonths: 3, build: 995, monthly: 45, lastDay: '2027-01-22' });
// the approved words, and an offer that isn't one
assert.deepEqual(no({ kind: 'build', monthly: '45', build: '', lastDay: '2027-01-08' }, { ...at, closes: '2027-01-05' }), ['build: Enter the normal build price', 'lastDay: Choose 5 January (the day the demo closes) or earlier']);
assert.deepEqual(no({ kind: 'features', monthly: '40', extras: '15' }), ['lastDay: Choose the last day of the offer']);
assert.deepEqual(no({ kind: 'features', monthly: '40', extras: '15', lastDay: '2027-02-30' }), ['lastDay: Choose the last day of the offer']);
assert.deepEqual(no({ kind: 'features', monthly: '40', extras: '15', lastDay: '2026-12-24' }), ['lastDay: Choose 25 December or later']);
assert.deepEqual(no({ kind: 'none', monthly: '40', build: '0' }, { ...at, closes: '' }), ['until: Choose the day the demo closes']);
assert.equal(no({ ...custom, offerBuild: '1000' }).length, 1); assert.equal(no({ ...custom, offerBuild: '995', offerMonthly: '45' }).length, 1);
assert.equal(no({ ...custom, offerMonths: '2.5' }).length, 1); assert.equal(no({ ...custom, offerMonthly: '0' }).length, 1); assert.equal(no({ ...custom, build: '100001' }).length, 1); assert.equal(no({ kind: 'free' }).length, 1); assert.equal(no(null).length, 1);

// the header: one plain line whatever Lewis types
const head = offerHeader({ offer: { kind: 'custom', wording: 'Caf\u00e9: \u00a350 off\u2019' }, expiresAt: '2027-06-30T22:59:59Z' });
assert.match(head, /^[\x20-\x7e]+$/); assert.deepEqual(JSON.parse(head), { v: 1, kind: 'custom', wording: 'Caf\u00e9: \u00a350 off\u2019', closes: '2027-06-30' });
assert.equal(offerHeader({ name: 'old link' }), null); assert.equal(offerHeader(null), null);

// the form's price sentence, as on the buy page
const block = readFileSync(new URL('../private/admin.html', import.meta.url), 'utf8').match(/offer-lines:start[^\n]*\n([\s\S]*?)\/\* offer-lines:end/)[1];
const { offerLine, daysLeft } = new Function(block + 'return { offerLine: offerLine, daysLeft: daysLeft };')();
const f = ok({ kind: 'features', monthly: '40', extras: '15', lastDay: '2027-01-08' }), b = ok({ kind: 'build', monthly: '45', build: '1995', lastDay: '2027-01-08' }), c = ok(custom);
assert.deepEqual([offerLine(f), offerLine(f, true), offerLine(b), offerLine(b, true), offerLine(c), offerLine({ ...c, offerBuild: 200, offerMonths: 1 }), offerLine({ ...c, offerBuild: 995 }), offerLine({ ...c, offerMonthly: 45 }), offerLine(c, true), offerLine({ kind: 'none', monthly: 40, build: 0 }, true), offerLine({ kind: 'none', monthly: 40, build: 995 }, true)], [
  '£40 a month. Normally £55. No set-up fee.', '£40 a month. Extras £15 a month. No set-up fee.',
  '£45 a month. Free design and build, normally £1,995.', '£45 a month. Plus £1,995 for design and build, paid once.',
  '£22.50 a month for 3 months, then £45. Free design and build, normally £995.', '£22.50 a month for 1 month, then £45. Plus £200 for design and build, normally £995.',
  '£22.50 a month for 3 months, then £45. Plus £995 for design and build, paid once.', '£45 a month. Free design and build, normally £995.', '£45 a month. Plus £995 for design and build, paid once.',
  '£40 a month. No set-up fee.', '£40 a month. Plus £995 for design and build, paid once.']);
assert.deepEqual([0, 1, 14].map(n => daysLeft('Offer ends', n)), ['Offer ends today', 'Offer ends in 1 day', 'Offer ends in 14 days']);

// ---- the admin's API and the demo, together ----
function bucket() {
  const m = new Map(); let n = 0;
  return { m, async get(k) { const v = m.get(k); return v ? { etag: v.etag, json: async () => JSON.parse(v.body) } : null; },
    async put(k, body, o = {}) { const cur = m.get(k); if (o.onlyIf && o.onlyIf.etagMatches && (!cur || cur.etag !== o.onlyIf.etagMatches)) return null; m.set(k, { body: String(body), etag: 'e' + (++n) }); return {}; },
    async list({ prefix }) { return { objects: [...m.keys()].filter(k => k.startsWith(prefix)).map(key => ({ key })), truncated: false }; } };
}
const seen = [], env = { BLOBS: bucket(), ADMIN_SESSION_KEY: 'test-only', ALLOWED_AUDIT_EMAILS: 'owner@example.com',
  FRESH_WINDOWS_SITE: { async fetch(r) { seen.push(r.headers.get('x-ph-offer')); return new Response('<html></html>', { status: r.headers.get('x-ph-invite') === 'ok' ? 200 : 403, headers: { 'Content-Type': 'text/html', ...(r.headers.get('x-ph-invite') === 'ok' ? {} : { 'x-sp-gate': 'closed' }) } }); } } };
const e64 = Buffer.from('owner@example.com').toString('base64url'), exp = Math.floor(Date.now() / 1000) + 3600;
const COOKIE = `ph_admin=${e64}.${exp}.${createHmac('sha256', 'test-only').update(`${e64}.${exp}`).digest('base64url')}`;
async function api(path, body) {
  const req = new Request(ORIGIN + '/admin/api' + path, { method: body ? 'POST' : 'GET', headers: { Cookie: COOKIE, 'X-Admin': '1', 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const r = await admin(req, new URL(req.url), env, { waitUntil() {} }); return { status: r.status, d: await r.json() };
}
async function visit(path, headers = {}) {
  const jobs = [], req = new Request(ORIGIN + path, { headers: { 'Sec-Fetch-Dest': 'document', 'User-Agent': 'Mozilla/5.0 (iPhone) Safari/605.1', ...headers } }), url = new URL(req.url);
  const res = await mountedSite(req, url, env, { waitUntil(p) { jobs.push(p); } }, mountedKey(url.pathname)); await Promise.all(jobs); return { res, told: JSON.parse(seen.at(-1)) };
}
const link = { name: 'Example Window Cleaning', from: today, until: plus(28), pages: ['fresh-window-services'], offer: { kind: 'features', monthly: '40', extras: '15', lastDay: plus(14) } };

// making one: refused with every problem named, then made
const refused = await api('/invites', { ...link, offer: { ...link.offer, extras: '', lastDay: plus(29) } });
assert.equal(refused.status, 400); assert.deepEqual(refused.d.errors.map(e => e.field), ['extras', 'lastDay']);
const made = await api('/invites', link); assert.equal(made.status, 201);
const told = { v: 1, kind: 'features', build: 0, monthly: 40, extras: 15, lastDay: plus(14), closes: plus(28) };
assert.deepEqual([made.d.offer.lastDay, made.d.offerFixed, made.d.link], [plus(14), false, `${ORIGIN}/fresh-window-services?invite=${made.d.token}`]);
const T = made.d.token;

// Lewis looks first: the offer shows, stays from page to page, nothing is counted and it can still be edited
const mine = await visit('/fresh-window-services?invite=' + T, { Cookie: COOKIE });
assert.deepEqual(mine.told, told); assert.match(mine.res.headers.getSetCookie().join(), /^ph_fw=/);
assert.deepEqual((await visit('/fresh-window-services/app', { Cookie: COOKIE + '; ph_fw=' + T })).told, told);
assert.equal((await api('/invites/' + T)).d.views, 0);
const edited = await api(`/invites/${T}/edit`, { ...link, name: 'Example Windows', offer: { ...link.offer, extras: '20' } });
assert.deepEqual([edited.status, edited.d.name, edited.d.offer.extras], [200, 'Example Windows', 20]);

// the client opens it: a made-up header from the browser is dropped, and from here the offer is fixed
assert.equal((await visit('/fresh-window-services?invite=' + T, { 'x-ph-offer': '{"v":1,"kind":"features","monthly":1}' })).told.extras, 20);
const after = await api(`/invites/${T}/edit`, { ...link, name: 'New name', until: plus(40), offer: { kind: 'features', monthly: '1', extras: '1', lastDay: plus(30) } });
assert.deepEqual([after.status, after.d.name, after.d.offerFixed, after.d.offer], [200, 'New name', true, edited.d.offer]);
assert.equal((await visit('/fresh-window-services', { Cookie: 'ph_fw=' + T })).told.closes, plus(40), 'more demo time moves only the closing day');
// it can't close before the offer ends, from either form
for (const r of [await api(`/invites/${T}/edit`, { ...link, until: plus(13) }), await api(`/invites/${T}/dates`, { from: today, until: plus(13) })]) assert.deepEqual([r.status, r.d.error], [400, 'The demo has to stay open until the offer ends.']);
assert.equal((await api(`/invites/${T}/dates`, { from: today, until: '' })).status, 400);

// no link: no offer, and a forged one goes nowhere
await visit('/fresh-window-services', { 'x-ph-offer': '{"v":1}' }); assert.equal(seen.at(-1), null);
// a link to anything else never carries an offer, and can't be given one
const card = await api('/invites', { ...link, pages: ['rate-card'] }); assert.equal(card.d.offer, null);
assert.equal((await api(`/invites/${card.d.token}/edit`, link)).status, 400);
console.log('offer: ok');

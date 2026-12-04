// The Monday Brief's LinkedIn posts with LinkedIn stubbed out: the sign-in round trip, approving a post (only after
// the issue), the morning run posting it with its card and first comment, and an edit after approval stopping it.
// Run: node --import ./cloudflare/test/html-loader.mjs cloudflare/test/brief-linkedin.test.mjs
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { linkedinRoutes, littleText, linkedinStatus } from '../src/linkedin.js';
import { briefAdmin, scheduled, checkSeries } from '../src/brief.js';

const store = new Map();
const BLOBS = {
  get: async k => store.has(k) ? { json: async () => JSON.parse(store.get(k)), arrayBuffer: async () => { const v = store.get(k); return v instanceof Uint8Array ? v.buffer : new TextEncoder().encode(v).buffer; } } : null,
  put: async (k, v) => { store.set(k, v); },
  delete: async k => { store.delete(k); },
  list: async ({ prefix }) => ({ objects: [...store.keys()].filter(k => k.startsWith(prefix)).map(key => ({ key })), truncated: false }),
};
const key = Buffer.from(webcrypto.getRandomValues(new Uint8Array(32))).toString('base64');
const env = { BLOBS, LINKEDIN_CLIENT_ID: 'id', LINKEDIN_CLIENT_SECRET: 'secret', LINKEDIN_TOKEN_KEY: key, RESEND_API_KEY: 'test' };
const calls = [];
globalThis.fetch = async (url, init = {}) => {
  url = String(url);
  calls.push({ url, method: init.method || 'GET', headers: init.headers || {}, body: init.body });
  if (url.includes('/oauth/v2/accessToken')) return new Response(JSON.stringify({ access_token: 'TOKEN', expires_in: 5184000, scope: 'openid,profile,w_member_social' }));
  if (url.endsWith('/v2/userinfo')) return new Response(JSON.stringify({ sub: 'abc123', name: 'Example Person' }));
  if (url.includes('/rest/images?action=initializeUpload')) return new Response(JSON.stringify({ value: { uploadUrl: 'https://upload.example/u1', image: 'urn:li:image:C1' } }));
  if (url === 'https://upload.example/u1') return new Response('', { status: 201 });
  if (url.includes('/rest/images/')) return new Response(JSON.stringify({ status: 'AVAILABLE' }));
  if (url.endsWith('/rest/posts')) return new Response('', { status: 201, headers: { 'x-restli-id': 'urn:li:share:777' } });
  if (url.includes('/comments')) return new Response('', { status: 201, headers: { 'x-restli-id': 'urn:li:comment:(urn:li:share:777,1)' } });
  if (url.includes('api.resend.com')) return new Response(JSON.stringify(url.endsWith('/segments') ? { data: [] } : { id: 'mail' }));
  if (url.includes('indexnow')) return new Response('', { status: 202 });
  throw new Error('unexpected ' + url);
};
const U = p => new URL('https://www.phillips-uk.com' + p);

// 0. the post text: special characters escaped, hashtags as LinkedIn wants them
assert.equal(littleText('Hi (you) #SEO a_b #1'), 'Hi \\(you\\) {hashtag|\\#|SEO} a\\_b \\#1');

// 1. connect: a signed-in admin is sent to LinkedIn with a one-time state; the return (no admin cookie) saves a sealed token
const start = await linkedinRoutes(new Request(U('/admin/linkedin/connect')), U('/admin/linkedin/connect'), env, 'lewis@phillips-group.uk');
const loc = new URL(start.headers.get('Location'));
assert.equal(loc.origin + loc.pathname, 'https://www.linkedin.com/oauth/v2/authorization');
assert.equal(loc.searchParams.get('redirect_uri'), 'https://www.phillips-uk.com/admin/linkedin/callback');
assert.equal(loc.searchParams.get('scope'), 'openid profile w_member_social');
const state = loc.searchParams.get('state');
const cb = '/admin/linkedin/callback?code=abc&state=' + state;
const forged = await linkedinRoutes(new Request(U(cb)), U(cb), env, null);
assert.equal(forged.headers.get('Location'), '/admin#brief?linkedin=expired', 'a return without the state cookie is refused');
const back = await linkedinRoutes(new Request(U(cb), { headers: { Cookie: 'ph_li_state=' + state } }), U(cb), env, null);
assert.equal(back.headers.get('Location'), '/admin#brief?linkedin=connected');
assert.ok(!store.get('admin/linkedin.json').includes('TOKEN'), 'the token is sealed');
const st = await linkedinStatus(env);
assert.equal(st.connected, true); assert.equal(st.name, 'Example Person');

// 2. this week's issue and posts
const MON = '2026-12-07', TUE = '2026-12-08';
const issue = { date: MON, title: 'Example issue', summary: 'Example.', items: [{ platform: 'SEO', title: 'Example', new: 'a', means: 'b', affects: 'c', aware: 'd', sources: [{ label: 'Example', url: 'https://example.com/' }] }] };
store.set(`brief/issues/${MON}.json`, JSON.stringify(issue));
const post = (day, token) => ({ day, text: 'Example post (one) for ' + day + '.\n\nGet the Brief in your inbox every Monday at 8am:\nhttps://www.phillips-uk.com/updates/\n\n#SEO #Example', comment: 'Source: https://example.com/', card: { token, stack: 'example stack', headline: 'An example headline for the card.', line: 'An example line.' } });
const series = { date: MON, number: 4, posts: [post(MON, '1'), post(TUE, '15')] };
// Tuesday also has words for the other two layouts: Marked up (its picture comes later) and Cheat sheet
series.posts[1].card.marked = { headline: 'An example change, marked up.', source: 'Example blog, 1 Dec 2026' };
series.posts[1].card.sheet = { kicker: 'Example kicker', headline: 'Three example steps.', steps: ['Do one.', 'Do two.', 'Do three.'], why: 'Why now: an example reason.' };
store.set(`brief/social/${MON}.json`, JSON.stringify(series));
assert.deepEqual(checkSeries(series, MON), []);
assert.ok(checkSeries({ ...series, posts: [{ ...post(MON, '123') }] }, MON).some(p => /token/.test(p)), 'a three-character token is refused');
const oneStep = { ...post(MON, '1') }; oneStep.card = { ...oneStep.card, sheet: { kicker: 'K', headline: 'H.', steps: ['Only one.'], why: 'Why.' } };
assert.ok(checkSeries({ ...series, posts: [oneStep] }, MON).some(p => /two or three "steps"/.test(p)), 'a Cheat sheet needs two or three steps');
const noSource = { ...post(MON, '1') }; noSource.card = { ...noSource.card, marked: { headline: 'H.' } };
assert.ok(checkSeries({ ...series, posts: [noSource] }, MON).some(p => /Marked up card's "source"/.test(p)), 'a Marked up card needs its source');
const oldName = { ...post(MON, '1'), text: post(MON, '1').text.replace('Get the Brief', 'Get The Monday Brief') };
assert.ok(checkSeries({ ...series, posts: [oldName] }, MON).some(p => /call it the Brief/.test(p)), 'posts call it the Brief');
const issueOnly = { ...post(MON, '1'), text: 'Example post.\n\nRead it: https://www.phillips-uk.com/updates/2026-12-07/\n\n#SEO' };
assert.ok(checkSeries({ ...series, posts: [issueOnly] }, MON).some(p => /get the Brief by email/.test(p)), 'every post links to the sign-up page, not only the issue');

const headers = { 'Content-Type': 'application/json' };
const admin = (path, body) => briefAdmin(new Request(U(path), { method: body ? 'POST' : 'GET', body: body ? JSON.stringify(body) : undefined }), path, env, 'lewis@phillips-group.uk', headers);
const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), Buffer.alloc(2000, 1)]).toString('base64');
const realNow = Date.now;
Date.now = () => Date.parse('2026-12-05T10:00:00Z'); // the Saturday before
const RealDate = Date;
globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [Date.now()])); } static now() { return Date.parse('2026-12-05T10:00:00Z'); } };
Date.parse = RealDate.parse; Date.UTC = RealDate.UTC;

// 3. a post can't be approved before the issue is
let r = await admin(`/admin/api/brief/${MON}/social/${TUE}/approve`, { png });
assert.equal(r.status, 409);
let view = await (await admin('/admin/api/brief')).json();
assert.equal(view.social.posts[1].canApprove, false);
assert.equal(view.social.posts[0].tone, 'copper'); assert.equal(view.social.posts[1].tone, 'paper'); assert.equal(view.social.posts[1].railDay, 2);

// 3b. the layouts: Big type and Cheat sheet until Marked up has its picture; the choice is kept, and the picture is served
assert.deepEqual(view.social.posts[1].layouts, ['type', 'sheet']); assert.equal(view.social.posts[1].layout, 'type');
assert.deepEqual(view.social.posts[0].layouts, ['type']);
assert.equal((await admin(`/admin/api/brief/${MON}/social/${TUE}/layout`, { layout: 'marked' })).status, 400, 'no Marked up without its picture');
store.set(`brief/social-pictures/${MON}/${TUE}.png`, Buffer.from(png, 'base64'));
view = await (await admin('/admin/api/brief')).json();
assert.deepEqual(view.social.posts[1].layouts, ['type', 'marked', 'sheet']);
assert.equal((await admin(`/admin/api/brief/${MON}/social/${TUE}/layout`, { layout: 'marked' })).status, 200);
view = await (await admin('/admin/api/brief')).json();
assert.equal(view.social.posts[1].layout, 'marked'); assert.equal(view.social.posts[1].alt, 'An example change, marked up. Source: Example blog, 1 Dec 2026.');
const pic = await admin(`/admin/api/brief/${MON}/social/${TUE}/picture`);
assert.equal(pic.status, 200); assert.equal(pic.headers.get('Content-Type'), 'image/png');
assert.equal((await admin(`/admin/api/brief/${MON}/social/${MON}/picture`)).status, 404);

// 4. approve the issue, then the Tuesday post (with its card)
assert.equal((await admin(`/admin/api/brief/${MON}/approve`, {})).status, 200);
assert.equal((await admin(`/admin/api/brief/${MON}/social/${TUE}/approve`, { png: 'not a png' })).status, 400, 'the card must be a PNG');
r = await admin(`/admin/api/brief/${MON}/social/${TUE}/approve`, { png });
assert.equal(r.status, 200, await r.clone().text());
assert.ok(store.has(`brief/social-cards/${MON}/${TUE}.png`));
view = await (await admin('/admin/api/brief')).json();
assert.equal(view.social.posts[1].status, 'approved'); assert.equal(view.social.posts[1].layout, 'marked', 'approving keeps the card chosen');
assert.equal((await admin(`/admin/api/brief/${MON}/social/${TUE}/layout`, { layout: 'sheet' })).status, 409, 'the card is fixed once approved');

// 5. Monday 07:00 London (GMT) is too early: nothing goes out
await scheduled({ cron: '0 7 * * *', scheduledTime: Date.parse('2026-12-07T07:00:00Z') }, env);
assert.notEqual((JSON.parse(store.get(`brief/state/${MON}.json`) || '{}')).status, 'sent', 'not at 07:00');
// Monday 08:00 London (GMT): the issue goes out, then Monday's post would, but it isn't approved: nothing posts
const before = calls.length;
await scheduled({ cron: '0 8 * * *', scheduledTime: Date.parse('2026-12-07T08:00:00Z') }, env);
assert.ok(!calls.slice(before).some(c => c.url.endsWith('/rest/posts')), 'an unapproved post never goes out');
assert.equal(JSON.parse(store.get(`brief/state/${MON}.json`)).status, 'sent');

// 6. Tuesday 07:00 London posts nothing; 08:00: the approved post goes out with its card, then the first comment
const tEarly = calls.length;
await scheduled({ cron: '0 7 * * *', scheduledTime: Date.parse('2026-12-08T07:00:00Z') }, env);
assert.ok(!calls.slice(tEarly).some(c => c.url.endsWith('/rest/posts')), 'not at 07:00');
const t0 = calls.length;
await scheduled({ cron: '0 8 * * *', scheduledTime: Date.parse('2026-12-08T08:00:00Z') }, env);
const made = calls.slice(t0);
const postCall = made.find(c => c.url.endsWith('/rest/posts'));
assert.ok(postCall, 'the post was made');
assert.equal(postCall.headers['X-Restli-Protocol-Version'], '2.0.0'); assert.match(postCall.headers['LinkedIn-Version'], /^\d{6}$/);
const body = JSON.parse(postCall.body);
assert.equal(body.author, 'urn:li:person:abc123'); assert.equal(body.lifecycleState, 'PUBLISHED'); assert.equal(body.content.media.id, 'urn:li:image:C1');
assert.equal(body.content.media.altText, 'An example change, marked up. Source: Example blog, 1 Dec 2026.', 'the picture is described in the layout it went out in');
assert.match(body.commentary, /\\\(one\\\)/); assert.match(body.commentary, /\{hashtag\|\\#\|SEO\}/);
assert.ok(made.find(c => c.url === 'https://upload.example/u1' && c.method === 'PUT'), 'the card was uploaded');
const comment = made.find(c => c.url.includes('/socialActions/urn%3Ali%3Ashare%3A777/comments'));
assert.equal(JSON.parse(comment.body).message.text, 'Source: https://example.com/');
let s2 = JSON.parse(store.get(`brief/social-state/${MON}.json`));
assert.equal(s2.posts[TUE].status, 'posted'); assert.equal(s2.posts[TUE].url, 'https://www.linkedin.com/feed/update/urn:li:share:777/');

// 7. the same run again posts nothing more
const t1 = calls.length;
await scheduled({ cron: '0 8 * * *', scheduledTime: Date.parse('2026-12-08T08:00:00Z') }, env);
assert.ok(!calls.slice(t1).some(c => c.url.endsWith('/rest/posts')), 'never twice');

// 8. an edit after approval stops the post and tells Lewis
store.set(`brief/social-state/${MON}.json`, JSON.stringify({ posts: { [MON]: { status: 'approved', hash: 'old' } } }));
store.set(`brief/social-cards/${MON}/${MON}.png`, new Uint8Array(2000));
const t2 = calls.length;
await scheduled({ cron: '0 8 * * *', scheduledTime: Date.parse('2026-12-07T08:30:00Z') }, env);
assert.ok(!calls.slice(t2).some(c => c.url.endsWith('/rest/posts')), 'a changed post does not go out');
s2 = JSON.parse(store.get(`brief/social-state/${MON}.json`));
assert.equal(s2.posts[MON].status, 'failed');

// 9. Friday's 08:00 run doesn't send Friday's 16:00 note
const t3 = calls.length;
await scheduled({ cron: '0 8 * * *', scheduledTime: Date.parse('2026-12-11T08:00:00Z') }, env);
assert.ok(!calls.slice(t3).some(c => c.url.includes('api.resend.com') && /ready for review|no draft yet/.test(String(c.body))), 'no Friday note in the morning');

globalThis.Date = RealDate; Date.now = realNow;
console.log('brief linkedin: all checks passed');

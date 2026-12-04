// The free tools' lead email (tool-leads.js) and "Was this report useful?" (tool-feedback.js) against a stubbed Website
// Check, R2 and Resend. No network, no credentials, nothing sent.
// Run: node --import ./cloudflare/test/html-loader.mjs cloudflare/test/tool-feedback.test.mjs
import assert from 'node:assert/strict';
import { websiteCheck } from '../src/website-check.js';
import { TOOLS_PUBLIC } from '../src/tools-gate.js';
import { addToolLead, MAX_LEAD_EMAILS_PER_DAY } from '../src/tool-leads.js';
import { toolFeedback } from '../src/tool-feedback.js';

function bucket() {
  const m = new Map();
  return {
    m,
    async get(k) { const v = m.get(k); return v ? { etag: v.etag, json: async () => JSON.parse(v.body), text: async () => v.body } : null; },
    async put(k, body, o = {}) {
      if (o.onlyIf && o.onlyIf.etagMatches && (!m.has(k) || m.get(k).etag !== o.onlyIf.etagMatches)) return null;
      const etag = Math.random().toString(36).slice(2);
      m.set(k, { body: String(body), uploaded: new Date(), etag });
      return { etag };
    },
    async list({ prefix }) { return { objects: [...m.keys()].filter(k => k.startsWith(prefix)).map(key => ({ key, uploaded: m.get(key).uploaded })), truncated: false }; },
    async delete(keys) { [].concat(keys).forEach(k => m.delete(k)); },
  };
}

const sent = []; // every email the code tried to send, as Resend would receive it
const PAGE = '<!doctype html><html><head><title>Ely Plumbing</title><meta name="viewport" content="width=device-width"></head><body><h1>Plumber in Ely</h1><a href="tel:01353000000">Call</a></body></html>';
globalThis.fetch = async (input, init = {}) => {
  const url = String(input);
  if (url === 'https://api.resend.com/emails') { sent.push(JSON.parse(init.body)); return new Response('{"id":"x"}', { status: 200 }); }
  if (url.includes('challenges.cloudflare.com')) return new Response(JSON.stringify({ success: true }), { status: 200 });
  if (url.includes('pagespeedonline')) return new Response('{}', { status: 500 });
  if (url.startsWith('https://elyplumbing.co.uk/') && new URL(url).pathname === '/') return new Response(PAGE, { status: 200, headers: { 'Content-Type': 'text/html' } });
  return new Response('not found', { status: 404, headers: { 'Content-Type': 'text/plain' } });
};

const env = { BLOBS: bucket(), WORKER_SECRET: 'x', ADMIN_SESSION_KEY: 'test-key', RESEND_API_KEY: 'test' };
const BROWSER = { Origin: 'http://localhost', 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15', 'CF-Connecting-IP': '203.0.113.7' };
const board = () => { const v = env.BLOBS.m.get('admin/pipeline.json'); return v ? JSON.parse(v.body).deals : []; };
const today = () => { const k = [...env.BLOBS.m.keys()].find(k => k.startsWith('admin/tool-usage/')); return k ? JSON.parse(env.BLOBS.m.get(k).body) : {}; };
TOOLS_PUBLIC['website-check'] = true;

// 1. A visitor's completed check: a Lead card, the report linked to it, and one email to Lewis.
const runUrl = new URL('http://localhost/tools/website-check/run');
const res = await websiteCheck(new Request(runUrl, { method: 'POST', headers: { 'Content-Type': 'application/json', ...BROWSER }, body: JSON.stringify({ url: 'elyplumbing.co.uk', token: 't' }) }), runUrl, env);
const report = (await res.json()).report;
assert.equal(res.status, 200);
assert.equal(board().length, 1);
const cardId = board()[0].id;
assert.deepEqual(JSON.parse(env.BLOBS.m.get('admin/tool-leads/' + report.id + '.json').body).cardId, cardId, 'the report knows its card');
assert.equal(sent.length, 1);
let mail = sent[0];
assert.deepEqual(mail.to, ['contact@phillips-uk.com']);
assert.equal(mail.subject, 'New Website Check: elyplumbing.co.uk');
assert.ok(mail.html.includes('/website-check/r/' + report.id) && mail.html.includes('/admin#prospects/' + cardId), 'the email links the report and the card');
assert.ok(!mail.html.includes('Free checks') && !mail.html.includes('Website contact form'), 'no label under the logo (L03)');
assert.ok(mail.text.includes('Found: ' + report.weaknesses.length + ' issue') && mail.text.includes('Contact: None (the tool doesn’t ask)') && mail.html.includes('Free Website Check completed.'), mail.text);
assert.ok(!mail.text.includes('Message:'), 'no message box');
assert.ok(!/\u2014/.test(mail.html + mail.text), 'no em dashes');
console.log('visitor check: card, report linked, lead email "' + mail.subject + '"');

// 2. The daily email cap: cards keep coming, emails stop at the cap, and the last one says so.
for (let i = 0; i < MAX_LEAD_EMAILS_PER_DAY + 2; i++) {
  await addToolLead(env, { admin: null }, { tool: 'google-ads-check', name: 'Account ' + i, checked: 'Account ' + i + ' (Google Ads customer ID 123-456-7890)', reportUrl: 'https://www.phillips-uk.com/google-ads-audit/r/' + String(i).padStart(32, 'a'), issues: 3, high: 1, total: 900 });
}
assert.equal(board().length, MAX_LEAD_EMAILS_PER_DAY + 3, 'every lead is still a card');
assert.equal(sent.length, MAX_LEAD_EMAILS_PER_DAY, 'emails stop at the cap');
assert.ok(sent[sent.length - 1].text.includes(MAX_LEAD_EMAILS_PER_DAY + ' lead emails sent today. Any more today go on the board without an email.'));
assert.ok(!sent[sent.length - 2].text.includes('any more today'));
assert.equal(today().emails, MAX_LEAD_EMAILS_PER_DAY);
// Lewis's own runs: no card, no email.
await addToolLead(env, { admin: 'lewis' }, { tool: 'website-check', name: 'mine.co.uk', checked: 'https://mine.co.uk/', reportUrl: 'https://www.phillips-uk.com/website-check/r/' + 'b'.repeat(32), issues: 1 });
assert.equal(sent.length, MAX_LEAD_EMAILS_PER_DAY);
console.log(`lead email cap: ${MAX_LEAD_EMAILS_PER_DAY} emails a day, then cards only; Lewis's runs neither`);

// Feedback requests
sent.length = 0;
async function feedback(body, headers = BROWSER) {
  const req = new Request('http://localhost/tools/feedback', { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify({ tool: 'website-check', report: report.id, ...body }) });
  const r = await toolFeedback(req, env);
  return { status: r.status, body: await r.json() };
}
const card = () => board().find(d => d.id === cardId);
const saved = () => JSON.parse(env.BLOBS.m.get('tools/feedback/' + report.id + '.json').body);

// 3. One click: saved, a comment on the card, no email.
let f = await feedback({ step: 'choice', useful: 'yes' });
assert.equal(f.status, 200, JSON.stringify(f.body));
assert.equal(saved().useful, 'yes');
assert.equal(card().comments.length, 1);
assert.equal(card().comments[0].text, 'Report feedback: Yes, it helped.');
assert.equal(sent.length, 0);
assert.equal(today().feedback.yes, 1);
console.log('choice: saved, on the card, no email');

// 4. The form: saved once, on the card (name and email fill the Anonymous card), and emailed with Reply to them.
f = await feedback({ step: 'details', useful: 'yes', comment: 'Clear and quick. The speed section was the most useful.', name: 'Sam Jones', email: 'sam@example.com', quote: true });
assert.equal(f.status, 200, JSON.stringify(f.body));
assert.equal(saved().quote, true); assert.ok(saved().sentAt);
assert.equal(card().contact, 'Sam Jones'); assert.equal(card().email, 'sam@example.com'); assert.equal(card().nextStep, 'Reply by email');
assert.ok(card().comments[1].text.includes('What helped most? Clear and quick') && card().comments[1].text.endsWith('Quote: yes, as “Sam”'), card().comments[1].text);
assert.equal(sent.length, 1);
mail = sent[0];
assert.equal(mail.reply_to, 'sam@example.com');
assert.equal(mail.subject, 'Feedback on the Website Check: elyplumbing.co.uk');
assert.ok(mail.text.includes('Quote: Yes, as “Sam”') && mail.text.includes('What helped most?:') && mail.text.includes('“Yes, it helped”') && !mail.text.includes('Useful?'), mail.text);
assert.ok(mail.text.includes('Or press Reply to email sam@example.com.') && mail.text.includes('Reply to Sam: mailto:') && mail.text.includes('Open the Lead card: '), mail.text);
assert.ok(/Sent from the Website Check report on .+ at \d\d:\d\d\. Also saved on the report’s Lead card\.$/.test(mail.text), 'the footer says it saved, because it did');
assert.ok(!mail.html.includes('Free checks') && mail.html.includes('Report feedback'), 'no label under the logo; kind label Report feedback');
assert.ok(!/\u2014/.test(mail.html + mail.text), 'no em dashes');
console.log('details: saved, card updated, email with Reply-To');

// 5. Once per report: a second form gives the same answer, changes nothing and sends nothing.
f = await feedback({ step: 'details', useful: 'no', comment: 'Changed my mind', name: 'Someone else' });
assert.equal(f.status, 200); assert.equal(f.body.done, true);
assert.equal(saved().useful, 'yes'); assert.equal(sent.length, 1); assert.equal(card().comments.length, 2);
console.log('a second form on the same report: ignored');

// 6. Refusals.
const other = new Request('http://localhost/tools/feedback', { method: 'POST', headers: { 'Content-Type': 'application/json', ...BROWSER }, body: JSON.stringify({ tool: 'website-check', report: 'c'.repeat(32), step: 'choice', useful: 'no' }) });
assert.equal((await toolFeedback(other, env)).status, 404, 'an unknown report');
assert.equal((await feedback({ step: 'choice', useful: 'maybe' })).status, 400, 'a made-up answer');
assert.equal((await feedback({ step: 'choice', useful: 'yes' }, { ...BROWSER, Origin: 'https://elsewhere.example' })).status, 403, 'another site');
assert.equal((await feedback({ step: 'choice', useful: 'yes' }, { ...BROWSER, 'User-Agent': 'python-requests/2.31' })).status, 403, 'a script');
const trapped = await feedback({ step: 'details', useful: 'yes', comment: 'spam', website: 'http://spam.example' });
assert.equal(trapped.status, 200); assert.equal(sent.length, 1, 'the trap sends nothing');
console.log('unknown report 404, bad answer 400, other site and scripts 403, trap: silent');

// 7. A bad email address on a fresh report is sent back to fix; the rate limit stops a flood from one connection.
const id2 = 'd'.repeat(32);
await env.BLOBS.put('tools/website-check/kept/' + id2 + '.json', JSON.stringify({ id: id2, domain: 'kept.co.uk' }));
const bad = await toolFeedback(new Request('http://localhost/tools/feedback', { method: 'POST', headers: { 'Content-Type': 'application/json', ...BROWSER, 'CF-Connecting-IP': '198.51.100.9' }, body: JSON.stringify({ tool: 'website-check', report: id2, step: 'details', useful: 'no', email: 'not an email' }) }), env);
assert.equal(bad.status, 400); assert.equal((await bad.json()).field, 'email');
let last;
for (let i = 0; i < 13; i++) {
  last = await toolFeedback(new Request('http://localhost/tools/feedback', { method: 'POST', headers: { 'Content-Type': 'application/json', ...BROWSER, 'CF-Connecting-IP': '198.51.100.10' }, body: JSON.stringify({ tool: 'website-check', report: id2, step: 'choice', useful: 'no' }) }), env);
}
assert.equal(last.status, 429);
assert.equal((await last.json()).error, 'This connection has reached today’s limit. Please try again tomorrow.');
console.log('bad email 400 (field: email), 13th request in a day from one connection 429');

// 8. A tick with no name: the email says so and the footer has no card line when there is no card.
const { feedbackEmail } = await import('../src/tool-feedback.js');
const m2 = feedbackEmail({ tool: 'google-ads-check', report: 'e'.repeat(32), useful: 'no', comment: 'Wanted more on Shopping.', name: '', email: '', quote: true }, { reportName: 'Example Ltd', cardId: null, saved: false, at: '2026-12-04T19:31:00Z' });
assert.equal(m2.subject, 'Feedback on the Google Ads Check: Example Ltd');
assert.ok(m2.text.includes('Quote: Ticked, but no name given') && m2.text.includes('What was missing?:') && m2.text.includes('Open the report: https://www.phillips-uk.com/google-ads-audit/r/'), m2.text);
assert.ok(m2.text.endsWith('Sent from the Google Ads Check report on 4 December 2026 at 19:31.') && !m2.text.includes('Lead card') && !m2.text.includes('Or press Reply'), m2.text);
const m3 = feedbackEmail({ tool: 'website-check', report: 'f'.repeat(32), useful: 'yes', comment: 'Test', name: 'Lewis', email: 'test@example.com', quote: false, preview: true }, { reportName: 'mine.co.uk', at: '2026-12-04T19:31:00Z' });
assert.ok(m3.subject.startsWith('Test: ') && m3.text.includes('Test: “Yes, it helped”') && m3.text.endsWith('A test from your own preview, so no Lead card.') && m3.text.includes('Quote: No'), m3.text);
console.log('tick with no name, no card, and Lewis\'s own test: the right lines');
console.log('All tool lead email and feedback tests passed.');

// "Keep this report" on the Google Ads Check (1 Dec 2026): the report says whether the visitor can save it, and
// /account/save keeps a Google Ads report past its 30 days. Stubbed R2 and D1: no network, no credentials.
// Run: node --import ./cloudflare/test/html-loader.mjs cloudflare/test/ads-keep.test.mjs
import assert from 'node:assert/strict';
import { adsCheck, keepAdsReport } from '../src/google-ads-check.js';
import { accounts } from '../src/accounts.js';
import { keepWebsiteReport } from '../src/website-check.js';
import { TOOLS_PUBLIC } from '../src/tools-gate.js';

function bucket() {
  const m = new Map();
  return {
    m,
    async get(k) { const v = m.get(k); return v ? { json: async () => JSON.parse(v), text: async () => v } : null; },
    async put(k, body) { m.set(k, String(body)); return {}; },
    async list({ prefix }) { return { objects: [...m.keys()].filter(k => k.startsWith(prefix)).map(key => ({ key })), truncated: false }; },
    async delete(keys) { [].concat(keys).forEach(k => m.delete(k)); },
  };
}

// Just enough D1 for accounts.js: the accounts row and the kept checks.
function d1() {
  const accts = new Map([['acc1', { id: 'acc1', email: 'tester@example.test', name: null, created_at: '2026-11-22T00:00:00Z', emails_ok: 0 }]]);
  const checks = [];
  return {
    checks,
    prepare(sql) {
      let args = [];
      const st = {
        bind(...a) { args = a; return st; },
        async first() {
          if (/FROM accounts WHERE id = \?/.test(sql)) return accts.get(args[0]) || null;
          if (/FROM checks WHERE account_id = \? AND id = \?/.test(sql)) return checks.find(c => c.account_id === args[0] && c.id === args[1]) ? { k: 1 } : null;
          throw new Error('unexpected first(): ' + sql);
        },
        async run() {
          if (/INSERT OR REPLACE INTO checks/.test(sql)) {
            const [id, account_id, tool, domain, model, checked_at, scores, fixes] = args;
            const i = checks.findIndex(c => c.id === id); if (i !== -1) checks.splice(i, 1);
            checks.push({ id, account_id, tool, domain, model, checked_at, scores, fixes });
            return {};
          }
          throw new Error('unexpected run(): ' + sql);
        },
        async all() { return { results: checks.filter(c => c.account_id === args[0]) }; },
      };
      return st;
    },
  };
}

const env = { BLOBS: bucket(), ACCOUNTS_DB: d1(), WORKER_SECRET: 'x', ADMIN_SESSION_KEY: 'test-key' };
TOOLS_PUBLIC['google-ads-check'] = true;

// The account cookie, signed as accounts.js signs it
const b64url = bytes => Buffer.from(bytes).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function acctCookie(id) {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.WORKER_SECRET + '|accounts'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = b64url(new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(`${id}.${exp}`))));
  return `ph_acct=${id}.${exp}.${sig}`;
}

const ID = 'a'.repeat(32);
const report = { id: ID, checkedAt: new Date().toISOString(), customerId: '1234567890', accountName: 'Ely Plumbing', currency: 'GBP', facts: {}, strengths: [], weaknesses: [{ id: 'w1', title: 'One fix', priority: 'high' }], quote: null };
await env.BLOBS.put('tools/google-ads-check/reports/' + ID + '.json', JSON.stringify(report));

async function open(cookie) {
  const url = new URL('https://www.phillips-uk.com/tools/google-ads-check/report/' + ID);
  const res = await adsCheck(new Request(url, { headers: cookie ? { Cookie: cookie } : {} }), url, env);
  return { status: res.status, body: await res.json() };
}
async function save(cookie, body) {
  const url = new URL('https://www.phillips-uk.com/account/save');
  const res = await accounts(new Request(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://www.phillips-uk.com', Cookie: cookie }, body: JSON.stringify(body) }), url, env, { keepWebsiteReport, keepAdsReport });
  return { status: res.status, body: await res.json() };
}

// 1. A visitor while accounts are private: no account state, so the page keeps the Save button hidden
let r = await open();
assert.equal(r.status, 200);
assert.equal(r.body.account, null, 'accounts off for this visitor: no Save button');

// 2. Signed in: the report can be saved, and is not saved yet
const cookie = await acctCookie('acc1');
r = await open(cookie);
assert.deepEqual(r.body.account, { signedIn: true, saved: false });

// 3. Saving it keeps a copy outside the 30-day clean-up and lists it on the account page as a Google Ads check
let s = await save(cookie, { id: ID, tool: 'ads' });
assert.equal(s.status, 200, JSON.stringify(s.body));
assert.ok(env.BLOBS.m.has('tools/google-ads-check/kept/' + ID + '.json'), 'kept copy written');
const row = env.ACCOUNTS_DB.checks.find(c => c.id === ID);
assert.equal(row.tool, 'ads'); assert.equal(row.domain, 'Ely Plumbing'); assert.equal(row.fixes, 1);
r = await open(cookie);
assert.deepEqual(r.body.account, { signedIn: true, saved: true }, 'the page now shows "See your checks"');

// 4. After 30 days the report link still opens from the kept copy
await env.BLOBS.delete('tools/google-ads-check/reports/' + ID + '.json');
r = await open(cookie);
assert.equal(r.status, 200); assert.equal(r.body.report.accountName, 'Ely Plumbing');

// 5. Without tool "ads" the save looks for a Website Check report, so a Google Ads id isn't found there
s = await save(cookie, { id: 'b'.repeat(32) });
assert.equal(s.status, 404);
// and a bad id or no sign-in is refused
assert.equal((await save(cookie, { id: 'nope', tool: 'ads' })).status, 400);
const anon = await accounts(new Request('https://www.phillips-uk.com/account/save', { method: 'POST', headers: { Origin: 'https://www.phillips-uk.com', Cookie: cookie.replace(/\.[^.]+$/, '.bad') }, body: '{}' }), new URL('https://www.phillips-uk.com/account/save'), env, { keepWebsiteReport, keepAdsReport });
assert.equal(anon.status, 404, 'a bad cookie is a visitor, and accounts are private');

console.log('All Google Ads keep-report tests passed.');

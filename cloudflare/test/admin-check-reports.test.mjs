// /admin#site reports list (admin.js checkReports). Run: node --import ./cloudflare/test/html-loader.mjs cloudflare/test/admin-check-reports.test.mjs
import assert from 'node:assert/strict';
import { checkReports } from '../src/admin.js';

const id = n => String(n).repeat(32).slice(0, 32);
const now = Date.now(), day = 86400000;
const store = new Map();
const add = (key, uploaded, body, meta) => store.set(key, { key, uploaded: new Date(uploaded), body, customMetadata: meta });
// New-style ads report with metadata, a kept copy of it, an old-style ads report without, a website report without, an old one, a stray key
add(`tools/google-ads-check/reports/${id('a')}.json`, now - 1 * day, { accountName: 'Never read' }, { name: 'T and T', preview: '1', fixes: '7' });
add(`tools/google-ads-check/kept/${id('a')}.json`, now - 1 * day, {}, { name: 'T and T', preview: '1', fixes: '7' });
add(`tools/google-ads-check/reports/${id('b')}.json`, now - 3 * day, { accountName: 'Old Ads', preview: false, weaknesses: [1, 2], checkedAt: new Date(now - 3 * day).toISOString() }, { name: 'Old Ads' });
add(`tools/website-check/reports/${id('c')}.json`, now - 2 * day, { domain: 'example.co.uk', preview: false, weaknesses: [1] });
add(`tools/website-check/kept/${id('d')}.json`, now - 60 * day, { domain: 'kept.example', weaknesses: [] });
add('tools/website-check/reports/not-a-report.json', now, {});

const env = { BLOBS: {
  async list({ prefix, cursor }) {
    const all = [...store.values()].filter(o => o.key.startsWith(prefix));
    const start = cursor ? Number(cursor) : 0;
    const page = all.slice(start, start + 2);
    return { objects: page.map(({ key, uploaded, customMetadata }) => ({ key, uploaded, customMetadata })), truncated: start + 2 < all.length, cursor: String(start + 2) };
  },
  async get(key) { const o = store.get(key); if (key.includes(id('a'))) throw new Error('should not open a report with metadata'); return o ? { json: async () => o.body } : null; },
} };

const out = await checkReports(env);
assert.deepEqual(out.reports.map(r => r.id), [id('a'), id('c'), id('b'), id('d')], 'newest first, one row per report, stray key skipped');
const [a, c, b, d] = out.reports;
assert.equal(a.tool, 'ads'); assert.equal(a.name, 'T and T'); assert.equal(a.preview, true); assert.equal(a.fixes, 7); assert.equal(a.kept, true);
assert.equal(a.url, `/google-ads-audit/r/${id('a')}`);
assert.equal(c.tool, 'web'); assert.equal(c.name, 'example.co.uk'); assert.equal(c.fixes, 1); assert.equal(c.url, `/website-check/r/${id('c')}`);
assert.equal(b.name, 'Old Ads'); assert.equal(b.fixes, 2); assert.equal(b.preview, false);
assert.equal(d.kept, true); assert.equal(d.fixes, 0);
assert.equal(out.last7, 3); assert.equal(out.last30, 3);
console.log('admin-check-reports: ok');

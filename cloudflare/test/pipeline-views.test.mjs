// The Prospects table and timeline parts (pipeline.js, 18 Dec 2026) against a made-up R2: owner names, a start and due date
// on each card, and custom fields (text, number, date, choice) with the board's field list. Also checks that no deal is
// lost by these edits. No network.
// Run: node --import ./cloudflare/test/html-loader.mjs cloudflare/test/pipeline-views.test.mjs
import assert from 'node:assert/strict';
import { deals } from '../src/pipeline.js';

function bucket(init = {}) {
  const m = new Map();
  for (const [k, v] of Object.entries(init)) m.set(k, { body: v, etag: 'e0', uploaded: new Date() });
  return {
    m,
    async get(k) { const v = m.get(k); return v ? { etag: v.etag, json: async () => JSON.parse(v.body), text: async () => v.body } : null; },
    async put(k, body, o = {}) {
      if (o.onlyIf && o.onlyIf.etagMatches && (!m.has(k) || m.get(k).etag !== o.onlyIf.etagMatches)) return null;
      const etag = Math.random().toString(36).slice(2);
      m.set(k, { body: String(body), uploaded: new Date(), etag });
      return { etag };
    },
    async list({ prefix }) { return { objects: [...m.keys()].filter(k => k.startsWith(prefix)).map(key => ({ key })), truncated: false }; },
    async delete(keys) { [].concat(keys).forEach(k => m.delete(k)); },
  };
}

const env = { BLOBS: bucket() };
const invite = async () => null;
async function call(path, body, method = 'POST') {
  const res = await deals(new Request('http://localhost' + path, method === 'POST' ? { method, body: JSON.stringify(body || {}) } : { method }), path, env, {}, invite, 'owner@example.com');
  return { status: res.status, body: await res.json() };
}
const saved = () => JSON.parse(env.BLOBS.m.get('admin/pipeline.json').body);

// 1. owners: a list kept on the board, blank and repeated names dropped (case-insensitive), returned with the board
let r = await call('/admin/api/deals/owners', { owners: ['Lewis Phillips', ' lewis phillips ', '', 'Sam'] });
assert.equal(r.status, 200);
assert.deepEqual(r.body.owners, ['Lewis Phillips', 'Sam']);
r = await call('/admin/api/deals', null, 'GET');
assert.deepEqual(r.body.owners, ['Lewis Phillips', 'Sam']);
console.log('owners: kept on the board, duplicates dropped');

// 2. custom fields: each kind, checked; a board with none keeps working
r = await call('/admin/api/deals/fields', { fields: [
  { name: 'Source of lead', type: 'text' },
  { name: 'Budget', type: 'number' },
  { name: 'Decision by', type: 'date' },
  { name: 'Size', type: 'choice', options: ['Small', 'Medium', 'Small', ''] },
  { name: '  ', type: 'text' },
] });
assert.equal(r.status, 400, 'a field with no name is refused');
r = await call('/admin/api/deals/fields', { fields: [
  { name: 'Source of lead', type: 'text' },
  { name: 'Budget', type: 'number' },
  { name: 'Decision by', type: 'date' },
  { name: 'Size', type: 'choice', options: ['Small', 'Medium', 'Small', ''] },
  { name: 'Bogus', type: 'nope' },
] });
assert.equal(r.status, 200);
const [src, budget, decide, size, bogus] = r.body.customFields;
assert.match(src.id, /^x[a-f0-9]{6}$/);
assert.equal(bogus.type, 'text', 'an unknown type falls back to text');
assert.deepEqual(size.options, ['Small', 'Medium']);
assert.deepEqual(budget.options, []);
console.log('fields: each type kept, options de-duplicated, bad type falls back to text');

// 3. a card with a start and due date and custom values; values of the wrong kind are refused or dropped
r = await call('/admin/api/deals', { name: 'Example Cafe Ltd', stage: 'Lead', owner: 'Sam', startDate: '2026-12-21', dueDate: '2026-12-28',
  custom: { [src.id]: 'Referral', [budget.id]: '1250.456', [decide.id]: '2027-01-10', [size.id]: 'Medium' } });
assert.equal(r.status, 201);
const cafe = r.body.id;
assert.equal(r.body.owner, 'Sam');
assert.equal(r.body.startDate, '2026-12-21');
assert.equal(r.body.dueDate, '2026-12-28');
assert.deepEqual(r.body.custom, { [src.id]: 'Referral', [budget.id]: 1250.46, [decide.id]: '2027-01-10', [size.id]: 'Medium' });
r = await call('/admin/api/deals', { name: 'Example Shop Ltd', stage: 'Talking', custom: { [size.id]: 'Huge', [src.id]: '  ' } });
assert.equal(r.status, 201);
assert.deepEqual(r.body.custom, {}, 'an option not on the list and an empty text are left out');
const shop = r.body.id;
r = await call('/admin/api/deals/' + shop, { custom: { [budget.id]: 'lots' } });
assert.equal(r.status, 400, 'a number field refuses words');
r = await call('/admin/api/deals/' + shop, { custom: { [decide.id]: '10/01/2027' } });
assert.equal(r.status, 400, 'a date field refuses other formats');
r = await call('/admin/api/deals/' + shop, { custom: { [src.id]: 'Website', [budget.id]: '800' } });
assert.equal(r.status, 200);
assert.deepEqual(r.body.custom, { [src.id]: 'Website', [budget.id]: 800 });
console.log('cards: owner, dates and custom values saved; wrong kinds refused or dropped');

// 4. dates: a due date before the start is refused, on create and on edit; a bad date is refused
r = await call('/admin/api/deals', { name: 'Example Late Ltd', stage: 'Lead', startDate: '2026-12-30', dueDate: '2026-12-01' });
assert.equal(r.status, 400);
assert.equal(r.body.error, 'Set the due date on or after the start date.');
r = await call('/admin/api/deals/' + cafe, { dueDate: '2026-12-01' });
assert.equal(r.status, 400, 'moving the due date before the start is refused');
r = await call('/admin/api/deals/' + cafe, { startDate: '2026-12-31' });
assert.equal(r.status, 400, 'moving the start after the due date is refused');
r = await call('/admin/api/deals/' + cafe, { startDate: '31/12/2026' });
assert.equal(r.status, 400);
r = await call('/admin/api/deals/' + cafe, { startDate: '', dueDate: '' });
assert.equal(r.status, 200);
assert.equal(r.body.startDate, '');
console.log('dates: order checked on create and edit; a bad date is refused; a date can be cleared');

// 5. changing a choice's options clears a card value no longer on the list; removing a field takes its values off every card
r = await call('/admin/api/deals/' + cafe, { custom: { [size.id]: 'Medium', [src.id]: 'Referral' } });
assert.equal(r.status, 200);
const sizeOnly = [{ ...size, options: ['Small', 'Large'] }, budget, decide, src];
r = await call('/admin/api/deals/fields', { fields: sizeOnly });
assert.equal(r.status, 200);
assert.equal(saved().deals.find(d => d.id === cafe).custom[size.id], undefined, 'Medium is no longer an option, so it is cleared');
assert.equal(saved().deals.find(d => d.id === cafe).custom[src.id], 'Referral', 'text values stay');
r = await call('/admin/api/deals/fields', { fields: [budget, decide, src] });
assert.equal(r.status, 200);
for (const d of saved().deals) assert.equal(d.custom[size.id], undefined, 'a removed field is off every card');
assert.equal(r.body.customFields.some(f => f.id === size.id), false);
console.log('fields: an option change clears a stale value; a removed field is off every card');

// 6. no deal is lost: every card made stays, with its id, through all of the above
const ids = saved().deals.map(d => d.id);
assert.ok(ids.includes(cafe) && ids.includes(shop));
assert.equal(new Set(ids).size, ids.length);
assert.equal(ids.length, 2);
r = await call('/admin/api/deals', null, 'GET');
assert.equal(r.body.deals.length, 2, 'the board shows every card');
console.log('funnel: both cards kept through every edit');

console.log('pipeline-views: all tests passed');

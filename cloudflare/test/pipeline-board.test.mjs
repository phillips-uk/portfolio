// The Prospects board's Trello-style parts (cloudflare/src/pipeline.js, 5 Dec 2026) against a made-up R2: shared labels,
// labels and a checklist on a card, "next step done", archive and restore, delete for good only once archived, and a
// note-linked card that can only be archived. No network.
// Run: node cloudflare/test/pipeline-board.test.mjs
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

const NOTE_KEY = '0123456789abcdef';
const env = {
  BLOBS: bucket({
    'admin/clients-index.json': JSON.stringify({ syncedAt: '2026-12-01T09:00:00.000Z', prospects: [
      { key: NOTE_KEY, doc: NOTE_KEY, title: 'Example Note Ltd', updated: '2026-11-20T09:00:00.000Z', fields: { name: 'Example Note Ltd', stage: 'Talking', nextStep: 'Call them' } },
    ] }),
  }),
};
const invite = async () => null;
async function call(path, body, method = 'POST') {
  const res = await deals(new Request('http://localhost' + path, method === 'POST' ? { method, body: JSON.stringify(body || {}) } : { method }), path, env, {}, invite, 'owner@example.com');
  return { status: res.status, body: await res.json() };
}
const saved = () => JSON.parse(env.BLOBS.m.get('admin/pipeline.json').body);

// 1. labels belong to the board: add, refuse a duplicate name, rename, and the list comes back with the cards
let r = await call('/admin/api/deals/labels', { name: 'Referral' });
assert.equal(r.status, 201);
const referral = r.body.label.id;
assert.match(referral, /^l[a-f0-9]{8}$/);
r = await call('/admin/api/deals/labels', { name: '  referral ' });
assert.equal(r.status, 400);
assert.equal(r.body.error, '"referral" already exists. Try another name.');
r = await call('/admin/api/deals/labels', { name: 'Agency' });
const agency = r.body.label.id;
r = await call('/admin/api/deals/labels/' + agency, { name: 'Agency work' });
assert.equal(r.status, 200);
assert.deepEqual(r.body.labels.map(l => l.name), ['Referral', 'Agency work']);
r = await call('/admin/api/deals', null, 'GET');
assert.deepEqual(r.body.labels.map(l => l.id), [referral, agency]);
console.log('labels: added, duplicate refused, renamed, listed with the board');

// 2. a card: labels (unknown ids dropped), a checklist (empty items dropped), next step done records it and clears both
r = await call('/admin/api/deals', { name: 'Example Cafe Ltd', stage: 'Lead', nextStep: 'Call back', nextDate: '2026-12-09' });
assert.equal(r.status, 201);
const cafe = r.body.id;
r = await call('/admin/api/deals/' + cafe, { labels: [agency, 'l00000000', referral, agency], checklist: [{ text: 'Send the rate card', done: true }, { text: '  ' }, { id: 'kabc123', text: 'Book the call' }] });
assert.equal(r.status, 200);
assert.deepEqual(r.body.labels, [referral, agency], 'board order, each once, only labels that exist');
assert.deepEqual(r.body.checklist.map(k => [k.text, k.done]), [['Send the rate card', true], ['Book the call', false]]);
assert.equal(r.body.checklist[1].id, 'kabc123');
assert.match(r.body.checklist[0].id, /^k[a-f0-9]{6}$/);
r = await call('/admin/api/deals/' + cafe, { doneStep: true });
assert.equal(r.body.nextStep, ''); assert.equal(r.body.nextDate, '');
const done = r.body.history.find(h => h.done);
assert.equal(done.done, 'Call back');
r = await call('/admin/api/deals/' + cafe, { doneStep: true });
assert.equal(r.status, 400, 'nothing left to mark done');
console.log('card: labels and checklist cleaned, next step done kept in the record');

// 3. deleting a label takes it off every card; the card stays
r = await call('/admin/api/deals/labels/' + agency + '/delete');
assert.deepEqual(r.body.labels.map(l => l.id), [referral]);
assert.deepEqual(saved().deals.find(d => d.id === cafe).labels, [referral]);
console.log('label deleted: off the board and the card');

// 4. archive: only an archived card can be deleted for good; restore clears it
r = await call('/admin/api/deals/' + cafe + '/delete');
assert.equal(r.status, 400, 'not archived yet');
r = await call('/admin/api/deals/' + cafe, { archived: true });
assert.match(r.body.archivedAt, /^\d{4}-\d{2}-\d{2}T/);
r = await call('/admin/api/deals/' + cafe, { archived: false });
assert.equal(r.body.archivedAt, '');
await call('/admin/api/deals/' + cafe, { archived: true });
r = await call('/admin/api/deals/' + cafe + '/delete');
assert.equal(r.status, 200);
assert.equal(saved().deals.some(d => d.id === cafe), false);
console.log('archive: restore works, delete for good only once archived');

// 5. a note-linked card: archiving saves it with archivedAt, and it can never be deleted here
r = await call('/admin/api/deals/n_' + NOTE_KEY, { archived: true });
assert.equal(r.status, 200);
const noteCard = r.body;
assert.ok(noteCard.archivedAt && noteCard.note && noteCard.note.key === NOTE_KEY);
assert.equal(noteCard.nextStep, 'Call them', 'note fields unchanged');
r = await call('/admin/api/deals/' + noteCard.id + '/delete');
assert.equal(r.status, 400);
assert.equal(r.body.error, 'Linked to an Obsidian note, so it can only be archived.');
r = await call('/admin/api/deals/' + noteCard.id, { doneStep: true });
assert.equal(r.body.nextStep, '');
assert.ok(saved().deals.find(d => d.id === noteCard.id).at.nextStep, 'clearing the step is stamped, so the note follows');
console.log('note card: archived, delete refused, done step stamped for the sync');

console.log('pipeline-board: all tests passed');

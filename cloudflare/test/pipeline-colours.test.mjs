// Colour coding on the Prospects board (pipeline.js, Lewis 20 Dec 2026): a label, a card and a stage can each carry one
// of eight colours; anything else is refused with "Choose a colour." No network.
// Run: node --import ./cloudflare/test/html-loader.mjs cloudflare/test/pipeline-colours.test.mjs
import assert from 'node:assert/strict';
import { deals, COLOURS } from '../src/pipeline.js';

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
    async list({ prefix }) { return { objects: [...m.keys()].filter(k => k.startsWith(prefix)).map(key => ({ key })), truncated: false }; },
    async delete(keys) { [].concat(keys).forEach(k => m.delete(k)); },
  };
}
const env = { BLOBS: bucket() };
async function call(path, body, method = 'POST') {
  const res = await deals(new Request('http://localhost' + path, method === 'POST' ? { method, body: JSON.stringify(body || {}) } : { method }), path, env, {}, async () => null, 'owner@example.com');
  return { status: res.status, body: await res.json() };
}

assert.deepEqual(COLOURS, ['green', 'teal', 'blue', 'purple', 'pink', 'red', 'orange', 'grey']);

// labels: made with a colour, recoloured, cleared, renamed without losing the colour; a bad colour is refused
let r = await call('/admin/api/deals/labels', { name: 'SEO', colour: 'green' });
assert.equal(r.status, 201); assert.equal(r.body.label.colour, 'green');
const seo = r.body.label.id;
r = await call('/admin/api/deals/labels', { name: 'PPC' });
assert.equal(r.status, 201); assert.equal(r.body.label.colour, undefined);
const ppc = r.body.label.id;
r = await call('/admin/api/deals/labels/' + ppc, { colour: 'blue' });
assert.equal(r.status, 200); assert.equal(r.body.label.colour, 'blue'); assert.equal(r.body.label.name, 'PPC');
r = await call('/admin/api/deals/labels/' + seo, { name: 'Search' });
assert.equal(r.body.label.name, 'Search'); assert.equal(r.body.label.colour, 'green');
r = await call('/admin/api/deals/labels/' + ppc, { colour: '' });
assert.equal(r.body.label.colour, undefined);
r = await call('/admin/api/deals/labels/' + ppc, { colour: '#ff0000' });
assert.equal(r.status, 400); assert.equal(r.body.error, 'Choose a colour.');
r = await call('/admin/api/deals/labels', { name: 'Bad', colour: 'gold' });
assert.equal(r.status, 400); assert.equal(r.body.error, 'Choose a colour.');
console.log('labels: colour set, kept on rename, cleared, bad colour refused');

// cards: own colour set and cleared; a bad colour leaves the card as it was
r = await call('/admin/api/deals', { name: 'Example Cafe', stage: 'Lead' });
assert.equal(r.status, 201);
const id = r.body.id;
r = await call('/admin/api/deals/' + id, { colour: 'orange' });
assert.equal(r.status, 200); assert.equal(r.body.colour, 'orange');
r = await call('/admin/api/deals/' + id, { colour: 'orange-ish' });
assert.equal(r.status, 400); assert.equal(r.body.error, 'Choose a colour.');
r = await call('/admin/api/deals', null, 'GET');
assert.equal(r.body.deals.find(d => d.id === id).colour, 'orange');
r = await call('/admin/api/deals/' + id, { colour: '' });
assert.equal(r.body.colour, '');
console.log('cards: own colour set and cleared, bad colour refused');

// stages: a colour per stage, only for the board's stages, returned with the board
r = await call('/admin/api/deals/stage-colour', { stage: 'Lead', colour: 'teal' });
assert.equal(r.status, 200); assert.deepEqual(r.body.stageColours, { Lead: 'teal' });
r = await call('/admin/api/deals/stage-colour', { stage: 'Nowhere', colour: 'teal' });
assert.equal(r.status, 400);
r = await call('/admin/api/deals/stage-colour', { stage: 'Lead', colour: 'mauve' });
assert.equal(r.status, 400); assert.equal(r.body.error, 'Choose a colour.');
r = await call('/admin/api/deals', null, 'GET');
assert.deepEqual(r.body.stageColours, { Lead: 'teal' });
r = await call('/admin/api/deals/stage-colour', { stage: 'Lead', colour: '' });
assert.deepEqual(r.body.stageColours, {});
console.log('stages: colour per stage, unknown stage and bad colour refused');
console.log('pipeline-colours: all passed');

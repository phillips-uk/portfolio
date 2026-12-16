// Matching new leads to cards already on the Prospects board (pipeline.js addLead and foldMatches, 16 Dec 2026), against a
// made-up R2. No network. Run: node cloudflare/test/pipeline-matching.test.mjs
import assert from 'node:assert/strict';
import { addLead, foldMatches, deals } from '../src/pipeline.js';
import { stageOf, domainsIn } from '../src/pipeline-core.mjs';

function bucket(init = {}) {
  const m = new Map();
  for (const [k, v] of Object.entries(init)) m.set(k, { body: v, etag: 'e0' });
  return {
    m,
    async get(k) { const v = m.get(k); return v ? { etag: v.etag, json: async () => JSON.parse(v.body), text: async () => v.body } : null; },
    async put(k, body, o = {}) {
      if (o.onlyIf && o.onlyIf.etagMatches && (!m.has(k) || m.get(k).etag !== o.onlyIf.etagMatches)) return null;
      const etag = Math.random().toString(36).slice(2);
      m.set(k, { body: String(body), etag });
      return { etag };
    },
    async list({ prefix }) { return { objects: [...m.keys()].filter(k => k.startsWith(prefix)).map(key => ({ key })), truncated: false }; },
    async delete(keys) { [].concat(keys).forEach(k => m.delete(k)); },
  };
}

const NOTE_KEY = 'aaaaaaaaaaaaaaaa';
const old = (name, website, createdAt) => ({ id: 'd_' + name.replace(/\W/g, ''), noteKey: null, name, contact: 'Anonymous', email: '', website,
  source: 'Website Check', stage: 'Lead', nextStep: 'Wait for them to get in touch', about: `Free Website Check on ${name}`, values: [],
  createdAt, updatedAt: createdAt, at: {}, history: [], comments: [{ id: 'c1', at: createdAt, by: 'Website', text: 'Useful report' }] });
const env = {
  BLOBS: bucket({
    'admin/clients-index.json': JSON.stringify({ syncedAt: '2026-12-16T09:00:00.000Z', prospects: [
      { key: NOTE_KEY, doc: NOTE_KEY, title: 'Auction house, via Agency', updated: '2026-12-16',
        sites: 'auctionhouse.example (Google Ads), sellstamps.example and sellcoins.example (SEO)',
        fields: { name: 'Auction house', stage: "Proposal ready for Lewis's review", contact: 'Tom (Agency)', email: 'hello@agency.example', website: 'auctionhouse.example' } },
    ] }),
    'admin/pipeline.json': JSON.stringify({ deals: [
      old('sellstamps.example', 'https://sellstamps.example/', '2026-12-10T10:00:00.000Z'),
      old('sellcoins.example', 'sellcoins.example', '2026-12-11T10:00:00.000Z'),
      old('unrelated.example', 'unrelated.example', '2026-12-12T10:00:00.000Z'),
    ] }),
  }),
};
const saved = () => JSON.parse(env.BLOBS.m.get('admin/pipeline.json').body);
const board = async () => JSON.parse(await (await deals(new Request('http://x/admin/api/deals'), '/admin/api/deals', env, {}, async () => null, 'o')).text()).deals;

// 1. loose stages land on the nearest column; domains ignore free mail, files and Lewis's own
assert.equal(stageOf("Proposal ready for Lewis's review"), 'Proposal drafted');
assert.equal(stageOf('Proposal sent to Tom'), 'Proposal sent');
assert.equal(stageOf('nonsense'), 'Lead');
assert.deepEqual([...domainsIn('x@gmail.com www.Foo.co.uk Proposal.pdf https://www.phillips-uk.com/r/1')], ['foo.co.uk']);

// 2. the morning pass folds the old site cards into the note card, archives them, and leaves the unrelated one
const folded = await foldMatches(env);
assert.equal(folded.length, 2);
let cards = await board();
const note = cards.find(d => d.noteKey === NOTE_KEY);
assert.equal(note.stage, 'Proposal drafted');
assert.equal(note.contact, 'Tom (Agency)', 'Lewis\'s contact stays');
assert.equal(note.comments.length, 2);
assert.match(note.comments[0].text, /sellstamps\.example[\s\S]*Useful report[\s\S]*Original card from 10 December 2026 is now archived and can be restored\./);
assert.match(saved().deals.find(d => d.name === 'sellstamps.example').comments.at(-1).text, /^Added to Auction house\. This card is archived and can be restored\.$/);
assert.ok(saved().deals.find(d => d.name === 'sellstamps.example').archivedAt);
assert.ok(!saved().deals.find(d => d.name === 'unrelated.example').archivedAt);
assert.deepEqual(await foldMatches(env), [], 'a second pass changes nothing');

// 3. a new free check on one of the note's sites joins the note card, not a new card
const before = saved().deals.length;
const joined = await addLead(env, { name: 'auctionhouse.example', contact: 'Anonymous', website: 'https://www.auctionhouse.example', source: 'Google Ads Check', about: 'Free Google Ads Check' });
assert.equal(joined.matched, true);
assert.equal(joined.stage, 'Proposal drafted');
assert.equal(joined.id, note.id);
assert.equal(saved().deals.length, before);
cards = await board();
assert.equal(cards.find(d => d.id === note.id).comments.length, 3);

// 4. a contact-form question from the same company email domain joins it too; a gmail question does not match anything
assert.equal((await addLead(env, { name: 'Tom', contact: 'Tom', email: 'tom@agency.example', source: 'Website form', about: 'Any news?' })).matched, true);
const fresh = await addLead(env, { name: 'Someone', contact: 'Someone', email: 'someone@gmail.com', source: 'Website form', about: 'Hello' });
assert.ok(!fresh.matched);
assert.equal(saved().deals.length, before + 1);

// 5. a repeat free check on the unrelated site joins its earlier card
assert.equal((await addLead(env, { name: 'unrelated.example', website: 'unrelated.example', source: 'Website Check', about: 'Again' })).id, 'd_unrelatedexample');

// 6. the emails say where a matched lead went (Copy Desk ui-lead-matched-card M01 to M06); a new card keeps the approved lines
const { leadEmail } = await import('../src/tool-leads.js');
const { enquiryEmail } = await import('../src/enquiry.js');
const lead = { tool: 'website-check', name: 'a.example', checked: 'https://a.example', issues: 3, high: 1, reportUrl: 'https://www.phillips-uk.com/website-check/r/abcdef12', at: '2026-12-16T10:00:00Z' };
const joinedLead = leadEmail(lead, { cardId: 'd_1', joined: { name: 'Auction house', stage: 'Proposal sent' } }).text;
assert.match(joinedLead, /Card[\s\S]{0,10}Auction house \(Proposal sent\)/);
assert.match(joinedLead, /Open the card/);
assert.match(joinedLead, /Added to Auction house as a comment\. No new card was created\./);
assert.doesNotMatch(joinedLead, /Prospects, Lead|Open the Lead card/);
const newLead = leadEmail(lead, { cardId: 'd_1' }).text;
assert.match(newLead, /Also saved on the board under Prospects, Lead\./);
assert.match(newLead, /Open the Lead card/);
const q = { name: 'Tom Example', email: 'tom@agency.example', business: '', message: 'Hi', page: '/' };
const joinedQ = enquiryEmail(q, { cardId: 'd_1', at: new Date(), joined: { name: 'Auction house', stage: 'Proposal sent' } }).text;
assert.match(joinedQ, /Auction house \(Proposal sent\)/);
assert.match(joinedQ, /Added to Auction house as a comment\. No new card was created\./);
assert.match(enquiryEmail(q, { cardId: 'd_1', at: new Date() }).text, /Also saved on the board under Prospects, Lead\./);

console.log('pipeline-matching: all passed');

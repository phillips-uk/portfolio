// usageByWeek (admin tool usage per week) with the clock pinned to the edges of a London Monday, winter and summer.
// Until 23 Dec 2026 the current week went missing on Monday mornings (before 12:00 UTC); found by npm run test:future.
// Run: node --import ./cloudflare/test/html-loader.mjs --test cloudflare/test/usage-by-week.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { usageByWeek, weekOf } from '../src/tool-leads.js';
import { londonDay } from '../src/tools-gate.js';

const RealDate = Date;
function pinClock(iso) {
  const at = RealDate.parse(iso);
  globalThis.Date = class extends RealDate {
    constructor(...a) { if (a.length === 0) super(at); else super(...a); }
    static now() { return at; }
  };
}

function bucket(days) {
  const m = new Map(days.map(day => ['admin/tool-usage/' + day + '.json',
    JSON.stringify({ cards: 1, tools: { 'website-check': { completed: 1, reused: 0, failed: 0, blocked: {} } } })]));
  return {
    async get(k) { const v = m.get(k); return v ? { json: async () => JSON.parse(v) } : null; },
    async list({ prefix }) { return { objects: [...m.keys()].filter(k => k.startsWith(prefix)).map(key => ({ key })), truncated: false }; },
  };
}

const plusDays = (day, n) => { const d = new RealDate(day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

// [UTC instant, London day it is, the week (Monday) that should lead the table]
const CASES = [
  // Winter: London is UTC. Monday 11 Jan 2027.
  ['2027-01-10T23:59:00Z', '2027-01-10', '2027-01-04'], // Sunday 23:59 London: last week still
  ['2027-01-11T00:00:00Z', '2027-01-11', '2027-01-11'], // Monday 00:00 London
  ['2027-01-11T00:59:00Z', '2027-01-11', '2027-01-11'],
  ['2027-01-11T01:00:00Z', '2027-01-11', '2027-01-11'],
  ['2027-01-11T11:59:00Z', '2027-01-11', '2027-01-11'], // the old code dropped this week until 12:00 UTC
  ['2027-01-11T12:00:00Z', '2027-01-11', '2027-01-11'],
  // Summer: London is UTC+1. Monday 12 Jul 2027.
  ['2027-07-11T22:59:00Z', '2027-07-11', '2027-07-05'], // Sunday 23:59 London
  ['2027-07-11T23:00:00Z', '2027-07-12', '2027-07-12'], // Monday 00:00 London, still Sunday in UTC
  ['2027-07-11T23:59:00Z', '2027-07-12', '2027-07-12'],
  ['2027-07-12T00:00:00Z', '2027-07-12', '2027-07-12'], // Monday 01:00 London
  ['2027-07-12T10:59:00Z', '2027-07-12', '2027-07-12'],
  ['2027-07-12T12:00:00Z', '2027-07-12', '2027-07-12'],
];

for (const [iso, day, week] of CASES) {
  test(`usageByWeek at ${iso} (London ${day}) leads with the week of ${week}`, async (t) => {
    t.after(() => { globalThis.Date = RealDate; });
    pinClock(iso);
    assert.equal(londonDay(), day, 'the clock is pinned where the case says');
    // Usage today, and on every day of the last 13 weeks before today.
    const days = [day, ...Array.from({ length: 91 }, (_, i) => plusDays(day, -(i + 1)))];
    const weeks = await usageByWeek({ BLOBS: bucket(days) }, 8);
    globalThis.Date = RealDate;

    assert.equal(weeks[0].week, week, 'this week leads the table');
    // Every week from the one 8 weeks back to this one, Mondays 7 days apart, none missing.
    const oldest = weekOf(londonDay(new RealDate(RealDate.parse(iso) - 8 * 7 * 86400000)));
    const want = [];
    for (let w = week; w >= oldest; w = plusDays(w, -7)) want.push(w);
    assert.deepEqual(weeks.map(r => r.week), want);
    // This week counts the days so far (Monday to today); earlier weeks are whole weeks of 7 days.
    const soFar = Math.round((RealDate.parse(day) - RealDate.parse(week)) / 86400000) + 1;
    assert.equal(weeks[0].tools['website-check'].completed, soFar);
    assert.equal(weeks[0].cards, soFar);
    for (const r of weeks.slice(1)) assert.equal(r.tools['website-check'].completed, 7, r.week + ' is a whole week');
  });
}

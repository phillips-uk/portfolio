// The offer on a demo link (Lewis, 25 Dec 2026; vault 01_Phillips/04_Products/Demo bar and offers - flow.md). Set in
// /admin when the link is made, kept on the invite, and passed to the demo as x-ph-offer with every request. The demo's
// bar, buy page and payment all work from it. Once a client has opened the link the offer and its prices never change,
// so a countdown can't be restarted. Days are UK calendar days (YYYY-MM-DD), money is a number of pounds.
export const KINDS = ['none', 'features', 'build', 'custom'];
const MOST = 100000;   // the most the demo takes for any one price
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export const dayOf = iso => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
const isDay = d => DAY.test(String(d || '')) && !Number.isNaN(Date.parse(d + 'T12:00:00Z')) && new Date(d + 'T12:00:00Z').toISOString().slice(0, 10) === d;
const sayDay = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });

// "£1,040", "22.50" or 45 as a number of pounds with at most two decimals, or null
export function pounds(v) {
  const s = String(v == null ? '' : v).trim().replace(/^£\s*/, '').replace(/,(?=\d{3}(\D|$))/g, '');
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(s)) return null;
  return Math.round(Number(s) * 100) / 100;
}

export const lateDay = closes => `Choose ${sayDay(closes)} (the day the demo closes) or earlier`;

// The offer from the form, checked against the link's dates. Returns { offer } or { errors: [{ field, text }] }.
// closes and from are days; today is the day it is saved.
export function cleanOffer(raw, { closes, from, today }) {
  const o = raw && typeof raw === 'object' ? raw : {}, errors = [], bad = (field, text) => { errors.push({ field, text }); };
  const kind = KINDS.includes(o.kind) ? o.kind : null;
  if (!kind) return { errors: [{ field: 'kind', text: 'Choose the offer to show' }] };
  const out = { kind };
  const price = (field, text, min) => { const n = pounds(o[field]); if (n == null || n < min || n > MOST) bad(field, text); else out[field] = n; };
  if (kind === 'custom') {
    const words = String(o.wording || '').replace(/\s*\u2014\s*/g, ', ').replace(/\s+/g, ' ').trim().slice(0, 60);
    if (words) out.wording = words; else bad('wording', 'Enter the offer wording');
    price('offerBuild', 'Enter the offer build price', 0);
    price('offerMonthly', 'Enter the offer monthly price', 0.01);
    const m = Number(o.offerMonths);
    if (Number.isInteger(m) && m >= 1 && m <= 36) out.offerMonths = m; else bad('offerMonths', 'Enter a number of months between 1 and 36');
  }
  if (kind === 'features') { price('monthly', 'Enter the monthly price', 0.01); price('extras', 'Enter the normal price of the extras', 0.01); out.build = 0; }
  else {
    price('build', kind === 'none' ? 'Enter the build price' : 'Enter the normal build price', kind === 'build' ? 0.01 : 0);
    price('monthly', kind === 'custom' ? 'Enter the normal monthly price' : 'Enter the monthly price', 0.01);
  }
  // an offer is only an offer if it costs less than the normal price
  if (kind === 'custom' && !errors.length) {
    if (out.offerBuild > out.build) bad('offerBuild', 'Enter a price no higher than the normal build price');
    if (out.offerMonthly > out.monthly) bad('offerMonthly', 'Enter a price no higher than the normal monthly price');
    if (!errors.length && out.offerBuild === out.build && out.offerMonthly === out.monthly) bad('offerMonthly', 'Make at least one offer price lower than its normal price');
  }
  if (!isDay(closes)) bad('until', 'Choose the day the demo closes');
  if (kind !== 'none') {
    const first = from && from > today ? from : today;
    if (!isDay(o.lastDay)) bad('lastDay', 'Choose the last day of the offer');
    else if (isDay(closes) && o.lastDay > closes) bad('lastDay', lateDay(closes));
    else if (o.lastDay < first) bad('lastDay', `Choose ${sayDay(first)} or later`);
    else out.lastDay = o.lastDay;
  }
  return errors.length ? { errors } : { offer: out };
}

// What the demo is told: one line of plain ASCII, or null when the link carries no offer.
export function offerHeader(inv) {
  if (!inv || !inv.offer) return null;
  const told = { v: 1, ...inv.offer, ...(inv.expiresAt ? { closes: dayOf(inv.expiresAt) } : {}) };
  return JSON.stringify(told).replace(/[\u007f-\uffff]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
}

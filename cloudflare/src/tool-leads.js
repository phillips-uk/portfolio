// The free tools as leads (Lewis, 19 Nov 2026: "see who uses them"). Every completed visitor check becomes a Lead card in
// the /admin sales funnel (the same board the contact form feeds), and every start, finish and refusal is counted by day so
// /admin#site can show usage week by week. Lewis's own preview and demo runs make no card and aren't counted.
//
// Storage (R2 BLOBS):
//   admin/tool-usage/<YYYY-MM-DD>.json   { tools: { <tool>: { completed, reused, failed, blocked: { <reason>: n } } }, cards, emails }
//   admin/tool-leads/<reportId>.json     { cardId, tool, name, at }   which card a report made, so feedback on the report
//                                        (tool-feedback.js) lands on the same card
// Nothing here stores an IP address. The tools collect no contact details, so a card says "Anonymous" unless one is given.
//
// Since 4 Dec 2026 (Lewis: "Is there a way that i get an email when a lead comes in?") each new card is also emailed to
// contact@phillips-uk.com, in the branded layout the contact form uses, at most MAX_LEAD_EMAILS_PER_DAY a day so the
// tools can never use up Resend's free plan (100 a day, shared with the contact form and the Brief's sign-ups).
import { addLead } from './pipeline.js';
import { londonDay } from './tools-gate.js';
import { BRANDS, renderEnquiryEmail } from './enquiry-email.js';
import { sendToLewis } from './enquiry.js';

const USAGE = 'admin/tool-usage/';
export const TOOL_NAMES = { 'website-check': 'Website Check', 'google-ads-check': 'Google Ads Check' };
// A ceiling on cards a day across both tools, so a flood that gets past the other checks can't fill the board (2,000 cards).
const MAX_CARDS_PER_DAY = 60;
// Lead emails a day across both tools. After this the cards are still made; the last email says so.
export const MAX_LEAD_EMAILS_PER_DAY = 10;
const LEADS = 'admin/tool-leads/';
const SITE = 'https://www.phillips-uk.com';

const blank = () => ({ completed: 0, reused: 0, failed: 0, blocked: {} });

// One change to today's record, retried if another request saved in between. Also used by tool-feedback.js.
export async function bump(env, change) {
  if (!env.BLOBS) return null;
  const key = USAGE + londonDay() + '.json';
  for (let attempt = 0; attempt < 4; attempt++) {
    const obj = await env.BLOBS.get(key);
    let day = { tools: {}, cards: 0 };
    if (obj) { try { day = await obj.json(); } catch { /* start again */ } }
    day.tools = day.tools || {};
    const out = change(day);
    const ok = await env.BLOBS.put(key, JSON.stringify(day), {
      httpMetadata: { contentType: 'application/json' },
      ...(obj ? { onlyIf: { etagMatches: obj.etag } } : {}), // the day's first write has nothing to race against but itself
    });
    if (ok) return out;
  }
  return null;
}

// what: 'completed' | 'reused' | 'failed' | 'blocked' (with a reason: bot, turnstile, rate, origin, account, daily, ceiling)
export async function countUse(env, tool, what, reason) {
  try {
    await bump(env, day => {
      const t = day.tools[tool] = { ...blank(), ...(day.tools[tool] || {}) };
      if (what === 'blocked') t.blocked[reason || 'other'] = (t.blocked[reason || 'other'] || 0) + 1;
      else t[what] = (t[what] || 0) + 1;
    });
  } catch (err) { console.error('tool usage', err && err.message); }
}

const DATE = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'long', year: 'numeric' });
const TIME = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

// The Lead card for one completed check. lead: { tool, name, website, reportUrl, checked, issues, high, total, contact }
export function leadCard(lead) {
  const tool = TOOL_NAMES[lead.tool] || lead.tool;
  const c = lead.contact || {};
  const contactLine = c.email || c.name ? [c.name, c.email].filter(Boolean).join(', ') : 'Anonymous (the tool asks for none)';
  const about = [
    `Free ${tool} completed on ${DATE.format(new Date(lead.at || Date.now()))}.`,
    '',
    `Checked: ${lead.checked}`,
    `Issues found: ${lead.issues}${lead.high ? ` (${lead.high} to fix first)` : ''}`,
    lead.total ? `Price for every fix in the report: £${lead.total.toLocaleString('en-GB')}` : null,
    `Contact: ${contactLine}`,
    `Report: ${lead.reportUrl}`,
  ].filter(l => l !== null).join('\n');
  return {
    name: lead.name,
    contact: c.name || 'Anonymous',
    email: c.email || '',
    website: lead.website || '',
    source: tool,
    nextStep: c.email ? 'Reply by email' : 'Wait for them to get in touch',
    about,
  };
}

// The email to Lewis for one new card (the layout is Figma "Lead email" on 05 Templates · Phillips.). last: this is the
// day's last lead email, so it says later leads today are on the board only.
// joined: { name, stage } of the card on the board the lead was added to (Copy Desk ui-lead-matched-card M01 to M03), or null for a new card.
export function leadEmail(lead, { cardId, at, last, joined } = {}) {
  const tool = TOOL_NAMES[lead.tool] || lead.tool;
  const when = new Date(at || lead.at || Date.now());
  const c = lead.contact || {};
  const found = `${lead.issues} issue${lead.issues === 1 ? '' : 's'}` + (lead.high ? `, ${lead.high} to fix first` : '');
  const fields = [
    ['Checked', lead.checked, /^https?:\/\//i.test(lead.checked || '') ? lead.checked : undefined],
    ['Found', found],
    lead.total ? ['Price', `£${lead.total.toLocaleString('en-GB')} for every fix`] : null,
    ['Contact', c.email || c.name ? [c.name, c.email].filter(Boolean).join(', ') : 'None (the tool doesn’t ask)'],
    joined ? ['Card', `${joined.name}, ${joined.stage}`] : null,
  ].filter(Boolean);
  const subject = `New ${tool}: ${lead.name}`;
  // Words: Copy Desk L01 to L13 (01_Phillips/02_Website/Copy Desk/ui-free-tools-feedback-and-lead-email.md). Layout: Figma
  // "PX Email · New check lead" (07 Emails), with no label under the logo.
  const { html, text } = renderEnquiryEmail({ ...BRANDS.phillips, label: null }, {
    kind: tool,
    title: subject,
    preheader: `${found}. Free ${tool} completed.`,
    fields,
    message: null,
    primary: { label: 'Open the report', href: lead.reportUrl },
    secondary: cardId ? { label: joined ? 'Open the card' : 'Open the Lead card', href: SITE + '/admin#prospects/' + cardId } : null,
    footer: `Sent by the ${tool} on ${DATE.format(when)} at ${TIME.format(when)}. ` +
      (cardId ? (joined ? `Added to ${joined.name} as a comment. No new card was created.` : 'Also saved on the board under Prospects, Lead.') : 'Add the Lead card by hand: it couldn’t be saved to the board.') +
      (last ? ` ${MAX_LEAD_EMAILS_PER_DAY} lead emails sent today. Any more today go on the board without an email.` : ''),
  });
  return { subject, html, text };
}

// The report id at the end of a report link (/website-check/r/<id>, /google-ads-audit/r/<id>).
export const reportIdOf = url => { const m = /\/r\/([a-f0-9]{8,64})$/.exec(String(url || '')); return m ? m[1] : null; };

// Which card a report made (for tool-feedback.js), or null.
export async function cardForReport(env, reportId) {
  if (!env.BLOBS || !reportId) return null;
  const obj = await env.BLOBS.get(LEADS + reportId + '.json');
  if (!obj) return null;
  try { return await obj.json(); } catch { return null; }
}

// Makes the card (never for Lewis's own runs), within the daily ceiling, records which report made it and emails Lewis
// (within the daily email cap). Returns the card id or null; never throws, so a board or email problem can't spoil the
// visitor's report.
export async function addToolLead(env, access, lead) {
  if (!access || access.admin) return null;
  let cardId = null;
  let joined = null;
  try {
    const room = await bump(env, day => { if ((day.cards || 0) >= MAX_CARDS_PER_DAY) return false; day.cards = (day.cards || 0) + 1; return true; });
    if (!room) { console.warn('tool leads: daily card ceiling reached'); return null; }
    const card = await addLead(env, leadCard(lead));
    cardId = card && card.id || null;
    if (card && card.matched) joined = { name: card.name, stage: card.stage };
  } catch (err) {
    console.error('tool leads: board', err && err.message);
  }
  const reportId = reportIdOf(lead.reportUrl);
  if (cardId && reportId) {
    try {
      await env.BLOBS.put(LEADS + reportId + '.json', JSON.stringify({ cardId, tool: lead.tool, name: lead.name, at: lead.at || new Date().toISOString() }),
        { httpMetadata: { contentType: 'application/json' } });
    } catch (err) { console.error('tool leads: report link', err && err.message); }
  }
  try {
    const n = await bump(env, day => { if ((day.emails || 0) >= MAX_LEAD_EMAILS_PER_DAY) return 0; day.emails = (day.emails || 0) + 1; return day.emails; });
    if (n) {
      const sent = await sendToLewis(env, leadEmail(lead, { cardId, at: lead.at, last: n === MAX_LEAD_EMAILS_PER_DAY, joined }));
      if (sent !== 'sent' && sent !== 'no key') console.error('tool leads: email', sent);
    }
  } catch (err) { console.error('tool leads: email', err && err.message); }
  return cardId;
}

// Monday (London) of the week a YYYY-MM-DD day falls in.
export function weekOf(day) {
  const d = new Date(day + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

// /admin#site: usage per tool per week, newest first, for the last `weeks` weeks (every week shown, empty ones too).
export async function usageByWeek(env, weeks = 12) {
  const from = new Date(Date.now() - weeks * 7 * 86400000);
  const firstWeek = weekOf(londonDay(from));
  // Up to and including this week, compared by its Monday (a Monday-noon timestamp left this week out on Monday mornings)
  const thisWeek = weekOf(londonDay());
  const rows = new Map();
  for (let d = new Date(firstWeek + 'T12:00:00Z'); d.toISOString().slice(0, 10) <= thisWeek; d.setUTCDate(d.getUTCDate() + 7)) {
    const w = d.toISOString().slice(0, 10);
    rows.set(w, { week: w, tools: Object.fromEntries(Object.keys(TOOL_NAMES).map(t => [t, { ...blank() }])), cards: 0 });
  }
  const keys = [];
  let cursor;
  do {
    const page = await env.BLOBS.list({ prefix: USAGE, cursor });
    for (const o of page.objects) {
      const day = o.key.slice(USAGE.length, -5);
      if (/^\d{4}-\d{2}-\d{2}$/.test(day) && rows.has(weekOf(day))) keys.push([day, o.key]);
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  await Promise.all(keys.map(async ([day, key]) => {
    const obj = await env.BLOBS.get(key);
    if (!obj) return;
    let rec; try { rec = await obj.json(); } catch { return; }
    const row = rows.get(weekOf(day));
    row.cards += rec.cards || 0;
    for (const [tool, t] of Object.entries(rec.tools || {})) {
      const r = row.tools[tool] = row.tools[tool] || blank();
      r.completed += t.completed || 0; r.reused += t.reused || 0; r.failed += t.failed || 0;
      for (const [why, n] of Object.entries(t.blocked || {})) r.blocked[why] = (r.blocked[why] || 0) + n;
    }
  }));
  return [...rows.values()].sort((a, b) => (a.week < b.week ? 1 : -1));
}

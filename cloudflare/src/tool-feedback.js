// POST /tools/feedback: "Was this report useful?" at the end of the Website Check and Google Ads Check reports
// (Lewis, 4 Dec 2026: ask the people who use the tools for feedback, "like a review we can use", rather than emailing
// them cold). On the page it is a quiet line at the end of "Why there's no AI in this check" (Lewis, 4 Dec 2026, option A),
// Figma "V5 Report feedback" (03 Components); the page script is /tool-feedback.js. Every word here went through the Copy
// Desk (01_Phillips/02_Website/Copy Desk/ui-free-tools-feedback-and-lead-email.md): slots C, E and B.
//
// Two steps, both optional for the visitor:
//   { step: 'choice',  tool, report, useful: 'yes'|'no' }                       one click: saved, and a comment on the Lead card
//   { step: 'details', tool, report, useful, comment, name, email, quote }      once per report: saved, on the Lead card, and
//                                                                               emailed to Lewis (reply goes to them if they
//                                                                               gave an email)
// A quote may go on phillips-uk.com only when quote is true, and then with the first name only.
//
// Storage (R2 BLOBS):  tools/feedback/<reportId>.json  { tool, report, useful, at, comment, name, email, quote, sentAt, preview }
// Kept until Lewis deletes it (the privacy notice says so), because a quote needs the permission behind it.
// Spam: the report must exist (its id is a random 128-bit number), the request must come from this site's own page and a
// browser, a hidden trap field, at most RATE_MAX a day from one connection, details once per report, and at most
// MAX_FEEDBACK_EMAILS_PER_DAY emails a day (Resend's free plan). No IP address is stored.
import { jsonResponse, looksLikeBot, overRate, toolAccessFor } from './tools-gate.js';
import { BRANDS, renderEnquiryEmail, mailtoAddress } from './enquiry-email.js';
import { sendToLewis } from './enquiry.js';
import { noteOnLead } from './pipeline.js';
import { TOOL_NAMES, bump, cardForReport } from './tool-leads.js';

const KEY = 'tools/feedback/';
const RATE_MAX = 12;
export const MAX_FEEDBACK_EMAILS_PER_DAY = 20;
const SITE = 'https://www.phillips-uk.com';
const REPORT_PATH = { 'website-check': '/website-check/r/', 'google-ads-check': '/google-ads-audit/r/' };
const LIMITS = { comment: 2000, name: 80, email: 160 };
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const USEFUL = { yes: 'Yes, it helped', no: 'Not really' };
const ASKED = { yes: 'What helped most?', no: 'What was missing?' };
const DATE = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'long', year: 'numeric' });
const TIME = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

const clean = (v, max) => String(v == null ? '' : v).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, max);
const oneLine = (v, max) => clean(v, max).replace(/\s+/g, ' ');

async function readJson(env, key) {
  const obj = await env.BLOBS.get(key);
  if (!obj) return null;
  try { return await obj.json(); } catch { return null; }
}
const save = (env, key, value) => env.BLOBS.put(key, JSON.stringify(value), { httpMetadata: { contentType: 'application/json' } });

// The stored report (fresh or kept with an account), or null.
async function findReport(env, tool, id) {
  const base = 'tools/' + tool + '/';
  return (await readJson(env, base + 'reports/' + id + '.json')) || (await readJson(env, base + 'kept/' + id + '.json'));
}

// The email to Lewis for one piece of feedback with details (Figma "PX Email · Report feedback", 07 Emails). saved says
// whether the comment reached the report's Lead card, so the footer only says so when it did.
const quoteLine = (fb, first) => fb.quote ? (first ? `Yes, as “${first}”` : 'Ticked, but no name given') : 'No';
export function feedbackEmail(fb, { reportName, cardId, saved, at } = {}) {
  const tool = TOOL_NAMES[fb.tool] || fb.tool;
  const when = new Date(at || Date.now());
  const reportUrl = SITE + REPORT_PATH[fb.tool] + fb.report;
  const first = fb.name ? fb.name.split(/\s+/)[0] : '';
  const test = fb.preview ? 'Test: ' : '';
  const fields = [
    ['Report', reportName || 'This report', reportUrl, true],
    ['Name', fb.name || 'Not given'],
    fb.email ? ['Email', fb.email, 'mailto:' + mailtoAddress(fb.email)] : ['Email', 'Not given'],
    ['Quote', quoteLine(fb, first)],
  ];
  const subject = `${test}Feedback on the ${tool}${reportName ? ': ' + reportName : ''}`;
  const { html, text } = renderEnquiryEmail({ ...BRANDS.phillips, label: null }, {
    kind: 'Report feedback',
    title: `${test}“${USEFUL[fb.useful]}”`,
    fields,
    messageLabel: ASKED[fb.useful],
    message: fb.comment || null,
    primary: fb.email ? { label: `Reply to ${first || 'them'}`, href: 'mailto:' + mailtoAddress(fb.email) } : { label: 'Open the report', href: reportUrl },
    secondary: cardId ? { label: 'Open the Lead card', href: SITE + '/admin#prospects/' + cardId } : null,
    note: fb.email ? `Or press Reply to email ${fb.email}.` : null,
    footer: `Sent from the ${tool} report on ${DATE.format(when)} at ${TIME.format(when)}.` +
      (fb.preview ? ' A test from your own preview, so no Lead card.' : saved ? ' Also saved on the report’s Lead card.' : ''),
  });
  return { subject, html, text, replyTo: fb.email || undefined };
}

export async function toolFeedback(request, env) {
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405, headers: { Allow: 'POST' } });
  if (!env.BLOBS) return jsonResponse({ error: 'Feedback isn’t available right now.' }, 503);
  let body;
  try { body = await request.json(); } catch { return jsonResponse({ error: 'Something went wrong. Please try again.' }, 400); }
  const tool = String(body.tool || '');
  const id = String(body.report || '');
  const useful = body.useful === 'yes' || body.useful === 'no' ? body.useful : null;
  const step = body.step === 'details' ? 'details' : 'choice';
  if (!REPORT_PATH[tool] || !/^[a-f0-9]{32}$/.test(id) || !useful) return jsonResponse({ error: 'Something went wrong. Please try again.' }, 400);

  const access = await toolAccessFor(tool, request, env);
  if (!access.admin) {
    const origin = request.headers.get('Origin');
    if (!origin || origin !== new URL(request.url).origin) return jsonResponse({ error: 'Forbidden' }, 403);
    if (looksLikeBot(request)) return jsonResponse({ error: 'Please send this from your web browser.' }, 403);
  }
  if (clean(body.website, 200)) return jsonResponse({ ok: true }); // the trap: bots get the same answer as people
  if (!access.admin && await overRate(env, request, 'feedback', RATE_MAX, 24 * 60)) {
    return jsonResponse({ error: 'This connection has reached today’s limit. Please try again tomorrow.' }, 429);
  }
  const report = await findReport(env, tool, id);
  if (!report) return jsonResponse({ error: 'That report has expired, so I can’t save feedback on it.' }, 404);

  const key = KEY + id + '.json';
  const now = new Date().toISOString();
  const prev = (await readJson(env, key)) || null;
  if (prev && prev.sentAt) return jsonResponse({ ok: true, done: true }); // details are taken once per report
  const link = access.admin ? null : await cardForReport(env, id);
  const cardId = link && link.cardId;
  const reportName = String(report.domain || report.accountName || '').slice(0, 120);

  if (step === 'choice') {
    await save(env, key, { ...(prev || {}), tool, report: id, useful, at: now, ...(access.admin ? { preview: true } : {}) });
    if (!prev) {
      await bump(env, day => { day.feedback = day.feedback || { yes: 0, no: 0, details: 0 }; day.feedback[useful]++; });
      if (cardId) await noteOnLead(env, cardId, { text: `Report feedback: ${USEFUL[useful]}.` });
    }
    return jsonResponse({ ok: true });
  }

  const fb = {
    tool, report: id, useful,
    comment: clean(body.comment, LIMITS.comment),
    name: oneLine(body.name, LIMITS.name),
    email: oneLine(body.email, LIMITS.email),
    quote: body.quote === true,
    ...(access.admin ? { preview: true } : {}),
  };
  if (fb.email && !EMAIL.test(fb.email)) return jsonResponse({ error: 'That email looks wrong. Check it or leave it blank.', field: 'email' }, 400);
  if (!fb.comment && !fb.name && !fb.email) {
    await save(env, key, { ...(prev || {}), tool, report: id, useful, at: (prev && prev.at) || now });
    return jsonResponse({ ok: true });
  }
  await save(env, key, { ...(prev || {}), ...fb, at: (prev && prev.at) || now, sentAt: now });
  await bump(env, day => { day.feedback = day.feedback || { yes: 0, no: 0, details: 0 }; day.feedback.details++; if (!prev) day.feedback[useful]++; });
  let saved = false;
  if (cardId) {
    const first = fb.name ? fb.name.split(/\s+/)[0] : '';
    const lines = [`Report feedback: ${USEFUL[useful]}.`];
    if (fb.comment) lines.push(`${ASKED[useful]} ${fb.comment}`);
    if (fb.name || fb.email) lines.push('From: ' + [fb.name, fb.email].filter(Boolean).join(', '));
    lines.push('Quote: ' + (fb.quote ? (first ? `yes, as “${first}”` : 'ticked, but no name given') : 'no'));
    saved = await noteOnLead(env, cardId, { text: lines.join('\n'), contact: fb.name, email: fb.email });
  }
  const room = await bump(env, day => { if ((day.fbEmails || 0) >= MAX_FEEDBACK_EMAILS_PER_DAY) return false; day.fbEmails = (day.fbEmails || 0) + 1; return true; });
  if (room) {
    const sent = await sendToLewis(env, feedbackEmail(fb, { reportName, cardId, saved, at: now }));
    if (sent !== 'sent' && sent !== 'no key') console.error('tool feedback: email', sent);
  }
  return jsonResponse({ ok: true });
}

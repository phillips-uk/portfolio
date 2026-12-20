// The sales funnel on /admin (Prospects tab): deals saved in R2 at admin/pipeline.json, merged with the prospect notes
// from the latest Obsidian sync. Merge rules live in pipeline-core.mjs. Only reached after the admin session check.
// Each card can also carry comments and files (uploads or links). Upload bytes go to R2 under FILE_PREFIX/<deal id>/.
import { STAGES, NOTE_FIELDS, BASES, mergeDeals, stageOf, findMatch, siteMade } from './pipeline-core.mjs';

const KEY = 'admin/pipeline.json';
const INDEX = 'admin/clients-index.json';
const MAX_DEALS = 2000;
const FILE_PREFIX = 'admin/deal-files/';
const FILE_MAX = 20 * 1024 * 1024; // keep in step with FILE_MAX in cloudflare/private/admin.html
const MAX_FILES = 40;
const MAX_COMMENTS = 300;
const COMMENT_MAX = 4000;
// Trello-style board parts (Lewis, 5 Dec 2026): labels shared across the board, a checklist and labels on each card,
// and archive (a card leaves the board but keeps everything; only an archived card can be deleted for good).
const MAX_LABELS = 30;
const LABEL_MAX = 40;
const MAX_CARD_LABELS = 10;
const MAX_CHECKLIST = 50;
const CHECK_MAX = 200;
// Table and timeline parts (Lewis, 18 Dec 2026): owner names to pick from, a start and a due date on each card, and up to
// 12 custom fields for the board (text, number, date or choice). Each card keeps its custom values under the field's id.
const MAX_OWNERS = 30;
const OWNER_MAX = 60;
const MAX_FIELDS = 12;
const FIELD_NAME_MAX = 40;
const FIELD_TEXT_MAX = 200;
const FIELD_OPTION_MAX = 40;
const FIELD_OPTIONS_MAX = 12;
const FIELD_TYPES = ['text', 'number', 'date', 'choice'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
// Shown in the browser. Anything else downloads, so an uploaded web page or SVG never runs on this site.
const INLINE = ['application/pdf', 'image/png', 'image/jpeg', 'image/gif', 'image/webp', 'text/plain'];

const TEXT_MAX = { name: 120, contact: 120, role: 80, email: 160, phone: 40, website: 200, source: 120, markets: 160, proposal: 500, invite: 80, nextStep: 200, owner: OWNER_MAX };

class BadInput extends Error {}

async function loadRecords(env) {
  const obj = await env.BLOBS.get(KEY);
  if (!obj) return { data: { deals: [] }, etag: null };
  let data;
  try { data = await obj.json(); } catch { data = null; }
  if (!data || !Array.isArray(data.deals)) throw new Error('The saved funnel could not be read.');
  return { data, etag: obj.etag };
}

async function loadNotes(env) {
  const obj = await env.BLOBS.get(INDEX);
  if (!obj) return { notes: [], syncedAt: null };
  const index = await obj.json();
  return { notes: index.prospects || [], syncedAt: index.syncedAt || null };
}

// Read, change and write back, retrying if another tab saved in between.
async function mutate(env, change) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const { data, etag } = await loadRecords(env);
    const result = await change(data);
    data.updatedAt = new Date().toISOString();
    const put = await env.BLOBS.put(KEY, JSON.stringify(data), {
      httpMetadata: { contentType: 'application/json' },
      ...(etag ? { onlyIf: { etagMatches: etag } } : {}),
    });
    if (put) return result;
  }
  throw new Error('Someone else saved at the same moment. Try again.');
}

const oneLine = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

function cleanFees(list) {
  if (!Array.isArray(list)) return [];
  return list.slice(0, 12).map((v, i) => {
    const amount = Math.round(Math.max(0, Math.min(10000000, Number(v && v.amount) || 0)) * 100) / 100;
    const qty = Math.round(Math.max(0, Math.min(1000, Number(v && v.qty) || 0)));
    return {
      id: v && typeof v.id === 'string' && /^[a-z0-9]{4,12}$/.test(v.id) ? v.id : 'f' + i + Math.random().toString(36).slice(2, 7),
      label: oneLine(v && v.label, 120),
      amount,
      basis: BASES.includes(v && v.basis) ? v.basis : 'one-off',
      qty: qty || null,
      expected: !!(v && v.expected),
    };
  }).filter(v => v.label || v.amount);
}

// Only the fields sent are checked and returned.
function cleanFields(body) {
  const out = {};
  for (const f of Object.keys(TEXT_MAX)) if (f in body) out[f] = oneLine(body[f], TEXT_MAX[f]);
  if ('stage' in body) {
    if (!STAGES.includes(body.stage)) throw new BadInput('That stage is not on the board.');
    out.stage = body.stage;
  }
  if ('about' in body) out.about = String(body.about == null ? '' : body.about).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, 6000);
  if ('nextDate' in body) {
    out.nextDate = String(body.nextDate || '');
    if (out.nextDate && !/^\d{4}-\d{2}-\d{2}$/.test(out.nextDate)) throw new BadInput('The next step date is not a date.');
  }
  for (const f of ['startDate', 'dueDate']) {
    if (!(f in body)) continue;
    out[f] = String(body[f] || '');
    if (out[f] && !DATE_RE.test(out[f])) throw new BadInput(f === 'startDate' ? 'The start date is not a date.' : 'The due date is not a date.');
  }
  if ('pricing' in body) out.pricing = body.pricing === 'choose' ? 'choose' : 'all';
  if ('values' in body) out.values = cleanFees(body.values);
  if ('checklist' in body) out.checklist = cleanChecklist(body.checklist);
  if (out.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(out.email)) throw new BadInput('That email address does not look right.');
  if (out.proposal && !/^https?:\/\/\S+$/i.test(out.proposal)) throw new BadInput('The proposal link has to start with https://');
  if ('name' in out && !out.name) throw new BadInput('Add the company or person.');
  return out;
}

// A card's checklist: up to 50 items, each one line of text and done or not.
function cleanChecklist(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  return list.slice(0, MAX_CHECKLIST).map(v => ({
    id: v && typeof v.id === 'string' && /^k[a-f0-9]{6}$/.test(v.id) && !seen.has(v.id) ? (seen.add(v.id), v.id) : 'k' + hex(3),
    text: oneLine(v && v.text, CHECK_MAX),
    done: !!(v && v.done),
  })).filter(v => v.text);
}

// The board's owner names (suggestions for a card's owner; a card can also be left with a name not on the list).
function cleanOwners(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  return list.map(v => oneLine(v, OWNER_MAX)).filter(n => {
    const k = n.toLowerCase();
    if (!n || seen.has(k)) return false;
    seen.add(k);
    return true;
  }).slice(0, MAX_OWNERS);
}

// The board's custom fields: each has an id (kept when sent back, else new), a name, a type and, for a choice, its options.
function cleanFieldDefs(list, existing) {
  if (!Array.isArray(list)) return [];
  const known = new Set((existing || []).map(d => d.id));
  const used = new Set();
  return list.slice(0, MAX_FIELDS).map(v => {
    const name = oneLine(v && v.name, FIELD_NAME_MAX);
    if (!name) throw new BadInput('Name the field first.');
    const type = FIELD_TYPES.includes(v && v.type) ? v.type : 'text';
    const options = type === 'choice' && Array.isArray(v.options)
      ? [...new Set(v.options.map(o => oneLine(o, FIELD_OPTION_MAX)).filter(Boolean))].slice(0, FIELD_OPTIONS_MAX)
      : [];
    if (type === 'choice' && !options.length) throw new BadInput('Add at least one option to each choice field.');
    let id = v && typeof v.id === 'string' && /^x[a-f0-9]{6}$/.test(v.id) && known.has(v.id) && !used.has(v.id) ? v.id : 'x' + hex(3);
    used.add(id);
    return { id, name, type, options };
  });
}

// A card's custom values: only fields the board has, each value checked for its type. Empty values are left out.
function cleanCustom(input, defs) {
  const out = {};
  for (const d of defs || []) {
    const raw = input && input[d.id];
    if (raw == null || raw === '') continue;
    if (d.type === 'number') {
      const n = Number(raw);
      if (!isFinite(n)) throw new BadInput(d.name + ' has to be a number.');
      out[d.id] = Math.round(n * 100) / 100;
    } else if (d.type === 'date') {
      const s = String(raw);
      if (!DATE_RE.test(s)) throw new BadInput(d.name + ' is not a date.');
      out[d.id] = s;
    } else if (d.type === 'choice') {
      if (d.options.includes(String(raw))) out[d.id] = String(raw);
    } else {
      const s = oneLine(raw, FIELD_TEXT_MAX);
      if (s) out[d.id] = s;
    }
  }
  return out;
}

// A card's labels: ids of the board's labels, each once, in the board's order.
function cleanCardLabels(list, board) {
  if (!Array.isArray(list)) return [];
  const want = new Set(list.filter(v => typeof v === 'string'));
  return (board || []).filter(l => want.has(l.id)).map(l => l.id).slice(0, MAX_CARD_LABELS);
}

// Colour coding (Lewis, 20 Dec 2026): a label, a card or a stage can carry one of eight colours. A card with none
// takes the colour of its first coloured label. '' means no colour (for a card: follow its labels).
export const COLOURS = ['green', 'teal', 'blue', 'purple', 'pink', 'red', 'orange', 'grey'];
function cleanColour(v) {
  if (v == null || v === '') return '';
  if (typeof v !== 'string' || !COLOURS.includes(v)) throw new BadInput('Choose a colour.');
  return v;
}

function hex(bytes) {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), x => x.toString(16).padStart(2, '0')).join('');
}
const newId = () => 'd_' + hex(8);

const same = (a, b) => JSON.stringify(a == null ? '' : a) === JSON.stringify(b == null ? '' : b);

// Apply changed fields to a saved deal, stamping each one so the merge with the note knows the admin changed it last.
function apply(rec, current, fields, now) {
  rec.at = rec.at || {};
  rec.history = Array.isArray(rec.history) ? rec.history : [];
  for (const [f, v] of Object.entries(fields)) {
    if (same(current[f], v)) continue;
    if (f === 'stage') rec.history.push({ at: now, from: current.stage || null, to: v });
    rec[f] = v;
    if (f in NOTE_FIELDS) rec.at[f] = now;
  }
  rec.updatedAt = now;
}

async function body(request) {
  try { return await request.json(); } catch { return {}; }
}

function json(data, status, headers) {
  return new Response(JSON.stringify(data), { status: status || 200, headers });
}

async function withInvites(env, deals, invite) {
  const cache = new Map();
  for (const d of deals) {
    if (!d.invite) { d.rateCard = null; continue; }
    if (!cache.has(d.invite)) cache.set(d.invite, await invite(d.invite));
    d.rateCard = cache.get(d.invite);
  }
  return deals;
}

/** One deal as the board shows it (saved record merged with its note), or null. For the Won-to-Xero set-up. */
export async function dealById(env, id) {
  const [{ data }, { notes }] = await Promise.all([loadRecords(env), loadNotes(env)]);
  return mergeDeals(data.deals, notes).find(d => d.id === id) || null;
}

async function listDeals(env, invite) {
  const [{ data }, { notes, syncedAt }] = await Promise.all([loadRecords(env), loadNotes(env)]);
  const deals = mergeDeals(data.deals, notes);
  return {
    deals: await withInvites(env, deals, invite), labels: labelsOf(data), syncedAt, savedAt: data.updatedAt || null,
    owners: Array.isArray(data.owners) ? data.owners : [], customFields: Array.isArray(data.customFields) ? data.customFields : [],
    stageColours: stageColoursOf(data),
  };
}

// Start and due dates in the right order (a card's start can't come after its due date).
function checkDates(start, due) {
  if (start && due && due < start) throw new BadInput('Set the due date on or after the start date.');
}

async function createDeal(env, input, invite) {
  const fields = cleanFields(input);
  if (!fields.name) throw new BadInput('Add the company or person.');
  const now = new Date().toISOString();
  const deal = await mutate(env, data => {
    if (data.deals.length >= MAX_DEALS) throw new BadInput('The funnel is full. Delete some old lost deals first.');
    const stage = fields.stage || 'Lead';
    const inStage = data.deals.filter(d => stageOf(d.stage) === stage && typeof d.rank === 'number');
    checkDates(fields.startDate, fields.dueDate);
    const rec = {
      id: newId(), noteKey: null, name: '', contact: '', role: '', email: '', phone: '', website: '', source: '', markets: '',
      proposal: '', invite: '', nextStep: '', nextDate: '', about: '', pricing: 'all', values: [],
      owner: '', startDate: '', dueDate: '', custom: cleanCustom(input.custom, data.customFields),
      ...fields, stage,
      rank: typeof input.rank === 'number' && isFinite(input.rank) ? input.rank : (inStage.length ? Math.min(...inStage.map(d => d.rank)) - 1 : 0),
      createdAt: now, updatedAt: now, at: {}, history: [{ at: now, from: null, to: stage }],
    };
    data.deals.push(rec);
    return rec;
  });
  const [merged] = await withInvites(env, [{ ...deal, saved: true, note: null }], invite);
  return merged;
}

// A question sent through the website's contact form (cloudflare/src/enquiry.js) or a free check (tool-leads.js) becomes a
// Lead card on the board, unless a card already on the board shares its website or email domain (Lewis, 16 Dec 2026:
// "make sure these cards automatically get updated and matched when they generate so all the information is in one
// place"). Then it goes on that card as a comment instead, and fills its contact and email only where they are empty.
// Returns the card ({ id, ... , matched: true } when it joined one).
export async function addLead(env, input) {
  try {
    const [{ data }, { notes }] = await Promise.all([loadRecords(env), loadNotes(env)]);
    const match = findMatch(mergeDeals(data.deals, notes), input);
    if (match) {
      const id = await joinCard(env, match.id, input);
      if (id) return { id, name: match.name, stage: stageOf(match.stage), matched: true };
    }
  } catch (err) {
    console.warn('pipeline: matching a lead', err && err.message);
  }
  return createDeal(env, { ...input, stage: 'Lead' }, async () => null);
}

// Card comment wording: Copy Desk ui-lead-matched-card (M07 to M11).
const DAY = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'long', year: 'numeric' });
const dayOf = iso => { const d = new Date(iso || ''); return isNaN(d) ? 'an earlier day' : DAY.format(d); };

// The comment a lead leaves on the card it joined.
function leadComment(lead) {
  const head = [lead.source || 'Website', lead.name && `: ${lead.name}`].filter(Boolean).join('');
  return [head, lead.about].filter(Boolean).join('\n\n');
}

// Fill the card's contact and email from a lead only where the card has none (Lewis's own edits stay).
function fillFromLead(rec, current, { contact, email }, now) {
  const fields = {};
  if (contact && contact !== 'Anonymous' && (!current.contact || current.contact === 'Anonymous')) fields.contact = contact;
  if (email && !current.email) { fields.email = email; if (/^Wait for them/.test(current.nextStep || '')) fields.nextStep = 'Reply by email'; }
  if (Object.keys(fields).length) apply(rec, current, cleanFields(fields), now);
}

// Adds a lead to an existing card. Returns the saved card's id, or null if it could not.
async function joinCard(env, id, lead) {
  const { notes } = await loadNotes(env);
  const now = new Date().toISOString();
  return mutate(env, data => {
    const { rec, current } = recordFor(data, notes, id, now);
    fillFromLead(rec, current, lead, now);
    const list = commentsOf(rec);
    if (list.length >= MAX_COMMENTS) return null;
    list.push({ id: 'c' + hex(6), at: now, by: 'Website', text: cleanComment(leadComment(lead)) });
    rec.updatedAt = now;
    return rec.id;
  });
}

// Cards the site made before matching existed (or before the deal they belong to was on the board): each one that shares
// a domain with a card Lewis made, a note card or an older site card is copied onto that card as a comment (its details,
// comments and links) and archived, so nothing is lost and it can be restored. Runs every morning (worker.js).
export async function foldMatches(env) {
  const { notes } = await loadNotes(env);
  const now = new Date().toISOString();
  return mutate(env, data => {
    const folded = [];
    const leads = data.deals.filter(d => !d.archivedAt && siteMade(d)).sort((x, y) => String(x.createdAt || '').localeCompare(String(y.createdAt || '')));
    for (const lead of leads) {
      if (lead.archivedAt) continue;
      const board = mergeDeals(data.deals, notes).filter(d => !d.archivedAt);
      const target = findMatch(board.filter(d => !siteMade(d) || String(d.createdAt || '') < String(lead.createdAt || '')), lead, lead.id);
      if (!target) continue;
      const { rec, current } = recordFor(data, notes, target.id, now);
      fillFromLead(rec, current, lead, now);
      const extra = [
        ...(lead.comments || []).map(c => `${c.at.slice(0, 10)}: ${c.text}`),
        ...(lead.files || []).filter(f => f.kind === 'link').map(f => `Link: ${f.name} ${f.url}`),
        ...((lead.files || []).some(f => f.kind !== 'link') ? ['Files stay on the archived card.'] : []),
      ];
      const list = commentsOf(rec);
      if (list.length < MAX_COMMENTS) {
        list.push({ id: 'c' + hex(6), at: now, by: 'Website',
          text: cleanComment([leadComment(lead), ...extra, `Original card from ${dayOf(lead.createdAt)} is now archived and can be restored.`].join('\n\n')) });
      }
      rec.updatedAt = now;
      lead.archivedAt = now;
      commentsOf(lead).push({ id: 'c' + hex(6), at: now, by: 'Website', text: `Added to ${rec.name || 'another card'}. This card is archived and can be restored.` });
      lead.updatedAt = now;
      folded.push({ from: lead.id, to: rec.id });
    }
    return folded;
  });
}

// The saved deal behind a card, and the card as the board shows it. A note-only card is saved here for the first time,
// keeping what the note says now.
function recordFor(data, notes, id, now) {
  const current = mergeDeals(data.deals, notes).find(d => d.id === id);
  if (!current) throw new BadInput('That card is no longer on the board.');
  let rec = data.deals.find(d => d.id === id);
  if (!rec) {
    const { saved: _s, note: _n, rateCard: _r, sites: _x, ...base } = current; // sites: the note's own line, read at each sync
    rec = { ...base, id: newId(), createdAt: current.createdAt || now, at: {}, history: [] };
    data.deals.push(rec);
  }
  return { rec, current };
}

async function cardById(env, id, invite) {
  const out = await listDeals(env, invite);
  return out.deals.find(d => d.id === id);
}

// Besides the fields: `labels` (label ids), `archived` (true or false) and `doneStep` (true records the next step as
// done in the card's history, then clears the step and its date, stamped like any edit so the note follows).
async function updateDeal(env, id, input, invite) {
  const fields = cleanFields(input);
  const rank = typeof input.rank === 'number' && isFinite(input.rank) ? input.rank : undefined;
  const { notes } = await loadNotes(env);
  const now = new Date().toISOString();
  const saved = await mutate(env, data => {
    const { rec, current } = recordFor(data, notes, id, now);
    if ('labels' in input) fields.labels = cleanCardLabels(input.labels, data.labels);
    if ('custom' in input) fields.custom = cleanCustom(input.custom, data.customFields);
    if ('colour' in input) fields.colour = cleanColour(input.colour);
    checkDates('startDate' in fields ? fields.startDate : current.startDate, 'dueDate' in fields ? fields.dueDate : current.dueDate);
    if (input.doneStep === true) {
      const step = String(current.nextStep || '').trim();
      if (!step) throw new BadInput('This card has no next step to mark done.');
      rec.history = Array.isArray(rec.history) ? rec.history : [];
      rec.history.push({ at: now, done: step });
      fields.nextStep = '';
      fields.nextDate = '';
    }
    apply(rec, current, fields, now);
    if (typeof input.archived === 'boolean') rec.archivedAt = input.archived ? (rec.archivedAt || now) : '';
    if (rank !== undefined) rec.rank = rank;
    return rec.id;
  });
  return cardById(env, saved, invite);
}

async function deleteDeal(env, id) {
  const { notes } = await loadNotes(env);
  const linked = new Set(notes.map(n => n.key || n.doc));
  await mutate(env, data => {
    const rec = data.deals.find(d => d.id === id);
    if (!rec) throw new BadInput('That card is no longer on the board.');
    if (rec.noteKey && linked.has(rec.noteKey)) throw new BadInput('Linked to an Obsidian note, so it can only be archived.');
    if (!rec.archivedAt) throw new BadInput('Archive the card first. Only an archived card can be deleted for good.');
    data.deals = data.deals.filter(d => d.id !== id);
  });
  await deleteStored(env, id);
  return { ok: true };
}

async function deleteStored(env, id) {
  let cursor;
  do {
    const page = await env.BLOBS.list({ prefix: FILE_PREFIX + id + '/', cursor });
    if (page.objects.length) await env.BLOBS.delete(page.objects.map(o => o.key));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
}

/* ---------- comments ---------- */

function cleanComment(text) {
  const t = String(text == null ? '' : text).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '')
    .replace(/\n{3,}/g, '\n\n').trim().slice(0, COMMENT_MAX);
  if (!t) throw new BadInput('Write the comment first.');
  return t;
}

// Change one card's saved record (saving a note card first) and return the card as the board shows it.
// Throwing inside `change` stops the write.
async function changeCard(env, id, invite, change) {
  const { notes } = await loadNotes(env);
  const now = new Date().toISOString();
  const saved = await mutate(env, async data => {
    const { rec } = recordFor(data, notes, id, now);
    await change(rec, now);
    rec.updatedAt = now;
    return rec.id;
  });
  return cardById(env, saved, invite);
}

function commentsOf(rec) {
  if (!Array.isArray(rec.comments)) rec.comments = [];
  return rec.comments;
}

const addComment = (env, id, input, invite, who) => changeCard(env, id, invite, (rec, now) => {
  const text = cleanComment(input.text);
  const list = commentsOf(rec);
  if (list.length >= MAX_COMMENTS) throw new BadInput('This card holds as many comments as it can. Delete some old ones first.');
  list.push({ id: 'c' + hex(6), at: now, by: who || '', text });
});

const editComment = (env, id, cid, input, invite) => changeCard(env, id, invite, (rec, now) => {
  const c = commentsOf(rec).find(x => x.id === cid);
  if (!c) throw new BadInput('That comment has been deleted.');
  c.text = cleanComment(input.text);
  c.editedAt = now;
});

const deleteComment = (env, id, cid, invite) => changeCard(env, id, invite, rec => {
  rec.comments = commentsOf(rec).filter(x => x.id !== cid);
});

// A comment the site itself adds to a Lead card (feedback on a free check's report, tool-feedback.js, 4 Dec 2026). A name
// or email the visitor gave fills the card's Contact and Email only when the card has none, so Lewis's edits stay.
// Returns true when it was saved; never throws, so a board problem can't spoil the visitor's thank-you.
export async function noteOnLead(env, id, { text, contact, email }) {
  try {
    const { notes } = await loadNotes(env);
    const now = new Date().toISOString();
    await mutate(env, data => {
      const { rec, current } = recordFor(data, notes, id, now);
      fillFromLead(rec, current, { contact, email }, now);
      const list = commentsOf(rec);
      if (list.length < MAX_COMMENTS) list.push({ id: 'c' + hex(6), at: now, by: 'Website', text: cleanComment(text) });
      rec.updatedAt = now;
    });
    return true;
  } catch (err) {
    console.warn('pipeline: note on lead', err && err.message);
    return false;
  }
}

/* ---------- files and links ---------- */

function filesOf(rec, adding) {
  if (!Array.isArray(rec.files)) rec.files = [];
  if (adding && rec.files.length >= MAX_FILES) throw new BadInput('This card holds as many files as it can. Remove one first.');
  return rec.files;
}

const addLink = (env, id, input, invite, who) => changeCard(env, id, invite, (rec, now) => {
  const url = oneLine(input.url, 500);
  let host = '';
  try { const u = new URL(url); if (/^https?:$/.test(u.protocol)) host = u.host; } catch { /* not a link */ }
  if (!host || !/^https?:\/\//i.test(url)) throw new BadInput('The link has to start with https://');
  const name = oneLine(input.name, 120) || url.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');
  filesOf(rec, true).push({ id: 'a' + hex(8), kind: 'link', name, url, at: now, by: who || '' });
});

function cleanFileName(name) {
  name = String(name || '').replace(/[\u0000-\u001f\u007f\\/:]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (name.length > 140) {
    const ext = (name.match(/\.[A-Za-z0-9]{1,8}$/) || [''])[0];
    name = name.slice(0, 140 - ext.length).trim() + ext;
  }
  return name || 'File';
}

function cleanType(type) {
  const t = String(type || '').split(';')[0].trim().toLowerCase();
  return /^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/.test(t) ? t : 'application/octet-stream';
}

// The raw file is the request body; its name comes in X-File-Name (URI-encoded).
async function uploadFile(env, id, request, invite, who) {
  const tooBig = 'That file is over 20 MB. Add a link to it instead.';
  if (Number(request.headers.get('Content-Length') || 0) > FILE_MAX) throw new BadInput(tooBig);
  let name = '';
  try { name = decodeURIComponent(request.headers.get('X-File-Name') || ''); } catch { /* keep the default */ }
  name = cleanFileName(name);
  const type = cleanType(request.headers.get('Content-Type'));
  const bytes = await request.arrayBuffer();
  if (!bytes.byteLength) throw new BadInput('That file is empty.');
  if (bytes.byteLength > FILE_MAX) throw new BadInput(tooBig);

  // The file is stored under the saved deal's id, so a note-only card is saved first.
  const now = new Date().toISOString();
  const { data } = await loadRecords(env);
  let recId = id;
  const existing = data.deals.find(d => d.id === id);
  if (existing) filesOf({ files: existing.files }, true);
  else {
    const { notes } = await loadNotes(env);
    recId = await mutate(env, d => recordFor(d, notes, id, now).rec.id);
  }
  const fileId = 'a' + hex(8);
  const key = FILE_PREFIX + recId + '/' + fileId;
  await env.BLOBS.put(key, bytes, { httpMetadata: { contentType: type } });
  try {
    await mutate(env, d => {
      const rec = d.deals.find(x => x.id === recId);
      if (!rec) throw new BadInput('That card is no longer on the board.');
      filesOf(rec, true).push({ id: fileId, kind: 'file', name, type, size: bytes.byteLength, at: now, by: who || '' });
      rec.updatedAt = now;
    });
  } catch (err) {
    await env.BLOBS.delete(key).catch(() => {});
    throw err;
  }
  return cardById(env, recId, invite);
}

async function removeFile(env, id, fid, invite) {
  const now = new Date().toISOString();
  let gone = null;
  await mutate(env, data => {
    const rec = data.deals.find(d => d.id === id);
    if (!rec) throw new BadInput('That card is no longer on the board.');
    gone = filesOf(rec).find(f => f.id === fid) || null;
    rec.files = filesOf(rec).filter(f => f.id !== fid);
    rec.updatedAt = now;
  });
  if (gone && gone.kind === 'file') {
    await env.BLOBS.delete(FILE_PREFIX + id + '/' + fid).catch(err => console.error('file delete failed', err && err.message));
  }
  return cardById(env, id, invite);
}

const rfc5987 = s => encodeURIComponent(s).replace(/['()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());

async function getFile(env, id, fid, headers) {
  const { data } = await loadRecords(env);
  const rec = data.deals.find(d => d.id === id);
  const f = rec && filesOf({ files: rec.files }).find(x => x.id === fid && x.kind === 'file');
  if (!f) return json({ error: 'That file is no longer on the card.' }, 404, headers);
  const obj = await env.BLOBS.get(FILE_PREFIX + id + '/' + fid);
  if (!obj) return json({ error: 'That file could not be found.' }, 404, headers);
  const inline = INLINE.includes(f.type);
  const h = new Headers(headers);
  h.set('Content-Type', f.type === 'text/plain' ? 'text/plain; charset=utf-8' : f.type);
  h.set('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${f.name.replace(/[^\x20-\x7e]|["\\]/g, '_')}"; filename*=UTF-8''${rfc5987(f.name)}`);
  h.set('Content-Length', String(obj.size));
  h.set('X-Content-Type-Options', 'nosniff');
  // PDFs need the browser's own viewer; everything else is shown, if at all, with scripts switched off.
  if (f.type !== 'application/pdf') h.set('Content-Security-Policy', "sandbox; default-src 'none'; img-src 'self'; style-src 'unsafe-inline'");
  return new Response(obj.body, { headers: h });
}

/* ---------- labels, shared by every card on the board ---------- */

function labelsOf(data) {
  return Array.isArray(data.labels) ? data.labels.filter(l => l && typeof l.id === 'string' && typeof l.name === 'string') : [];
}

function cleanLabelName(name, list, except) {
  const n = oneLine(name, LABEL_MAX);
  if (!n) throw new BadInput('Type the label first.');
  if (list.some(l => l.id !== except && l.name.toLowerCase() === n.toLowerCase())) throw new BadInput('"' + n + '" already exists. Try another name.');
  return n;
}

const addLabel = (env, input) => mutate(env, data => {
  const list = labelsOf(data);
  if (list.length >= MAX_LABELS) throw new BadInput('The board holds as many labels as it can. Delete one first.');
  const label = { id: 'l' + hex(4), name: cleanLabelName(input.name, list) };
  const c = cleanColour(input.colour); if (c) label.colour = c;
  data.labels = [...list, label];
  return { label, labels: data.labels };
});

const renameLabel = (env, lid, input) => mutate(env, data => {
  const list = labelsOf(data);
  const label = list.find(l => l.id === lid);
  if (!label) throw new BadInput('That label has been deleted.');
  if ('name' in input) label.name = cleanLabelName(input.name, list, lid);
  if ('colour' in input) { const c = cleanColour(input.colour); if (c) label.colour = c; else delete label.colour; }
  data.labels = list;
  return { label, labels: list };
});

// Stage colours: { stage: colour } for the board's stages only.
function stageColoursOf(data) {
  const out = {}, src = data.stageColours && typeof data.stageColours === 'object' ? data.stageColours : {};
  for (const st of STAGES) if (COLOURS.includes(src[st])) out[st] = src[st];
  return out;
}
const setStageColour = (env, input) => mutate(env, data => {
  if (!STAGES.includes(input.stage)) throw new BadInput('That stage is not on the board.');
  const c = cleanColour(input.colour), all = stageColoursOf(data);
  if (c) all[input.stage] = c; else delete all[input.stage];
  data.stageColours = all;
  return { stageColours: all };
});

// The owner names, replaced as a whole. Cards keep the name they have.
const setOwners = (env, input) => mutate(env, data => {
  data.owners = cleanOwners(input.owners);
  return { owners: data.owners };
});

// The custom fields, replaced as a whole. A field that goes is taken off every card, and a choice card value
// that is no longer one of the field's options is cleared.
const setFields = (env, input) => mutate(env, data => {
  const defs = cleanFieldDefs(input.fields, data.customFields);
  data.customFields = defs;
  for (const card of data.deals) {
    if (card.custom && typeof card.custom === 'object') card.custom = cleanCustom(card.custom, defs);
  }
  return { customFields: defs };
});

// Removes the label from the board and from every card; the cards stay.
const deleteLabel = (env, lid) => mutate(env, data => {
  const list = labelsOf(data);
  if (!list.some(l => l.id === lid)) throw new BadInput('That label has been deleted.');
  data.labels = list.filter(l => l.id !== lid);
  for (const d of data.deals) if (Array.isArray(d.labels) && d.labels.includes(lid)) d.labels = d.labels.filter(x => x !== lid);
  return { labels: data.labels };
});

// Routes under /admin/api/deals. `invite` turns an invite token into its public summary (or null); `who` is the
// signed-in admin email, kept on comments and files.
const LABEL_PATH = /^\/admin\/api\/deals\/labels(?:\/(l[a-f0-9]{8})(\/delete)?)?$/;
const OWNERS_PATH = '/admin/api/deals/owners';
const FIELDS_PATH = '/admin/api/deals/fields';
const STAGE_COLOUR_PATH = '/admin/api/deals/stage-colour';
const CARD_PATH = /^\/admin\/api\/deals\/([a-z]_[a-f0-9]{16})(?:\/(delete|comments|links|files)(?:\/([a-z][a-f0-9]{12,16})(\/delete)?)?)?$/;

export async function deals(request, path, env, headers, invite, who) {
  const method = request.method;
  try {
    if (path === '/admin/api/deals' && method === 'GET') return json(await listDeals(env, invite), 200, headers);
    if (path === '/admin/api/deals' && method === 'POST') return json(await createDeal(env, await body(request), invite), 201, headers);
    if (path === OWNERS_PATH && method === 'POST') return json(await setOwners(env, await body(request)), 200, headers);
    if (path === FIELDS_PATH && method === 'POST') return json(await setFields(env, await body(request)), 200, headers);
    if (path === STAGE_COLOUR_PATH && method === 'POST') return json(await setStageColour(env, await body(request)), 200, headers);
    const lm = path.match(LABEL_PATH);
    if (lm) {
      if (method !== 'POST') return json({ error: 'Not found' }, 404, headers);
      const [, lid, del] = lm;
      if (!lid) return json(await addLabel(env, await body(request)), 201, headers);
      if (del) return json(await deleteLabel(env, lid), 200, headers);
      return json(await renameLabel(env, lid, await body(request)), 200, headers);
    }
    const m = path.match(CARD_PATH);
    if (!m) return json({ error: 'Not found' }, 404, headers);
    const [, id, part, sub, del] = m;
    if (method === 'GET' && part === 'files' && sub && !del) return getFile(env, id, sub, headers);
    if (method !== 'POST') return json({ error: 'Not found' }, 404, headers);
    if (!part) return json(await updateDeal(env, id, await body(request), invite), 200, headers);
    if (part === 'delete' && !sub) return json(await deleteDeal(env, id), 200, headers);
    if (part === 'comments' && !sub) return json(await addComment(env, id, await body(request), invite, who), 201, headers);
    if (part === 'comments' && sub && !del) return json(await editComment(env, id, sub, await body(request), invite), 200, headers);
    if (part === 'comments' && sub && del) return json(await deleteComment(env, id, sub, invite), 200, headers);
    if (part === 'links' && !sub) return json(await addLink(env, id, await body(request), invite, who), 201, headers);
    if (part === 'files' && !sub) return json(await uploadFile(env, id, request, invite, who), 201, headers);
    if (part === 'files' && sub && del) return json(await removeFile(env, id, sub, invite), 200, headers);
    return json({ error: 'Not found' }, 404, headers);
  } catch (err) {
    if (err instanceof BadInput) return json({ error: err.message }, 400, headers);
    console.error('pipeline error', err && err.message);
    return json({ error: err && err.message ? err.message : 'Something went wrong. Try again.' }, 500, headers);
  }
}

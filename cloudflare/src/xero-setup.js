// Set up a won deal in Xero from its card (Lewis, 17 Dec 2026): the contact (with the client's payment terms), the first
// invoice from the fees he ticks (as a draft, or approved and emailed by Xero), the client's Billing card here, and a
// request for the next Obsidian sync to make the client folder. Words: Copy Desk `ui-admin-xero-setup`.
//
//   GET  /admin/api/xero/setup/<deal id>   what the card shows: connection, an existing contact to use, the set-up so far
//   POST /admin/api/xero/setup/<deal id>   run it (or carry on from the step that failed)
//
// Each step is saved as soon as it is done, so a retry never adds a second contact or invoice; each Xero write also
// carries an Idempotency-Key made from the deal and what is sent. Books: sales account 200, no VAT (Phillips Group is not
// VAT registered), every line tagged Brand = "Phillips." so the revenue tiles count it.
import { xeroSession } from './client-billing.js';
import { dealById } from './pipeline.js';

const SETUPS = 'admin/xero-setups.json';
const BILLING = 'admin/client-billing.json';
const NEW_CLIENTS = 'admin/new-clients.json';
const INDEX = 'admin/clients-index.json';
export const PATH = /^\/admin\/api\/xero\/setup\/([a-z]_[a-f0-9]{16})$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const DEFAULT_TERMS = 7;
const ACCOUNT = '200';
const TAX = 'NONE';
const BRAND = { Name: 'Brand', Option: 'Phillips.' };

const NO_STORE = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...NO_STORE } });
async function getJSON(env, key, fallback) { const o = await env.BLOBS.get(key); if (!o) return fallback; try { return await o.json(); } catch { return fallback; } }
const putJSON = (env, key, v) => env.BLOBS.put(key, JSON.stringify(v), { httpMetadata: { contentType: 'application/json' } });

// ---------- pure parts (tested in cloudflare/test/xero-setup.test.mjs) ----------

const line = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
const round2 = n => Math.round(n * 100) / 100;

/** A London calendar day plus n days, as YYYY-MM-DD. */
export function addDays(day, n) {
  const d = new Date(day + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export const londonToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' });

/** The client folder's name (after its number) and the admin slug the sync gives it. */
export function folderName(name) {
  return line(String(name || '').replace(/[\\/:*?"<>|#^[\]]/g, ' '), 80).replace(/^\.+/, '') || 'New client';
}
export const slugOf = folder => folder.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** First and last name from one "Name" box on the card. */
export function splitName(full) {
  const parts = line(full, 120).split(' ').filter(Boolean);
  if (!parts.length) return { first: '', last: '' };
  return { first: parts[0], last: parts.slice(1).join(' ') };
}

/** What the form shows before Lewis changes anything, from the card. */
export function prefill(deal, today) {
  const { first, last } = splitName(deal.contact);
  return {
    name: line(deal.name, 120), first, last, email: line(deal.email, 160),
    address1: '', address2: '', city: '', postcode: '',
    terms: DEFAULT_TERMS, date: today,
    fees: (deal.values || []).filter(v => Number(v.amount) > 0).map(v => ({ id: v.id, label: v.label || 'Fee', amount: Number(v.amount), basis: v.basis || 'one-off', tick: v.basis !== 'daily' })),
    reference: line((deal.values || []).find(v => Number(v.amount) > 0 && v.basis !== 'daily')?.label || '', 100),
  };
}

/** The form, checked against the card. Returns { value } or { error } (Copy Desk X61, X62). */
export function cleanSetup(b, deal) {
  b = b || {};
  const v = {
    name: line(b.name, 120), first: line(b.first, 60), last: line(b.last, 60), email: line(b.email, 160).toLowerCase(),
    address1: line(b.address1, 120), address2: line(b.address2, 120), city: line(b.city, 60), postcode: line(b.postcode, 12).toUpperCase(),
    reference: line(b.reference, 100), useContactId: UUID.test(String(b.useContactId || '')) ? String(b.useContactId) : null,
    invoice: b.invoice !== false, send: b.send === true,
  };
  for (const [k, label] of [['name', 'business name'], ['first', 'first name'], ['email', 'email for invoices'], ['address1', 'first line of the address'], ['city', 'town or city'], ['postcode', 'postcode']]) {
    if (!v[k]) return { error: 'Enter the ' + label + '.', field: k };
  }
  if (!EMAIL.test(v.email)) return { error: 'Enter the email for invoices.', field: 'email' };
  const terms = b.terms === '' || b.terms == null ? DEFAULT_TERMS : Number(b.terms);
  if (!(Number.isInteger(terms) && terms >= 0 && terms <= 120)) return { error: 'Enter the payment terms as days, 0 to 120.', field: 'terms' };
  v.terms = terms;
  v.date = DAY.test(String(b.date || '')) ? String(b.date) : null;
  if (v.invoice && !v.date) return { error: 'Enter the invoice date.', field: 'date' };
  const fees = (deal.values || []).filter(f => Number(f.amount) > 0);
  const ticked = Array.isArray(b.fees) ? b.fees.map(String) : [];
  v.lines = v.invoice ? fees.filter(f => ticked.includes(f.id)).map(f => ({ label: line(f.label, 200) || 'Fee', amount: round2(Number(f.amount)), basis: f.basis || 'one-off' })) : [];
  if (v.invoice && !v.lines.length) return { error: 'Tick a fee or set up without an invoice.', field: 'fees' };
  if (!v.invoice) v.send = false;
  v.total = round2(v.lines.reduce((t, l) => t + l.amount, 0));
  v.due = v.invoice ? addDays(v.date, v.terms) : null;
  v.monthly = round2(fees.filter(f => f.basis === 'monthly').reduce((t, f) => t + Number(f.amount), 0));
  return { value: v };
}

/** The Xero contact: billing (POBOX) address, the client's sales payment terms. */
export function contactPayload(v, contactId) {
  const c = {
    Name: v.name, FirstName: v.first, LastName: v.last, EmailAddress: v.email,
    Addresses: [{ AddressType: 'POBOX', AttentionTo: [v.first, v.last].filter(Boolean).join(' '), AddressLine1: v.address1, AddressLine2: v.address2, City: v.city, PostalCode: v.postcode, Country: 'United Kingdom' }],
    PaymentTerms: { Sales: { Day: v.terms, Type: 'DAYSAFTERBILLDATE' } },
  };
  if (contactId) c.ContactID = contactId;
  return { Contacts: [c] };
}

const BASIS_WORDS = { 'one-off': '', monthly: ' (monthly)', daily: ' (day rate)' };
/** The first invoice: one line a ticked fee, no VAT, Brand = Phillips.; approved when it is to be emailed. */
export function invoicePayload(v, contactId) {
  return { Invoices: [{
    Type: 'ACCREC', Contact: { ContactID: contactId }, Date: v.date, DueDate: v.due, LineAmountTypes: 'NoTax',
    Reference: v.reference || undefined, Status: v.send ? 'AUTHORISED' : 'DRAFT',
    LineItems: v.lines.map(l => ({ Description: 'Phillips.: ' + l.label + BASIS_WORDS[l.basis || 'one-off'], Quantity: 1, UnitAmount: l.amount, AccountCode: ACCOUNT, TaxType: TAX, Tracking: [BRAND] })),
  }] };
}

/** The client's Billing card here: the monthly fee if the deal has one, otherwise the one-off total. */
export function billingFrom(v, contactId, contactName, number) {
  const monthly = v.monthly > 0;
  return {
    fee: monthly ? v.monthly : (v.total || null), cadence: monthly ? 'monthly' : (v.total ? 'one-off' : 'none'),
    day: monthly && v.date ? Number(v.date.slice(8, 10)) : null, start: v.date || londonToday(), end: null,
    xeroContactId: contactId, xeroContactName: contactName, terms: v.terms,
    note: number ? 'Set up from the deal card. First invoice ' + number + '.' : 'Set up from the deal card.',
  };
}

/** One Xero contact to offer, if exactly one has the card's name or email. */
export function pickMatch(contacts, name, email) {
  const n = line(name, 120).toLowerCase(), e = line(email, 160).toLowerCase();
  const hits = (contacts || []).filter(c => c && c.ContactStatus !== 'ARCHIVED' && ((n && String(c.Name || '').trim().toLowerCase() === n) || (e && String(c.EmailAddress || '').trim().toLowerCase() === e)));
  const ids = [...new Set(hits.map(c => c.ContactID))];
  return ids.length === 1 ? { id: ids[0], name: hits[0].Name } : null;
}

/** The vault path of the card's prospect note, from its obsidian:// link. */
export function notePathOf(deal) {
  const link = deal && deal.note && deal.note.link;
  if (!link) return null;
  try { const f = new URL(link).searchParams.get('file'); return f ? f + '.md' : null; } catch { return null; }
}

async function keyOf(parts) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(parts)));
  return [...new Uint8Array(bytes)].slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join('');
}

export const contactLink = id => 'https://go.xero.com/Contacts/View/' + id;
export const invoiceLink = id => 'https://go.xero.com/AccountsReceivable/View.aspx?InvoiceID=' + id;

// ---------- the routes ----------

async function stateOf(env, id, deal, session) {
  const [setups, index] = await Promise.all([getJSON(env, SETUPS, {}), getJSON(env, INDEX, null)]);
  const setup = setups[id] || null;
  if (setup && setup.slug && index && Array.isArray(index.clients)) {
    const c = index.clients.find(x => x.slug === setup.slug);
    setup.folderMade = c ? c.folder : null;
  }
  return {
    xero: { connected: !!session.connected, canWrite: !!session.canWrite, connectUrl: '/admin/xero/connect' },
    setup: setup && { ...setup, contactUrl: setup.contactId ? contactLink(setup.contactId) : null, invoiceUrl: setup.invoiceId ? invoiceLink(setup.invoiceId) : null },
    prefill: prefill(deal, londonToday()),
  };
}

async function findContact(session, name, email) {
  if (!session.canWrite) return null;
  try {
    const terms = [...new Set([line(name, 50), line(email, 50)].filter(Boolean))];
    const seen = [];
    for (const t of terms) {
      const r = await session.call('GET', '/Contacts?summaryOnly=true&searchTerm=' + encodeURIComponent(t));
      seen.push(...(r.Contacts || []));
    }
    return pickMatch(seen, name, email);
  } catch { return null; }
}

export async function xeroSetup(request, path, env, who) {
  const m = path.match(PATH);
  if (!m) return json({ error: 'Not found' }, 404);
  const id = m[1];
  const deal = await dealById(env, id);
  if (!deal) return json({ error: 'That card is no longer on the board.' }, 404);
  const session = await xeroSession(env);

  if (request.method === 'GET') {
    const out = await stateOf(env, id, deal, session);
    if (!out.setup || !out.setup.contactId) out.match = await findContact(session, deal.name, deal.email);
    return json(out);
  }
  if (request.method !== 'POST') return json({ error: 'Not found' }, 404);
  if (!session.connected) return json({ error: "Xero isn't connected. Connect it to set up clients here.", code: 'not-connected' }, 409);
  if (!session.canWrite) return json({ error: "The admin's Xero connection is read-only. Reconnect it to add contacts and invoices.", code: 'read-only' }, 409);

  let input = {};
  try { input = await request.json(); } catch { /* empty */ }
  const setups = await getJSON(env, SETUPS, {});
  const rec = setups[id] || { dealId: id };
  // the contact is in Xero already: its details come from the record, only the invoice fields from the form
  if (rec.contactId && rec.form) input = { ...input, ...rec.form, useContactId: null };
  const c = cleanSetup(input, deal);
  if (c.error) return json({ error: c.error, field: c.field }, 400);
  const v = c.value;
  const save = async () => { rec.updatedAt = new Date().toISOString(); setups[id] = rec; await putJSON(env, SETUPS, setups); };
  if (rec.invoiceId && v.invoice && (rec.sentAt || !v.send)) return json({ error: 'This deal already has its first invoice in Xero.', ...(await stateOf(env, id, deal, session)) }, 409);

  // 1. the contact (made, or the one already there brought up to date)
  if (!rec.contactId) {
    try {
      const body = contactPayload(v, v.useContactId);
      const r = await session.call(v.useContactId ? 'POST' : 'PUT', '/Contacts', body, await keyOf([id, 'contact', body]));
      const ct = r.Contacts && r.Contacts[0];
      if (!ct || !ct.ContactID) throw new Error('Xero sent no contact back.');
      Object.assign(rec, { contactId: ct.ContactID, contactName: ct.Name || v.name, at: new Date().toISOString(), by: who || null, terms: v.terms,
        form: { name: v.name, first: v.first, last: v.last, email: v.email, address1: v.address1, address2: v.address2, city: v.city, postcode: v.postcode, terms: v.terms } });
      await save();
    } catch (e) {
      return json({ error: "Xero didn't accept this: " + e.message + ' Nothing was emailed.', step: 'contact' }, 502);
    }
  }

  // 2. the first invoice
  if (v.invoice && !rec.invoiceId) {
    try {
      const body = invoicePayload(v, rec.contactId);
      const r = await session.call('PUT', '/Invoices', body, await keyOf([id, 'invoice', body]));
      const inv = r.Invoices && r.Invoices[0];
      if (!inv || !inv.InvoiceID) throw new Error('Xero sent no invoice back.');
      Object.assign(rec, { invoiceId: inv.InvoiceID, number: inv.InvoiceNumber || '', total: Number(inv.Total != null ? inv.Total : v.total), date: v.date, due: v.due, status: inv.Status || (v.send ? 'AUTHORISED' : 'DRAFT') });
      await save();
    } catch (e) {
      return json({ error: 'Contact saved in Xero. Invoice not created: ' + e.message + ' Try again to create it.', step: 'invoice', ...(await stateOf(env, id, deal, session)) }, 502);
    }
  }

  // 3. Xero emails it (only "emailed" once Xero has accepted the email call)
  if (v.send && rec.invoiceId && !rec.sentAt) {
    try {
      if (rec.status === 'DRAFT') {
        await session.call('POST', '/Invoices/' + rec.invoiceId, { Invoices: [{ InvoiceID: rec.invoiceId, Status: 'AUTHORISED' }] }, await keyOf([id, 'approve', rec.invoiceId]));
        rec.status = 'AUTHORISED'; await save();
      }
      await session.call('POST', '/Invoices/' + rec.invoiceId + '/Email', {}, await keyOf([id, 'email', rec.invoiceId]));
      rec.sentAt = new Date().toISOString(); rec.sentTo = v.email;
      await save();
    } catch (e) {
      return json({ error: 'Invoice ' + (rec.number || '') + " is in Xero but wasn't emailed: " + e.message + ' Send it from Xero.', step: 'email', ...(await stateOf(env, id, deal, session)) }, 502);
    }
  }

  // 4. the Billing card here, and the client folder at the next sync
  const folder = rec.folder || folderName(v.name);
  rec.folder = folder; rec.slug = slugOf(folder);
  const [billing, wanted] = await Promise.all([getJSON(env, BILLING, {}), getJSON(env, NEW_CLIENTS, {})]);
  billing[rec.slug] = { ...(billing[rec.slug] || {}), ...billingFrom(v, rec.contactId, rec.contactName, rec.number), updatedAt: new Date().toISOString() };
  wanted[rec.slug] = wanted[rec.slug] || {
    folder, name: v.name, dealId: id, notePath: notePathOf(deal), requestedAt: new Date().toISOString(),
    contact: [v.first, v.last].filter(Boolean).join(' '), email: v.email,
    address: [v.address1, v.address2, v.city, v.postcode].filter(Boolean).join(', '), website: line(deal.website, 200),
    terms: v.terms, invoice: rec.number ? { number: rec.number, total: rec.total, date: rec.date, due: rec.due, sent: !!rec.sentAt } : null,
    xeroContactId: rec.contactId,
  };
  await Promise.all([putJSON(env, BILLING, billing), putJSON(env, NEW_CLIENTS, wanted)]);
  await save();
  return json({ ok: true, ...(await stateOf(env, id, deal, session)) });
}

// node cloudflare/test/xero-setup.test.mjs
import assert from 'node:assert/strict';
import { addDays, folderName, slugOf, splitName, prefill, cleanSetup, contactPayload, invoicePayload, billingFrom, pickMatch, notePathOf, DEFAULT_TERMS } from '../src/xero-setup.js';
import { canWrite, cleanBilling } from '../src/client-billing.js';

const deal = {
  id: 'd_0123456789abcdef', name: 'Example Salon', contact: 'Jo Ann Example', email: 'jo@examplesalon.co.uk', website: 'examplesalon.co.uk',
  values: [{ id: 'f1', label: 'Set-up', amount: 600, basis: 'one-off' }, { id: 'f2', label: 'Monthly management', amount: 450, basis: 'monthly' }, { id: 'f3', label: 'Extra days', amount: 625, basis: 'daily' }],
  note: { link: 'obsidian://open?vault=My%20Brain&file=03_Clients%2F00_Prospects%2FExample%20Salon' },
};

// dates and names
assert.equal(addDays('2026-12-17', 7), '2026-12-24');
assert.equal(addDays('2026-12-28', 7), '2027-01-04');
assert.equal(addDays('2026-12-17', 0), '2026-12-17');
assert.equal(folderName('Vassel Creative'), 'Vassel Creative');
assert.equal(folderName('A/B: Co*'), 'A B Co');
assert.equal(slugOf('Vassel Creative'), 'vassel-creative'); // as the sync makes it from "05_Vassel Creative"
assert.deepEqual(splitName('Jo Ann Example'), { first: 'Jo', last: 'Ann Example' });
assert.deepEqual(splitName(''), { first: '', last: '' });
assert.equal(notePathOf(deal), '03_Clients/00_Prospects/Example Salon.md');
assert.equal(notePathOf({}), null);

// prefill: card details, 7 days, day-rate fees not ticked
const pf = prefill(deal, '2026-12-17');
assert.equal(pf.terms, DEFAULT_TERMS); assert.equal(pf.terms, 7);
assert.equal(pf.first, 'Jo'); assert.equal(pf.email, 'jo@examplesalon.co.uk');
assert.deepEqual(pf.fees.map(f => f.tick), [true, true, false]);

// the form
const good = { name: 'Example Salon', first: 'Jo', last: 'Example', email: 'Jo@ExampleSalon.co.uk', address1: '12 High Street', city: 'Ely', postcode: 'cb7 4aa', terms: '7', date: '2026-12-17', fees: ['f1'], send: true };
const v = cleanSetup(good, deal).value;
assert.equal(v.email, 'jo@examplesalon.co.uk'); assert.equal(v.postcode, 'CB7 4AA');
assert.equal(v.total, 600); assert.equal(v.due, '2026-12-24'); assert.equal(v.monthly, 450); assert.equal(v.send, true);
assert.equal(cleanSetup({ ...good, terms: '' }, deal).value.terms, 7);
assert.equal(cleanSetup({ ...good, terms: 30 }, deal).value.due, '2027-01-16');
assert.equal(cleanSetup({ ...good, city: '' }, deal).error, 'Enter the town or city.');
assert.equal(cleanSetup({ ...good, email: 'nope' }, deal).field, 'email');
assert.ok(cleanSetup({ ...good, terms: 200 }, deal).error);
assert.ok(cleanSetup({ ...good, terms: 1.5 }, deal).error);
assert.equal(cleanSetup({ ...good, fees: [] }, deal).error, 'Tick a fee or set up without an invoice.');
assert.equal(cleanSetup({ ...good, fees: ['nope'] }, deal).field, 'fees'); // only fees on the card count
const none = cleanSetup({ ...good, invoice: false, fees: [] }, deal).value;
assert.equal(none.send, false); assert.equal(none.lines.length, 0); assert.equal(none.due, null);
assert.equal(cleanSetup({ ...good, useContactId: 'x' }, deal).value.useContactId, null);

// Xero bodies
const cp = contactPayload(v, null).Contacts[0];
assert.deepEqual(cp.PaymentTerms, { Sales: { Day: 7, Type: 'DAYSAFTERBILLDATE' } });
assert.equal(cp.Addresses[0].AddressType, 'POBOX'); assert.equal(cp.Addresses[0].AttentionTo, 'Jo Example');
assert.equal(cp.ContactID, undefined);
assert.equal(contactPayload(v, '7a51774f-5726-4eb0-84ef-72f650aa8282').Contacts[0].ContactID, '7a51774f-5726-4eb0-84ef-72f650aa8282');
const ip = invoicePayload(v, 'c1').Invoices[0];
assert.equal(ip.Status, 'AUTHORISED'); assert.equal(ip.LineAmountTypes, 'NoTax'); assert.equal(ip.DueDate, '2026-12-24');
assert.deepEqual(ip.LineItems[0], { Description: 'Phillips.: Set-up', Quantity: 1, UnitAmount: 600, AccountCode: '200', TaxType: 'NONE', Tracking: [{ Name: 'Brand', Option: 'Phillips.' }] });
assert.equal(invoicePayload({ ...v, send: false }, 'c1').Invoices[0].Status, 'DRAFT');
const v2 = cleanSetup({ ...good, fees: ['f2'] }, deal).value;
assert.equal(invoicePayload(v2, 'c1').Invoices[0].LineItems[0].Description, 'Phillips.: Monthly management (monthly)');

// the Billing card: monthly fee wins, else the one-off total; it passes the billing form's own check
const b = billingFrom(v, '7a51774f-5726-4eb0-84ef-72f650aa8282', 'Example Salon', 'PG-2026-003');
assert.equal(b.cadence, 'monthly'); assert.equal(b.fee, 450); assert.equal(b.day, 17); assert.equal(b.terms, 7);
assert.ok(cleanBilling(b).value);
const oneOffDeal = { ...deal, values: [deal.values[0]] };
const b2 = billingFrom(cleanSetup(good, oneOffDeal).value, '7a51774f-5726-4eb0-84ef-72f650aa8282', 'X', 'PG-1');
assert.equal(b2.cadence, 'one-off'); assert.equal(b2.fee, 600); assert.equal(b2.day, null);

// matching an existing contact: one exact hit only
const list = [{ ContactID: 'a', Name: 'Example Salon', EmailAddress: '' }, { ContactID: 'b', Name: 'Other', EmailAddress: 'x@y.co' }];
assert.deepEqual(pickMatch(list, 'example salon', ''), { id: 'a', name: 'Example Salon' });
assert.equal(pickMatch(list, 'Example Salon', 'x@y.co'), null); // two different contacts
assert.equal(pickMatch(list, 'Nobody', ''), null);
assert.equal(pickMatch([{ ContactID: 'a', Name: 'Example Salon', ContactStatus: 'ARCHIVED' }], 'Example Salon', ''), null);

// write scopes
assert.equal(canWrite('offline_access accounting.invoices.read accounting.contacts.read'), false);
assert.equal(canWrite('offline_access accounting.invoices accounting.contacts accounting.invoices.read'), true);
assert.equal(canWrite(undefined), false);

console.log('xero-setup: all passed');

// ---------- the route, against a fake Xero ----------
import { xeroSetup } from '../src/xero-setup.js';
import { seal } from '../src/seal.js';

function store() {
  const m = new Map();
  return { m, async get(k) { if (!m.has(k)) return null; const t = m.get(k); return { json: async () => JSON.parse(t), etag: 'e' }; }, async put(k, v) { m.set(k, typeof v === 'string' ? v : String(v)); }, async delete(k) { m.delete(k); } };
}
const key = Buffer.alloc(32, 7).toString('base64');
async function setupEnv(scope) {
  const BLOBS = store();
  await BLOBS.put('admin/pipeline.json', JSON.stringify({ deals: [{ ...deal, stage: 'Won', note: undefined }] }));
  await BLOBS.put('admin/clients-index.json', JSON.stringify({ clients: [], prospects: [] }));
  await BLOBS.put('admin/xero.json', JSON.stringify({ tenantId: 't1', tenantName: 'Phillips Group', sealed: await seal(key, { access: 'a', refresh: 'r', expires_at: Date.now() + 3600e3, scope }) }));
  return { BLOBS, XERO_CLIENT_ID: 'id', XERO_CLIENT_SECRET: 'secret', XERO_TOKEN_KEY: key };
}
let calls = [], failOn = null;
globalThis.fetch = async (url, init = {}) => {
  const u = String(url), method = init.method || 'GET';
  calls.push({ method, path: u.replace('https://api.xero.com/api.xro/2.0', ''), key: init.headers && init.headers['Idempotency-Key'], body: init.body ? JSON.parse(init.body) : null });
  const reply = (status, body) => new Response(body === null ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  if (failOn && u.includes(failOn.path) && method === failOn.method) { failOn = null; return reply(400, { Elements: [{ ValidationErrors: [{ Message: 'Something is wrong' }] }] }); }
  if (u.includes('/Contacts?')) return reply(200, { Contacts: [] });
  if (u.endsWith('/Contacts')) return reply(200, { Contacts: [{ ContactID: '11111111-1111-4111-8111-111111111111', Name: 'Example Salon' }] });
  if (u.endsWith('/Invoices') && method === 'PUT') return reply(200, { Invoices: [{ InvoiceID: '22222222-2222-4222-8222-222222222222', InvoiceNumber: 'PG-2026-003', Total: 600, Status: 'AUTHORISED' }] });
  if (u.endsWith('/Email')) return new Response(null, { status: 204 });
  return reply(404, { Message: 'no' });
};
const req = (method, body) => new Request('https://www.phillips-uk.com/admin/api/xero/setup/' + deal.id, { method, body: body ? JSON.stringify(body) : undefined, headers: { 'Content-Type': 'application/json' } });
const P = '/admin/api/xero/setup/' + deal.id;

// read-only connection: the card asks for a reconnect, and nothing is written
{
  const env = await setupEnv('offline_access accounting.invoices.read accounting.contacts.read');
  const g = await (await xeroSetup(req('GET'), P, env, 'me')).json();
  assert.equal(g.xero.connected, true); assert.equal(g.xero.canWrite, false); assert.equal(g.prefill.terms, 7);
  calls = [];
  const r = await xeroSetup(req('POST', good), P, env, 'me');
  assert.equal(r.status, 409); assert.equal((await r.json()).code, 'read-only'); assert.equal(calls.length, 0);
}
// full run: contact, invoice approved, emailed, Billing card, folder request
{
  const env = await setupEnv('offline_access accounting.invoices accounting.contacts');
  calls = [];
  const r = await xeroSetup(req('POST', good), P, env, 'me');
  const out = await r.json();
  assert.equal(r.status, 200, JSON.stringify(out));
  assert.deepEqual(calls.map(c => c.method + ' ' + c.path), ['PUT /Contacts', 'PUT /Invoices', 'POST /Invoices/22222222-2222-4222-8222-222222222222/Email']);
  assert.ok(calls.every(c => c.key && c.key.length === 32));
  assert.equal(out.setup.number, 'PG-2026-003'); assert.ok(out.setup.sentAt); assert.equal(out.setup.due, '2026-12-24');
  const billing = JSON.parse(env.BLOBS.m.get('admin/client-billing.json'));
  assert.equal(billing['example-salon'].xeroContactId, '11111111-1111-4111-8111-111111111111'); assert.equal(billing['example-salon'].terms, 7);
  const wanted = JSON.parse(env.BLOBS.m.get('admin/new-clients.json'));
  assert.equal(wanted['example-salon'].folder, 'Example Salon'); assert.equal(wanted['example-salon'].invoice.sent, true);
  // pressing it again adds nothing
  calls = [];
  const again = await xeroSetup(req('POST', good), P, env, 'me');
  assert.equal(again.status, 409); assert.equal(calls.filter(c => c.method !== 'GET').length, 0);
}
// the invoice fails: contact kept, retry makes only the invoice
{
  const env = await setupEnv('offline_access accounting.invoices accounting.contacts');
  calls = []; failOn = { method: 'PUT', path: '/Invoices' };
  const r = await xeroSetup(req('POST', { ...good, send: false }), P, env, 'me');
  const out = await r.json();
  assert.equal(r.status, 502); assert.equal(out.step, 'invoice'); assert.match(out.error, /^Contact saved in Xero\. Invoice not created: Something is wrong/);
  calls = [];
  const r2 = await xeroSetup(req('POST', { ...good, send: false }), P, env, 'me');
  assert.equal(r2.status, 200);
  assert.deepEqual(calls.map(c => c.method + ' ' + c.path), ['PUT /Invoices']);
  assert.equal(calls[0].body.Invoices[0].Status, 'DRAFT');
}
// the contact fails: nothing emailed, says so
{
  const env = await setupEnv('offline_access accounting.invoices accounting.contacts');
  failOn = { method: 'PUT', path: '/Contacts' };
  const out = await (await xeroSetup(req('POST', good), P, env, 'me')).json();
  assert.match(out.error, /^Xero didn't accept this: Something is wrong Nothing was emailed\.$/);
}
// the email fails: invoice kept, said plainly, a retry only emails
{
  const env = await setupEnv('offline_access accounting.invoices accounting.contacts');
  failOn = { method: 'POST', path: '/Email' };
  const out = await (await xeroSetup(req('POST', good), P, env, 'me')).json();
  assert.equal(out.step, 'email'); assert.match(out.error, /^Invoice PG-2026-003 is in Xero but wasn't emailed/);
  calls = [];
  assert.equal((await xeroSetup(req('POST', good), P, env, 'me')).status, 200);
  assert.deepEqual(calls.map(c => c.method + ' ' + c.path), ['POST /Invoices/22222222-2222-4222-8222-222222222222/Email']);
}
// a bad form never reaches Xero
{
  const env = await setupEnv('offline_access accounting.invoices accounting.contacts');
  calls = [];
  const r = await xeroSetup(req('POST', { ...good, postcode: '' }), P, env, 'me');
  assert.equal(r.status, 400); assert.equal((await r.json()).field, 'postcode'); assert.equal(calls.length, 0);
}
console.log('xero-setup route: all passed');
// set up without an invoice, then raise one later with only the invoice fields: the contact's details come from the record
{
  const env = await setupEnv('offline_access accounting.invoices accounting.contacts');
  calls = [];
  assert.equal((await xeroSetup(req('POST', { ...good, invoice: false, fees: [] }), P, env, 'me')).status, 200);
  assert.deepEqual(calls.map(c => c.method + ' ' + c.path), ['PUT /Contacts']);
  calls = [];
  const r = await xeroSetup(req('POST', { invoice: true, send: false, fees: ['f1'], date: '2026-12-20', reference: 'Set-up' }), P, env, 'me');
  assert.equal(r.status, 200, JSON.stringify(await r.clone().json()));
  assert.deepEqual(calls.map(c => c.method + ' ' + c.path), ['PUT /Invoices']);
  assert.equal(calls[0].body.Invoices[0].DueDate, '2026-12-27');
}
console.log('xero-setup later invoice: passed');

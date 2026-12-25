#!/usr/bin/env node
// preview-admin.cjs: the admin (/admin) on this Mac with made-up data, for looking at it and for the design check
// (scripts/check-admin-system.cjs). Every name, company and figure here is an "Example ..." sample: no real client,
// prospect, invoice or subscriber, no secrets, no Worker, nothing sent anywhere, no cost. It serves:
//   /admin                 cloudflare/private/admin.html, as the Worker does
//   /admin/site/editor.*   the Editor's script and styles from the Site Platform repo (SITE_PLATFORM, or found beside this one)
//   /admin/api/...         answers in the shapes cloudflare/src/admin.js and its modules return (writes change the
//                          in-memory sample only, so buttons can be tried)
//   everything else        the repo's static files (fonts, logo, favicon), and a stand-in page for the tool reports
//   node scripts/preview-admin.cjs              http://127.0.0.1:8791/admin
//   node scripts/preview-admin.cjs --port 8792
// Admin Kit build, Lewis "Yes build it" 26 Nov 2026 (Obsidian 01_Phillips/03_Portfolio/Admin on the Kit (draft).md).
'use strict';
const fs = require('fs'), path = require('path'), http = require('http');
const ROOT = path.join(__dirname, '..');
// The Editor lives on the Site Platform (site-platform src/editor/, stage E0, 16 Dec 2026): SITE_PLATFORM names that repo,
// otherwise it is looked for beside this one (CODE/site-platform, ~/Developer or ~/Projects).
const EDITOR_DIR = path.join(process.env.SITE_PLATFORM || [path.join(ROOT, '..', 'site-platform'), path.join(require('os').homedir(), 'Developer', 'site-platform'), path.join(require('os').homedir(), 'Projects', 'site-platform')].find(d => fs.existsSync(path.join(d, 'src', 'editor'))) || '', 'src', 'editor');
let SITE_LAYOUT = null; // the example page's moved and hidden parts
// stage E6: example pictures (the repo's own photos, words illustrative) and site details (illustrative values)
const SITE_PICS = [
  { id: '/images/profile.jpg', src: '/images/profile.jpg', alt: 'An example photo of the owner, for the About page', built: true, uses: [{ path: '/', page: 'Home', part: 'Top of the page', field: 'hero.photo' }, { path: '/about', page: 'About', part: 'Top of the page', field: 'hero.photo' }, { path: '/web-design', page: 'Web design', part: 'Top of the page', field: 'hero.photo' }], pages: 3, removable: false },
  { id: '/images/home/ely-2000.jpg', src: '/images/home/ely-2000.jpg', alt: 'An example view of a cathedral above the trees', built: true, uses: [{ path: '/', page: 'Home', part: 'Two ways to work', field: 'ways.photo' }], pages: 1, removable: false },
  { id: '/images/home/shops.jpg', src: '/images/home/shops.jpg', alt: 'An example street of shops', built: true, uses: [{ path: '/about', page: 'About', part: 'Where I work', field: 'where.photo' }], pages: 1, removable: false },
  { id: '/images/home/hair-beauty.jpg', src: '/images/home/hair-beauty.jpg', alt: 'An example photo of a salon', built: true, uses: [{ path: '/web-design', page: 'Web design', part: 'Who it is for', field: 'who.photo' }], pages: 1, removable: false },
  { id: '/images/home/ely-1000.jpg', src: '/images/home/ely-1000.jpg', alt: 'An example smaller copy of the cathedral photo', built: true, uses: [{ path: '/privacy', page: 'Privacy', part: '', field: 'top.photo' }], pages: 1, removable: false },
  { id: 'lib:0123456789abcdef0123456789abcd01.jpg', src: '/images/notion-hq-cover.jpg', alt: '', width: 1500, height: 600, added: '2026-12-17T10:00:00Z', built: false, uses: [], pages: 0, removable: true },
  { id: 'lib:0123456789abcdef0123456789abcd02.jpg', src: '/images/notion-clients-cover.jpg', alt: 'An example picture added in the Editor', width: 1500, height: 600, added: '2026-12-16T10:00:00Z', built: false, uses: [], pages: 0, removable: true },
];
// a demo link's offer, checked by the Worker's own rules (cloudflare/src/offer.js)
const offerOf = async b => (b.pages || []).includes('fresh-window-services') && b.offer
  ? (await import('../cloudflare/src/offer.js')).cleanOffer(b.offer, { closes: b.until, from: b.from, today: new Date().toISOString().slice(0, 10) }) : {};
const SITE_GONE = [];
const SITE_DET = { name: 'Example Business.', phone: '', address: 'Example Town, Example County', areas: 'Example Town, Another Town and Example County', social: [{ site: 'LinkedIn', url: 'https://www.linkedin.com/in/example' }, { site: 'Google Business Profile', url: 'https://www.google.com/maps?cid=1234567890' }], coName: 'EXAMPLE COMPANY LIMITED', coNumber: '01234567', coOffice: '1 Example Street, Example Town, EX1 1EX' };
let SITE_DET_WAIT = false;
const detOut = errors => ({ values: SITE_DET, live: SITE_DET, built: SITE_DET, drafts: SITE_DET_WAIT ? 1 : 0, savedAt: SITE_DET_WAIT ? new Date().toISOString() : null, changed: SITE_DET_WAIT ? ['phone'] : [], logo: { drawn: true, src: '/logo/phillips-lockup.svg' }, sites: ['Facebook', 'Instagram', 'LinkedIn', 'X', 'YouTube', 'TikTok', 'Google Business Profile'], max: 6, errors });
let SITE_LIST = null, SITE_SET = null; // the example questions: order, hidden ones, words typed for added ones

// Long unbroken text (a run of 62+ characters with no space, hyphen or slash, so a browser has nowhere to break it: an
// address, an email, a reference) sits in the examples wherever written text shows, so the design check sees any place
// where a long word would run past a phone's edge or be cut off by its box (28 Nov 2026). Dropdowns get a long choice
// too, since a select is as wide as its longest choice.
const LONG_CHOICE = 'Example Holdings and Property Maintenance Group Limited (Cambridgeshire and Ely)';
const LONG_EMAIL = 'accountspayabledepartment@examplecompanynameholdingslimited.co.uk';
const LONG_SITE = 'https://www.examplebuildersandpropertymaintenancecambridgeshireandelylimited.co.uk/';
const LONG_REF = 'EXAMPLEREFERENCE0000000000000000000000000000000000000000000000000000';
const LONG_PATH = '/guides/exampleverylongguideaddresstotesthowpathswraponphonesandtablets/';
const LONG_READER = 'averylongexamplereadernamefortesting@examplesubscriberdomain.co.uk';
const LONG_DOMAIN = 'exampleverylongbusinessnameforthewebsitechecktestexample.co.uk';
const LONG_SEARCH = 'examplewebdesignpricecambridgeshireandelyfreewebsitecheckexample';
const LONG_ACCOUNT = 'exampleadminoverviewdashboardreadonly@exampleprojectuk.iam.gserviceaccount.com';
// the design check (check-admin-system.cjs) confirms each screen it checks shows its seeds, and that each unbroken seed is
// still 62+ characters with nowhere to break, so a seed that goes missing or gets shortened stops the check (28 Nov 2026)
const SEEDS = { CHOICE: LONG_CHOICE, EMAIL: LONG_EMAIL, SITE: LONG_SITE, REF: LONG_REF, PATH: LONG_PATH, READER: LONG_READER, DOMAIN: LONG_DOMAIN, SEARCH: LONG_SEARCH, ACCOUNT: LONG_ACCOUNT };
const DAY = 864e5;
const at = (days, h = 10, m = 0) => { const d = new Date(Date.now() + days * DAY); d.setHours(h, m, 0, 0); return d.toISOString(); };
const day = days => at(days).slice(0, 10);
const monday = n => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + 7 * n); return d.toISOString().slice(0, 10); };
const id16 = n => (n.toString(16) + '0123456789abcdef').slice(0, 16).padEnd(16, '0');

// eight weeks of Google Ads figures, oldest first, the last one the latest full week
// Editor E7: the Overview's example data (as the frames show it)
const OV_STATE = { look: 0, hidden: 0 };
const OV_AGO = h => new Date(Date.now() - h * 3600000).toISOString();
const OV_FEED = [
  { at: OV_AGO(0.2), who: 'You', text: 'changed your site details', open: null },
  { at: OV_AGO(0.5), who: 'You', text: 'added 2 pictures', open: null },
  { at: OV_AGO(0.8), who: 'You', text: 'saved a draft on About', open: '/about' },
  { at: OV_AGO(1.1), who: 'You', text: 'moved or hid parts on About', open: '/about' },
  { at: OV_AGO(30), who: 'Phillips.', text: 'added a new page: Shop fitting', open: '/example-new-page' },
];
function ovOut() {
  const steps = [{ id: 'details', done: true }, { id: 'pictures', done: true, n: 0 }, { id: 'home', done: false }, { id: 'publish', done: false }, { id: 'look', done: !!OV_STATE.look }];
  const done = steps.filter(s => s.done).length;
  return {
    list: { steps, done, all: false, hidden: !!OV_STATE.hidden, finished: false, justFinished: false },
    checks: [
      { kind: 'description', path: '/web-design', page: 'Web design' },
      { kind: 'title', path: '/local-seo', page: 'Local SEO' },
      { kind: 'pictures', n: 2 },
      { kind: 'footer', n: 1 },
    ],
    linksAt: '2026-12-15T08:00:00.000Z', recent: OV_FEED, more: true, details: true, pictures: true,
  };
}

function adsWeeks(cost, conv, value, trend) {
  return Array.from({ length: 8 }, (_, i) => {
    const k = 1 + trend * (i - 7) / 7, w = monday(i - 8);
    return { w, to: new Date(new Date(w).getTime() + 6 * DAY).toISOString().slice(0, 10), cost: Math.round(cost * k), conversions: Math.max(0, Math.round(conv * k)), value: value ? Math.round(value * k) : 0, clicks: Math.round(cost * k * 0.9), impressions: Math.round(cost * k * 21) };
  });
}

function fixtures() {
  const clients = [
    { slug: 'example-builders', name: 'Example Builders Ltd', status: 'Active · Google Ads', website: LONG_SITE, businessType: 'Builder', industry: 'Construction', overall: '8/10',
      health: [{ area: 'Conversion tracking', score: '9/10', status: 'Tags firing on the order page' }, { area: 'Budget pacing', score: '8/10', status: 'November spend against the plan' }, { area: 'Search terms', score: '6/10', status: 'Monthly review of what people searched' }],
      sections: [{ name: 'Weekly report', count: 4, items: [{ title: 'Week of ' + day(-9).slice(8) + ' Nov', date: day(-2), doc: id16(0xa1) }] }, { name: 'Search term review', count: 2, items: [{ title: 'October searches', date: day(-23), doc: id16(0xa2) }] }, { name: 'Tracking audit', count: 1, items: [{ title: 'Every tag checked', date: day(-14), doc: id16(0xa3) }] }],
      openTasks: ['Add negatives from the review', 'Check the tag on ' + LONG_SITE + 'thank-you'], openTaskCount: 2, profileDoc: id16(0xa4), brainDumpDoc: id16(0xa5), profileUpdated: day(-2),
      metrics: { ads: { currency: 'GBP', weeks: adsWeeks(1200, 31, 0, 0.3) } } },
    { slug: 'example-bakery', name: 'Example Bakery Ltd', status: 'Active · Google Ads and website', website: 'https://example-bakery.co.uk', businessType: 'Bakery', overall: '9/10',
      health: [{ area: 'Conversion tracking', score: '9/10', status: 'Orders counted' }], sections: [{ name: 'Weekly report', count: 6, items: [{ title: 'Week of 17 Nov', date: day(-2), doc: id16(0xb1) }] }],
      openTasks: ['Swap the December ads'], openTaskCount: 1, profileDoc: id16(0xb4), metrics: { ads: { currency: 'GBP', weeks: adsWeeks(900, 44, 3100, 0.1) } } },
    { slug: 'example-dental', name: 'Example Dental Practice', status: 'Active · Local search', website: 'https://example-dental.co.uk', businessType: 'Dentist', overall: '6/10',
      health: [{ area: 'Tracking', score: '5/10', status: 'The booking form is not counted' }], sections: [{ name: 'Tracking audit', count: 1, items: [{ title: 'Booking form', date: day(-12), doc: id16(0xc1) }] }],
      openTasks: ['Fix the booking form tag'], openTaskCount: 1, metrics: { ads: { currency: 'GBP', weeks: adsWeeks(700, 0, 0, -0.4).map((w, i) => i > 5 ? { ...w, conversions: 0 } : w) } } },
    { slug: 'example-garage', name: 'Example Garage Ltd', status: 'Active · Google Ads', website: 'https://example-garage.co.uk', businessType: 'Garage', overall: '8/10',
      health: [], sections: [{ name: 'Weekly report', count: 3, items: [{ title: 'Week of 17 Nov', date: day(-2), doc: id16(0xd1) }] }], openTasks: [], openTaskCount: 0, metrics: { ads: { currency: 'GBP', weeks: adsWeeks(600, 18, 0, 0.05) } } },
    { slug: 'example-florist', name: 'Example Florist', status: 'Onboarding · Shopping feed', website: 'https://example-florist.co.uk', businessType: 'Florist',
      health: [], sections: [], openTasks: ['Send the access request', 'Agree the first report day'], openTaskCount: 2 },
    { slug: 'example-plumbing', name: 'Example Plumbing Ltd', status: 'Active · Google Ads', website: 'https://example-plumbing.co.uk', businessType: 'Plumber', overall: '8/10',
      health: [{ area: 'Budget pacing', score: '8/10', status: 'On plan' }], sections: [{ name: 'Weekly report', count: 5, items: [{ title: 'Week of 17 Nov', date: day(-3), doc: id16(0xe1) }] }], openTasks: [], openTaskCount: 0, metrics: { ads: { currency: 'GBP', weeks: adsWeeks(1500, 52, 0, 0.5) } } },
    { slug: 'example-joinery', name: 'Example Joinery Ltd', status: 'Paused', businessType: 'Joiner', health: [], sections: [], openTasks: [], openTaskCount: 0 },
  ];
  const billing = {
    today: day(0),
    clients: {
      'example-builders': { fee: 400, cadence: 'monthly', day: 1, start: '2026-03-01', xeroContactId: 'x1', xeroContactName: 'Example Builders Ltd', deskId: 'ws_example01', deskName: 'Example Builders Ltd', money: { invoiced12m: 3600, paid12m: 3200, owed: 400, recent: [{ id: 'i1', number: 'INV-0042', total: 400, date: day(-25), due: day(5), status: 'AUTHORISED' }, { id: 'i2', number: 'INV-0037', total: 400, date: day(-56), due: day(-26), status: 'PAID' }] } },
      'example-bakery': { fee: 450, cadence: 'monthly', day: 1, start: '2026-06-01', xeroContactId: 'x2', xeroContactName: 'Example Bakery Ltd', money: { invoiced12m: 2700, paid12m: 2700, owed: 0, recent: [{ id: 'i3', number: 'INV-0041', total: 450, date: day(-25), due: day(-5), status: 'PAID' }] } },
      'example-dental': { fee: 350, cadence: 'monthly', day: 15, start: '2026-08-15' },
      'example-garage': { fee: 300, cadence: 'monthly', day: 1, start: '2026-09-01' },
      'example-florist': { fee: 250, cadence: 'monthly', day: 5, start: day(9) },
      'example-plumbing': { fee: 400, cadence: 'monthly', day: 1, start: '2026-10-01' },
      'example-joinery': { fee: 300, cadence: 'monthly', former: true, formerAt: at(-40) },
    },
    revenue: { monthly: 1900, payers: 5, upcoming: 250, nextStart: day(9), invoicedMonth: 2150, paidYear: 19400, owed: 400, overdue: 0, openCount: 1 },
    xero: { ready: true, connected: true, tenantName: 'Example Group Ltd', connectedAt: at(-30), syncedAt: at(0, 5, 15), lastError: null, untagged: 0, contacts: [{ id: 'x1', name: 'Example Builders Ltd' }, { id: 'x2', name: 'Example Bakery Ltd' }, { id: 'x3', name: 'Example Dental Practice' }, { id: 'x4', name: LONG_CHOICE }] },
  };
  // shared labels on the board (ids as the Worker makes them)
  const LBL = [{ id: 'l1a2b3c4d', name: 'Referral', colour: 'green' }, { id: 'l5e6f7a8b', name: 'Agency', colour: 'blue' }, { id: 'l9c0d1e2f', name: 'Ecommerce' }];
  const deal = (n, name, stage, o) => ({ id: 'd_' + id16(0x1000 + n), name, stage, rank: n, saved: true, values: [], pricing: 'all', comments: [], files: [], history: [{ to: 'Lead', at: at(-20) }], updatedAt: at(-3), ...o });
  const deals = [
    deal(1, 'Example Cafe Ltd', 'Lead', { contact: 'Sam Example', role: 'Owner', email: LONG_EMAIL, nextStep: 'Call back', nextDate: day(0), owner: 'Lewis Phillips', startDate: day(-3), dueDate: day(4), custom: { x100000: 'Referral', x100007: 600 }, labels: [LBL[0].id], checklist: [{ id: 'k0a0b01', text: 'Send the rate card', done: true }, { id: 'k0a0b02', text: 'Book the call', done: false }, { id: 'k0a0b03', text: 'Check their Google Ads account', done: false }], values: [{ id: 'f1', label: 'Google Ads set-up', amount: 600, basis: 'one-off' }] }),
    deal(2, 'Example Gym Ltd', 'Lead', { contact: 'Alex Example', nextStep: 'Reply to their enquiry about ' + LONG_SITE + 'contact-us/', website: LONG_SITE, values: [{ id: 'f2', label: 'Website and local search', amount: 1100, basis: 'one-off' }], source: 'Website Check' }),
    deal(3, 'Example Salon', 'Talking', { colour: 'orange', contact: 'Jo Example', nextStep: 'Meeting', nextDate: day(1), owner: 'Jo Example', startDate: day(1), dueDate: day(12), custom: { x10000e: 'Medium' }, labels: [LBL[1].id, LBL[2].id], values: [{ id: 'f3', label: 'Local search', amount: 4500, basis: 'monthly' }], comments: [{ id: 'c1', text: 'Wants to start in January. Their order ref is ' + LONG_REF, at: at(-4) }], /* every badge on, as Figma's board shows: they wrap under the value */ rateCard: { views: 3, createdAt: at(-5), link: 'http://127.0.0.1/rate-card?invite=example-salon' }, checklist: [{ id: 'k0a0c01', text: 'Send the rate card', done: true }, { id: 'k0a0c02', text: 'Book the meeting', done: true }, { id: 'k0a0c03', text: 'Draft the plan', done: false }, { id: 'k0a0c04', text: 'Price it', done: false }, { id: 'k0a0c05', text: 'Send the proposal', done: false }], files: [{ id: 'fl3', kind: 'file', name: 'Menu.pdf', type: 'application/pdf', size: 180000, at: at(-4) }], note: { link: 'obsidian://open?vault=Example&file=Example%20Salon', updated: at(-4) } }),
    deal(4, 'Example Vets Ltd', 'Talking', { contact: 'Pat Example', nextStep: 'Send the rate card', nextDate: day(-1), values: [{ id: 'f4', label: 'Google Ads', amount: 800, basis: 'monthly' }], rateCard: { views: 0, createdAt: at(-6), link: 'http://127.0.0.1/rate-card?invite=example' } }),
    deal(5, 'Example Hotel Ltd', 'Proposal drafted', { contact: 'Chris Example', nextStep: 'Finish the draft', nextDate: day(4), updatedAt: at(-18), labels: [LBL[2].id], values: [{ id: 'f5', label: 'Website rebuild', amount: 2400, basis: 'one-off' }], files: [{ id: 'fl1', kind: 'file', name: 'Brief.pdf', type: 'application/pdf', size: 240000, at: at(-5) }] }),
    deal(6, 'Example Brewery Ltd', 'Proposal sent', { contact: 'Robin Example', email: 'robin@example.com', nextStep: 'Follow up', nextDate: day(-2), values: [{ id: 'f6', label: 'Shopping feed', amount: 700, basis: 'one-off' }], history: [{ to: 'Lead', at: at(-20) }, { from: 'Talking', to: 'Proposal sent', at: at(-3, 15, 40) }], updatedAt: at(-3, 15, 40) }),
    deal(7, 'Example Opticians', 'Proposal sent', { contact: '', email: LONG_EMAIL, nextStep: 'Waiting on their reply', values: [{ id: 'f7', label: 'Google Ads', amount: 900, basis: 'one-off' }] }),
    deal(8, 'Example Estate Agents', 'Refining proposal', { contact: 'Kim Example', nextStep: 'Revised proposal with the second option priced on its own, plus the tracking audit as a one-off; they want it before their board meets on Thursday so the figures can go in the pack', nextDate: day(7), values: [{ id: 'f8', label: 'Ads and tracking', amount: 1300, basis: 'one-off' }] }),
    deal(9, 'Example Kitchens Ltd', 'Won', { contact: 'Dee Example', email: 'dee@example.com', values: [{ id: 'f9', label: 'Google Ads', amount: 500, basis: 'monthly' }] }),
    deal(10, 'Example Tutors', 'Lost', { contact: 'Mo Example', nextStep: 'Went with someone else' }),
    deal(11, 'Example Printers Ltd', 'Talking', { contact: 'Lee Example', nextStep: 'Wait for the new year', archivedAt: at(-2), labels: [LBL[0].id] }),
  ];
  const inv = (n, name, pages, o) => {
    const token = 'tok' + id16(0x2000 + n);
    const base = { token, name, note: '', createdAt: at(-10 - n), startsAt: at(-10 - n), expiresAt: at(20 + n * 3), state: 'active', archived: false, views: 0, previews: 0, browsers: 0, lastViewedAt: null, lastCountry: '', pages, pageViews: {}, ...o };
    base.links = Object.fromEntries(pages.map(k => [k, 'http://127.0.0.1:8791/' + k + '?invite=' + token])); base.link = base.links[pages[0]];
    return base;
  };
  const invites = [
    inv(1, 'Example Dental Practice', ['rate-card'], { views: 6, browsers: 1, lastViewedAt: at(0, 10, 12), lastCountry: 'GB', note: 'From the Ely meetup, ' + LONG_REF }),
    inv(2, 'Example Brewery Ltd', ['rate-card', 'search-desk'], { views: 9, browsers: 2, lastViewedAt: at(-3, 15, 2), lastCountry: 'GB', pageViews: { 'rate-card': 5, 'search-desk': 4 } }),
    inv(3, 'Example Florist', ['rate-card'], { views: 2, browsers: 1, lastViewedAt: at(-5), lastCountry: 'GB', expiresAt: at(1, 23, 59) }),
    inv(4, 'Example Opticians', ['search-desk'], {}),
    // a demo link with an offer, not opened yet, and one the client has opened (its offer is fixed)
    inv(8, 'Example Window Cleaning', ['fresh-window-services'], { startsAt: at(0, 0), expiresAt: at(28, 23, 0), offer: { kind: 'features', monthly: 40, extras: 15, build: 0, lastDay: day(14) }, offerFixed: false }),
    inv(9, 'Example Gutter Clearing', ['fresh-window-services'], { views: 2, browsers: 1, lastViewedAt: at(-1), lastCountry: 'GB', startsAt: at(-2), expiresAt: at(26, 23, 0), offer: { kind: 'build', monthly: 45, build: 995, lastDay: day(12) }, offerFixed: true }),
    inv(7, LONG_CHOICE, ['rate-card'], {}),
    inv(5, 'Example Hotel Ltd', ['monument'], { state: 'scheduled', startsAt: at(3), expiresAt: at(40) }),
    inv(6, 'Example Old Lead', ['rate-card'], { archived: true, archivedAt: at(-30), state: 'expired', views: 3, browsers: 1 }),
  ];
  const brief = {
    issues: [
      { date: monday(1), title: 'Google Ads changes for December', items: 6, webOnly: false, problems: [], status: 'draft', approvedAt: null, changedSinceApproval: false, publishedAt: null, sentAt: null, lastError: null, canSendNow: false },
      { date: monday(0), title: 'Search Console and local search', items: 5, webOnly: false, problems: [], status: 'sent', publishedAt: at(-2, 7), sentAt: at(-2, 7), changedSinceApproval: false, lastError: null, canSendNow: false },
      { date: monday(-1), title: 'Performance Max reports', items: 7, webOnly: false, problems: [], status: 'sent', publishedAt: at(-9, 7), sentAt: at(-9, 7), changedSinceApproval: false, lastError: null, canSendNow: false },
    ],
    subscribers: { confirmed: 41, pending: 3, others: 39, unsynced: 0 }, startedAt: at(-11, 7), list: { ok: true }, today: day(0),
  };
  // the week's LinkedIn posts (brief.js socialView), posted by hand until the LinkedIn app is set up: one marked as posted,
  // four ready; made-up words only
  const wk = monday(0), plus = k => { const d = new Date(wk + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + k); return d.toISOString().slice(0, 10); };
  const liPost = (k, tone, token, stack, headline, line, text, extra = {}) => ({ day: plus(k), tone, railDay: k + 1, card: { token, stack, headline, line }, alt: token + '. ' + stack + '. ' + headline,
    text, comment: 'Example source: https://example.com/', status: 'ready', changed: false, approvedAt: null, postedAt: null, url: null, manual: false, error: null, commentError: null, canApprove: true, canPostNow: true, ...extra });
  brief.social = { date: wk, number: 4, problems: [], stale: false, issue: { approved: true, published: true }, runHour: 8,
    linkedin: { ready: false, connected: false },
    posts: [
      liPost(0, 'copper', '1', 'thing this week', 'Write down two example numbers from your example report.', 'An example line under the headline.', 'Check example reference ' + LONG_REF + ' this week.', { status: 'posted', postedAt: at(-2, 7), manual: true, canApprove: false, canPostNow: false }),
      liPost(1, 'paper', '15', 'example deadline', 'An example deadline for example campaigns built by a tool.', 'Ask whoever builds yours.', 'Running example ads through a tool or an agency? Worth a check before the 15th.'),
      liPost(2, 'ink', 'AI', 'example guide', 'An example guide has moved into one place.', 'The old page now redirects there.', 'An example guide now lives in one place.'),
      liPost(3, 'paper', '0', 'example changes', 'An example policy is being reworded, not changed.', 'New wording, not a new rule.', 'Not every example change means work for you.'),
      liPost(4, 'ink', '4', 'changes this week', 'This week in four example lines, each with its source.', 'A new example issue every Monday.', 'This week, in four example lines.'),
    ] };
  // the other two card layouts: Marked up (with its picture, served below) and Cheat sheet; Monday went out as Marked up
  const marked = (headline, source) => ({ headline, source });
  const sheet = (kicker, headline, steps, why) => ({ kicker, headline, steps, why });
  const [pMon, pTue, pWed] = brief.social.posts;
  pMon.card.marked = marked('An example report now shows two new example numbers.', 'Example blog, 1 Dec 2026');
  pMon.card.sheet = sheet('The one thing this week', 'Two example numbers to write down.', ['Open the example report.', 'Find the two new numbers.', 'Write them down, with the date.'], 'Why now: an example update is due this month.');
  Object.assign(pMon, { layouts: ['type', 'marked', 'sheet'], layout: 'marked' });
  pTue.card.marked = marked('Example campaigns built by a tool need a new example declaration.', 'Example change log, recent changes');
  pTue.card.sheet = sheet('Example ads · deadline', 'Running example ads through a tool? Check this.', ['Ask who builds your example campaigns.', 'Check they add the example declaration.', 'Get it done before the 15th.'], 'Why now: from the 15th, campaigns without it are refused.');
  Object.assign(pTue, { layouts: ['type', 'marked', 'sheet'], layout: 'type' });
  pWed.card.sheet = sheet('Bookmark this', 'An example guide is in one place now.', ['Bookmark the example guide.', 'Nothing to change this week.', 'Planning changes? Read it first.'], 'Since 2 December: the old page redirects to it.');
  Object.assign(pWed, { layouts: ['type', 'sheet'], layout: 'sheet' });
  brief.social.posts.slice(3).forEach(x => Object.assign(x, { layouts: ['type'], layout: 'type' }));
  const subscribers = { pendingDays: 7, unsubscribes: { ok: true }, rows: [
    { email: LONG_READER, status: 'confirmed', createdAt: at(-1), confirmedAt: at(-1), location: 'home', page: '/', listSynced: true },
    { email: 'reader.two@example.com', status: 'pending', createdAt: at(-2), location: 'guide', page: '/guides/example/' },
    { email: 'reader.three@example.com', status: 'confirmed', createdAt: at(-12), confirmedAt: at(-12), location: 'google-ads-check', page: '/google-ads-audit', listSynced: true },
    { email: 'reader.four@example.com', status: 'unsubscribed', createdAt: at(-30), confirmedAt: at(-30), location: 'updates-hero', page: '/updates/' },
    { email: 'you@example.com', status: 'confirmed', createdAt: at(-15), confirmedAt: at(-15), location: 'home', page: '/', own: true, listSynced: true },
  ] };
  const weeks = Array.from({ length: 8 }, (_, i) => ({ week: monday(-i), cards: [3, 2, 4, 1, 2, 0, 1, 2][i], tools: { 'website-check': { completed: [12, 9, 14, 7, 8, 5, 6, 4][i], reused: i % 3, failed: 0, blocked: i === 0 ? { bot: 3, rate: 1 } : { bot: 2 } }, 'google-ads-check': { completed: [4, 3, 5, 2, 2, 1, 0, 1][i], blocked: {} } } }));
  const site = { audits: { total: 42, last7: 5, last30: 18 }, recent: [
    { domain: LONG_DOMAIN, score: 72, band: 'good', keyword: 'mot ely', auditedAt: at(-1), report: '/r/example1' },
    { domain: 'example-florist.co.uk', score: 58, band: 'fair', keyword: 'florist cambridge', auditedAt: at(-3), report: '/r/example2' },
    { domain: 'example-cafe.co.uk', score: 81, band: 'good', keyword: '', auditedAt: at(-6), report: null },
  ], checks: { last7: 3, last30: 5, reports: [
    { tool: 'ads', id: 'a'.repeat(32), at: at(-1), url: '/google-ads-audit/r/' + 'a'.repeat(32), kept: false, preview: true, fixes: 7, name: 'Example Auctions Ltd' },
    { tool: 'web', id: 'b'.repeat(32), at: at(-2), url: '/website-check/r/' + 'b'.repeat(32), kept: true, preview: false, fixes: 4, name: LONG_DOMAIN },
    { tool: 'web', id: 'c'.repeat(32), at: at(-4), url: '/website-check/r/' + 'c'.repeat(32), kept: false, preview: false, fixes: 9, name: 'example-florist.co.uk' },
    { tool: 'ads', id: 'd'.repeat(32), at: at(-9), url: '/google-ads-audit/r/' + 'd'.repeat(32), kept: false, preview: false, fixes: 3, name: 'Example Builders' },
    { tool: 'web', id: 'e'.repeat(32), at: at(-20), url: '/website-check/r/' + 'e'.repeat(32), kept: false, preview: false, fixes: null, name: 'example-cafe.co.uk' },
  ] } };
  const desk = { ready: true, companies: [{ id: 'ws_example01', name: 'Example Builders Ltd' }, { id: 'ws_example02', name: 'Example Bakery Ltd' }, { id: 'ws_example03', name: LONG_CHOICE }], health: { ws_example01: { id: 'ws_example01', currency: 'GBP', dataOk: true, dates: { from: day(-7), to: day(-1) }, link: 'https://www.phillips-uk.com/desk/', last30: { spend: 4800, conversions: 124, value: null },
    findings: [{ daily: true, head: 'Search terms to add as negatives', campaign: 'Search, Builders', money: 120, per: 'a month' }, { daily: true, head: 'Budget runs out before 3pm', campaign: 'Search, Extensions', money: 80, per: 'a week' }], summary: { count: 2, money: 200 } } } };
  const docs = {};
  for (const c of clients) for (const s of c.sections) for (const it of s.items) if (it.doc) docs[it.doc] = { title: it.title, date: it.date, path: '03_Clients/' + c.name + '/' + s.name + '/' + it.title + '.md', obsidian: 'obsidian://open?vault=Example', markdown: '# ' + it.title + '\n\nAn example report. Every figure on this page is made up.\n\n' + LONG_SITE + 'services/extensions-and-loft-conversions/\n\n## What changed\n\n- Spend held level on the week before.\n- Two new search terms added as negatives.\n\n| Campaign | Spend | Conversions |\n|---|---|---|\n| Search, Builders | £820 | 21 |\n| Search, Extensions | £380 | 10 |\n\n> **Next week**\n> Check the Christmas budget.\n' };
  // the data shape check's last result, in the shape cloudflare/src/shape-check.js stores (made-up rows only)
  const fld = (field, label, expect, examples = []) => ({ field, label, expect, count: examples.length, examples });
  const shape = { ranAt: at(0, 5, 15), by: 'daily', ms: 1840, calls: 3, tables: [
    { key: 'prospects', label: 'Prospects', where: 'Saved cards in the funnel (R2)', unit: ['card', 'cards'], checked: true, rows: deals.length, checkedAt: at(0, 5, 15), odd: 2, fields: [
      fld('id', 'Card ID', 'd_ and 16 letters or figures'), fld('name', 'Name', 'the company or person'),
      fld('stage', 'Stage', 'one of the seven stages on the board', [{ id: deals[6].id, name: deals[6].name, href: '#prospects/' + deals[6].id, found: '"Negotiating"' }]),
      fld('values', 'Fees', 'a list of fees, amounts as numbers', [{ id: deals[2].id, name: deals[2].name, href: '#prospects/' + deals[2].id, found: 'amount saved as text' }]),
      fld('nextDate', 'Next step date', 'empty or a date'), fld('email', 'Email', 'empty or an email address'), fld('lists', 'Comments, files, history', 'each a list')] },
    { key: 'accounts', label: 'Accounts', where: 'Visitors’ accounts (D1)', unit: ['account', 'accounts'], checked: true, rows: 37, checkedAt: at(0, 5, 15), odd: 0, fields: [
      fld('email', 'Email', 'a lower-case email address'), fld('created_at', 'Created', 'a date and time')] },
    { key: 'checks', label: 'Saved checks', where: 'Checks kept with an account (D1)', unit: ['check', 'checks'], checked: false, rowsRead: 0,
      reason: 'the read failed after 0 rows, even in small pieces (query took too long)', last: { checkedAt: at(-1, 5, 15), odd: 0, rows: 112 } },
  ] };
  // owners and custom fields for the Table and Timeline views (18 Dec 2026); made-up names and options
  const owners = ['Lewis Phillips', 'Jo Example', 'Pat Example'];
  const customFields = [
    { id: 'x100000', name: 'Source of lead', type: 'text', options: [] },
    { id: 'x100007', name: 'Budget', type: 'number', options: [] },
    { id: 'x10000e', name: 'Size', type: 'choice', options: ['Small', 'Medium', 'Large'] },
  ];
  return { labels: LBL, owners, customFields, clients, billing, deals, invites, brief, subscribers, weeks, site, desk, docs, shape };
}

// The Overview's commercial view (cloudflare/src/home.js, ga4-live.js, seo-snapshot.js), in their shapes, marked
// example: true so the page says "Example data". Every figure, page and search is made up.
const RANGE_N = { today: 1, yesterday: 1, '7d': 7, '30d': 30 };
function wave(n, base, swing, phase = 0) { return Array.from({ length: n }, (_, i) => Math.max(0, Math.round(base + swing * Math.sin((i + phase) * 1.3)))); }
function chartDays(range) { const n = range === '30d' ? 30 : 7, back = range === 'yesterday' ? 1 : 0; return Array.from({ length: n }, (_, i) => day(-(n - 1 + back - i))); }
function homeExample(range) {
  const k = RANGE_N[range] || 1, n = range === '30d' ? 30 : 7, today = range === 'today';
  return { example: true, range, days: chartDays(range), asOf: new Date().toISOString(),
    enquiries: { now: Math.round(2 * k), prev: Math.round(1.4 * k) },
    checks: { now: Math.round(5 * k), web: Math.round(3.5 * k), ads: Math.round(1.5 * k), prev: today ? null : Math.round(4 * k), byDay: true },
    revenue: { now: today ? 0 : 400 * Math.ceil(k / 3), prev: today ? null : 300 * Math.ceil(k / 3), syncedAt: at(0, 5, 15) },
    yesterday: today ? { checks: 6, revenue: 400 } : null,
    daily: { days: chartDays(range), enquiries: wave(n, 2, 2), prevEnquiries: wave(n, 1, 1, 2), revenue: wave(n, 120, 200).map(v => (v > 250 ? 400 : 0)), prevRevenue: wave(n, 100, 180, 3).map(v => (v > 220 ? 300 : 0)) },
    google: { days: today || range === 'yesterday' ? 1 : k, asOf: day(-3), from: day(-(2 + (today || range === 'yesterday' ? 1 : k))), clicks: 14 * k, prev: 11 * k, impressions: 610 * k, prevImpressions: 540 * k, position: 11.2, prevPosition: 13.6,
      top: { from: day(-9), to: day(-3), queries: [{ key: 'example marketing consultant', clicks: 9, impressions: 140, position: 3.4 }, { key: 'example google ads help', clicks: 6, impressions: 88, position: 5.1 }, { key: 'example website check', clicks: 5, impressions: 410, position: 8.6 }, { key: 'example local seo', clicks: 4, impressions: 37, position: 2.2 }, { key: LONG_SEARCH, clicks: 3, impressions: 620, position: 14.9 }, { key: 'example web design ely', clicks: 2, impressions: 96, position: 6.3 }, { key: 'example seo cambridge', clicks: 2, impressions: 280, position: 11.8 }, { key: 'example ads audit', clicks: 1, impressions: 64, position: 9.7 }, { key: 'example google ads checklist', clicks: 1, impressions: 150, position: 12.4 }, { key: 'example local marketing', clicks: 0, impressions: 52, position: 17.2 }, { key: 'example ppc consultant', clicks: 0, impressions: 31, position: 22.5 }, { key: 'example marketing ely', clicks: 0, impressions: 44, position: 19.1 }], pages: [] },
      takenAt: at(0, 5, 15), property: 'sc-domain:example.com' },
    seoRun: { at: at(0, 5, 15), by: 'daily', ok: true, asOf: day(-3), property: 'sc-domain:example.com' } };
}
function ga4Example(range) {
  const k = RANGE_N[range] || 1, n = range === '30d' ? 30 : 7, x = v => Math.round(v * k);
  const leads = (e, c) => ({ enquiries: Math.round(e * k), checks: Math.round(c * k) });
  return { example: true, ready: true, range, ukOnly: true, visitorsNow: 4, visitors: x(84), prevVisitors: x(71),
    daily: { days: chartDays(range), visitors: wave(n, 80, 25), prevVisitors: wave(n, 70, 20, 2) },
    channels: [{ name: 'Organic Search', now: x(46), prev: x(37), leads: leads(1, 2) }, { name: 'Direct', now: x(21), prev: x(22), leads: leads(0.5, 1) }, { name: 'Referral', now: x(8), prev: x(7), leads: leads(0, 0.5) },
      { name: 'AI assistants', now: x(5), prev: x(2), leads: leads(0.3, 0) }, { name: 'Organic Social', now: x(4), prev: x(5), leads: leads(0, 0) }, { name: 'Email', now: x(2), prev: x(1), leads: leads(0.2, 0) }],
    pages: [{ path: '/', now: x(31), prev: x(28), leads: leads(0.5, 0.5) }, { path: '/website-check/', now: x(17), prev: x(11), leads: leads(0, 2) }, { path: '/google-ads/', now: x(9), prev: x(8), leads: leads(0.5, 0) },
      { path: '/guides/example-guide/', now: x(7), prev: x(3), leads: leads(0, 0) }, { path: '/web-design/', now: x(6), prev: x(6), leads: leads(0.3, 0) }, { path: '/google-ads-audit', now: x(5), prev: x(6), leads: leads(0, 1) },
      { path: '/about/', now: x(4), prev: x(5), leads: leads(0, 0) }, { path: LONG_PATH, now: x(3), prev: x(2), leads: leads(1, 1.5) }],
    leads: leads(2, 3.5), ...(range === 'today' && new Date().getHours() >= 3 ? { countedTo: new Date().getHours() - 2 } : {}), at: new Date().toISOString() };
}
const seoExample = () => ({ example: true, account: LONG_ACCOUNT, propertyId: '000000000',
  run: { at: at(0, 5, 15), by: 'daily', ok: true, asOf: day(-3), property: 'sc-domain:example.com' },
  snapshot: { takenAt: at(0, 5, 15), asOf: day(-3), property: 'sc-domain:example.com', days: 90, sitemaps: [{ path: 'https://www.example.com/sitemap.xml', lastDownloaded: at(-2), errors: 0, warnings: 0 }] } });

async function pricingData() {
  const P = await import(path.join(ROOT, 'cloudflare/src/pricing.js'));
  const current = { version: 3, savedAt: at(-5), savedBy: 'you@example.com', settings: JSON.parse(JSON.stringify(P.DEFAULTS)) };
  return { P, data: { current, versions: [{ version: 3, savedAt: at(-5), savedBy: 'you@example.com', note: 'Monthly minimum to £500' }, { version: 2, savedAt: at(-9), savedBy: 'you@example.com', note: 'AI times' }],
    hourlyRate: Math.round(P.hourlyRate(current.settings) * 100) / 100, samples: Object.fromEntries(Object.entries(P.SAMPLES).map(([k, v]) => [k, v.label])), reports: [{ id: 'a'.repeat(32), name: 'Report for ' + LONG_CHOICE, at: at(-2) }] } };
}

function server() {
  const F = fixtures();
  let pricing = null;
  const json = (res, body, status = 200) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
  const readBody = req => new Promise(r => { let b = ''; req.on('data', c => { b += c; }); req.on('end', () => { try { r(JSON.parse(b || '{}')); } catch { r({}); } }); });
  const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.json': 'application/json' };
  return http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x'), p = u.pathname.replace(/\/+$/, '') || '/', post = req.method === 'POST';
    if (p === '/admin') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end(fs.readFileSync(path.join(ROOT, 'cloudflare/private/admin.html'))); }
    // the Editor's script and styles, from the Site Platform's copy as the admin hands them on (site-editor.js editorAsset)
    if (p === '/admin/site/editor.js' || p === '/admin/site/editor.css') {
      // joined as src/editor/index.js joins them: the Editor, then bookings, then opening hours
      const js = p.endsWith('.js'), f = (js ? ['editor.browser.js', '../bookings/admin.browser.js', '../hours.browser.js'] : ['editor.css', '../bookings/admin.css', '../hours.css']).map(x => path.join(EDITOR_DIR, x));
      if (!f.every(x => fs.existsSync(x))) { res.writeHead(503); return res.end(); }
      res.writeHead(200, { 'Content-Type': p.endsWith('.js') ? 'text/javascript' : 'text/css', 'Cache-Control': 'no-cache' }); return res.end(f.map(x => fs.readFileSync(x, 'utf8')).join('\n'));
    }
    if (p === '/admin/api/me') return json(res, { email: 'you@example.com' });
    if (p === '/admin/api/logout') return json(res, { ok: true });
    if (p === '/admin/api/clients') return json(res, { syncedAt: at(0, 6), metricsAt: at(0, 6), metricsPeriod: { fullWeek: true }, clients: F.clients });
    if (p === '/admin/api/invites' && !post) return json(res, { invites: F.invites, deskDemo: {} });
    if (p === '/admin/api/invites' && post) { const b = await readBody(req); const of = await offerOf(b); if (of.errors) return json(res, { error: of.errors[0].text + '.', errors: of.errors }, 400); const n = { ...F.invites[0], token: 'tok' + Date.now().toString(16), name: b.name, note: b.note || '', views: 0, browsers: 0, lastViewedAt: null, startsAt: b.from ? b.from + 'T00:00:00Z' : null, expiresAt: b.until ? b.until + 'T23:00:00Z' : null, offer: of.offer || null, offerFixed: false, pages: b.pages, createdAt: new Date().toISOString(), archived: false, state: 'active' }; n.links = Object.fromEntries(b.pages.map(k => [k, 'http://127.0.0.1:8791/' + k + '?invite=' + n.token])); n.link = n.links[b.pages[0]]; F.invites.unshift(n); return json(res, n, 201); }
    let m = p.match(/^\/admin\/api\/invites\/([^/]+)(?:\/(revoke|restore|archive|unarchive|dates|edit))?$/);
    if (m) {
      const i = F.invites.find(x => x.token === m[1]); if (!i) return json(res, { error: 'That link no longer exists.' }, 404);
      if (!m[2]) return json(res, { ...i, visits: i.views ? [{ at: i.lastViewedAt, page: i.pages[0], device: 'Computer', os: 'Mac', browser: 'Safari', city: 'Ely', region: 'England', country: 'GB', secs: 140, scroll: 80, from: 'mail.google.com' }] : [], recent: [] });
      if (m[2] === 'revoke') i.state = 'revoked'; if (m[2] === 'restore') i.state = 'active'; if (m[2] === 'archive') i.archived = true; if (m[2] === 'unarchive') i.archived = false;
      if (m[2] === 'edit') {
        const b = await readBody(req);
        if (!i.offerFixed) { const of = await offerOf({ ...b, pages: i.pages }); if (of.errors) return json(res, { error: of.errors[0].text + '.', errors: of.errors }, 400); i.offer = of.offer; }
        i.name = b.name; i.note = b.note || ''; i.startsAt = b.from ? b.from + 'T00:00:00Z' : null; i.expiresAt = b.until ? b.until + 'T23:00:00Z' : null;
      }
      if (m[2] === 'dates') { const b = await readBody(req); i.startsAt = b.from ? b.from + 'T00:00:00Z' : null; i.expiresAt = b.until ? b.until + 'T23:59:59Z' : null; }
      return json(res, i);
    }
    if (p === '/admin/api/site') return json(res, F.site);
    // The Website editor (Site place, Pages tab): example answers shaped like the Site Platform's door
    // the Editor's pages (stage E1): each page's waiting changes, the footer's apart, and the last publish
    // stage E4: the site's page designs, a new page still in draft, and a page taken down (each page's links counted)
    if (p === '/admin/api/site/pages') return json(res, { groups: ['Main pages', 'Services', 'Legal'], drafts: 2, days: [], footer: { drafts: 1, changedAt: at(0, 3), unfinished: [] }, publishedAt: at(-2, 18, 20),
      // stage E5: the top bar's changes apart from the footer's, and the pages the host serves for Goes to
      top: { drafts: 0, changedAt: null },
      // stage E6: the Pictures and Site details tabs, and site details waiting (S14, S16)
      pictures: true, details: SITE_DET_WAIT ? { drafts: 1, changedAt: at(0, 2), changed: ['phone', '1 social link'] } : { drafts: 0, changedAt: null, changed: [] }, linkPages: [{ path: '/free-checks', href: '/free-checks/', name: 'All free checks', group: 'Free checks' }],
      designs: [['service', 'Service page', 'For one service, like Google Ads.', 'Services'], ['guide', 'Guide', 'A how-to article with a contents list.', 'Services'], ['simple', 'Simple page', 'Headings and text, like Privacy.', 'Main pages']].map(([id, name, line, group]) => ({ id, name, line, group, thumb: id })),
      pageGroups: ['Main pages', 'Services', 'Legal'], groupMain: { 'Main pages': '/', Services: '/', Legal: '/' }, pages: [
      { path: '/', name: 'Home', group: 'Main pages', status: 'Draft', drafts: 1, changedAt: at(0, 2), visits: [3, 5, 4, 6, 2, 7, 5, 4, 8, 6, 5, 7, 9, 6], visitsTotal: 77, down: '', next: null, links: 0 },
      { path: '/about', name: 'About', group: 'Main pages', status: 'Live', drafts: 0, changedAt: at(3, 0), visits: [1, 2, 1, 0, 3, 2, 1, 2, 2, 1, 3, 2, 1, 2], visitsTotal: 23, down: '', next: null, links: 2 },
      { path: '/example-new-page', name: 'An example new page', group: 'Services', status: 'Draft', drafts: 9, changedAt: at(0, 1), visits: Array(14).fill(0), visitsTotal: 0, made: true, isDraft: true, boxes: { done: 3, total: 9 }, ready: false, down: '', next: null, links: 0 },
      { path: '/web-design', name: 'Web design', group: 'Services', status: 'Live', drafts: 0, changedAt: null, visits: Array(14).fill(0), visitsTotal: 0, down: '', next: null, links: 3 },
      { path: '/example-old-page', name: 'An example old page', group: 'Services', status: 'Live', drafts: 0, changedAt: at(-4, 0), visits: Array(14).fill(0), visitsTotal: 0, down: '/web-design', next: null, links: 0 },
      { path: '/privacy', name: 'Privacy', group: 'Legal', status: 'Live', drafts: 0, changedAt: null, visits: [0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0], visitsTotal: 2, down: '', next: null, links: 1 },
    ] });
    // what waits, for Choose what goes live (the site's siteWaiting)
    if (p === '/admin/api/site/waiting') return json(res, { rows: [{ unit: '/', at: at(0, 2), changes: { words: 1, picture: false, moved: 0, hidden: 0, added: [], secs: 1 }, you: true, name: 'you' }, { unit: 'footer', at: at(0, 3), changes: { words: 1, picture: false, moved: 0, hidden: 0, added: [], secs: 1 }, you: true, name: 'you' }], links: [] });
    // stage E4: make a page (about and example-taken are taken), change a new page's address, take a page down or put it back
    if (p === '/admin/api/site/newpage' || p === '/admin/api/site/address') {
      const b = await readBody(req), slug = String(b.slug || '');
      if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) return json(res, { error: 'bad' });
      if (slug === 'about' || slug === 'example-taken') return json(res, { error: 'taken', name: slug === 'about' ? 'About' : 'An example page' });
      return json(res, { path: '/' + slug });
    }
    if (p === '/admin/api/site/down') { const b = await readBody(req); return json(res, { ok: true, page: null, to: b.to }); }
    // Earlier versions of this page (Tester fixes 1): two example publishes, then the page as first built
    if (p === '/admin/api/site/versions') return json(res, { total: 3, more: false, versions: [
      { at: at(0, 3), by: 'Lewis', live: true, changes: { words: 2, picture: false, moved: 0, hidden: 0, added: [] } },
      { at: at(1, 4), by: 'Lewis', live: false, changes: { words: 0, picture: true, moved: 1, hidden: 0, added: [] } },
      { at: 'built', built: true, live: false } ] });
    // Share preview (stage E2): one example link, to the end of 24 Dec 2026
    if (p === '/admin/api/site/share') { const b = await readBody(req); return json(res, { link: b.act === 'stop' ? null : { token: 'k7Qm2xR9exampleLink0Aa', until: '2026-12-24', path: '/_p/preview/k7Qm2xR9exampleLink0Aa' } }); }
    if (p === '/admin/api/site/page' || p === '/admin/api/site/save' || p === '/admin/api/site/undo' || p === '/admin/api/site/layout' || p === '/admin/api/site/list' || p === '/admin/api/site/drafts' || p === '/admin/api/site/versions/put') {
      const field = (id, label, value, max, unit, area) => ({ id, type: 'text', label, help: '', unit, max, area: !!area, value, live: value, draft: false, count: 0, history: [] });
      const page = { path: '/', name: 'Home', group: 'Main pages', status: 'Draft', drafts: 1, savedAt: at(0, 2), google: { title: 'Example page title', description: 'Two example lines under it.', site: 'Phillips.' }, parts: [
        { key: 'top', move: 'fixed-first', hidden: false, label: 'Top bar, on every page', first: 'Free checks', draft: false, note: 'Changes here show on every page once you publish.', shared: true, onPage: true, google: false,
          fields: [Object.assign(field('top.button', 'Button text', 'Free checks', 4, 'words'), { type: 'button' }), Object.assign(field('top.to', 'Goes to', '/free-checks/', 200, 'chars'), { type: 'link' })] },
        { key: 'hero', move: 'fixed-first', hidden: false, label: 'Top of the page', first: 'An example heading for the page', draft: true, note: '', shared: false, onPage: true, google: false, fields: [field('hero.heading', 'Heading', 'An example heading for the page', 10, 'words'), Object.assign(field('hero.lede', 'Line under the heading', 'An example line under the heading.', 30, 'words', true), { history: [{ id: 2, value: 'An earlier example line under the heading.', at: at(-7, 0), by: 'example' }, { id: 1, value: 'The first example line.', at: at(-21, 0), by: 'example' }] })] },
        { key: 'ways', move: 'yes', hidden: false, label: 'Two ways to work together', first: 'Two ways to work together.', draft: false, note: '', shared: false, onPage: true, google: false, fields: [
          { id: 'ways.photo', kind: 'picture', label: 'Picture', value: { src: '/images/home/ely-1000.jpg', alt: 'Ely Cathedral above the trees, seen across the fen' }, alt: { max: 25, unit: 'words' }, count: '9 / 25 words', spot: 'band', minWidth: 2384, draft: false,
            shapes: [{ name: 'computer', ratio: '21:8', width: 1192, height: 454 }, { name: 'tablet', max: 960, ratio: '16:9', width: 912, height: 513 }, { name: 'phone', max: 760, ratio: '4:3', width: 720, height: 540 }],
            history: [{ id: 3, value: { src: '/images/home/ely-1000.jpg', ref: '0123456789abcdef0123456789abcdef.webp', alt: 'Ely Cathedral across the fen' }, at: at(-7, 0), by: 'example' }] }] },
        { key: 'quote', move: 'yes', hidden: false, label: 'Quote', first: 'An example quote from a client.', draft: false, note: '', shared: false, onPage: true, google: false, fields: [field('quote.text', 'Quote', 'An example quote from a client.', 40, 'words', true)] },
        { key: 'how', move: 'linked', hidden: false, label: 'How I work', first: 'How I work.', draft: false, note: '', shared: false, onPage: true, google: false, fields: [field('how.heading', 'Heading', 'How I work.', 10, 'words')] },
        { key: 'faq', move: 'yes', hidden: false, label: 'Common questions', first: 'Common questions.', draft: false, note: '', shared: false, onPage: true, google: false, fields: [field('faq.section', 'Heading', 'Common questions.', 6, 'words')] },
        { key: 'experience', move: 'yes', hidden: false, label: 'Track record', first: 'An example figure', draft: false, note: '', shared: false, onPage: true, google: false, fields: [] },
        // stage E5: the footer's column of links (Text and Goes to) and the top bar's button, each kept once for every page
        { key: 'foot', move: 'fixed-last', hidden: false, label: 'Footer, on every page', first: 'Example footer line', draft: false, note: 'Changes here show on every page once you publish.', fixed: 'Privacy, Terms, Cookie settings, "Powered by Phillips." and the group links can\'t be removed.', shared: true, onPage: true, google: false,
          fields: [field('foot.line', 'Line under the logo', 'Example footer line', 20, 'words'), field('foot.1.title', 'Column title 1', 'Services', 8, 'words'),
            ...[['Web design', '/web-design/'], ['About', '/about/'], ['Contact form', '#contact']].flatMap(([t, to], i) => [field('foot1.' + (i + 1) + '.text', 'Text ' + (i + 1), t, 5, 'words'), Object.assign(field('foot1.' + (i + 1) + '.to', 'Goes to ' + (i + 1), to, 200, 'chars'), { type: 'link' })])],
          lists: [{ key: 'foot1', name: 'Links', item: 'link', fixed: false, add: true, min: 1, max: 6, column: 'foot.1.title', shown: 3, items: [['Web design', 'web design'], ['About', 'about'], ['Contact form', 'contact']].map(([t], i) => ({ id: String(i + 1), title: t, words: '', hidden: false, added: false, fields: ['foot1.' + (i + 1) + '.text', 'foot1.' + (i + 1) + '.to'] })) }] },
      ] };
      // Page settings: the Google title (without the site's name ending), description and picture when shared
      const SS = SITE_SET || (SITE_SET = { 'seo.title': 'Example page title', 'seo.description': 'Two example lines under it, about what the page offers.', pic: null });
      if (p === '/admin/api/site/undo') SITE_SET = null;
      // lists: example questions (up to 5, at least 3) and four figures that can move but not hide
      const LS = SITE_LIST || (SITE_LIST = { order: ['1', '2', '3', '4'], down: ['3'], words: {} });
      const EXQ = { 1: ['An example question about the business?', 'An example answer in two short sentences. It says what happens next.'], 2: ['A second example question?', 'A second example answer that runs a little longer, so the card shows its first words.'], 3: ['A hidden example question?', 'An example answer for a question that is hidden.'], 4: ['A fourth example question?', 'A fourth example answer.'] };
      if (p === '/admin/api/site/undo') SITE_LIST = null;
      if (p === '/admin/api/site/save') { const b = await readBody(req); Object.entries(b.values || {}).forEach(([k, v]) => { if (/^faq\.\d+\.[qa]$/.test(k)) LS.words[k] = v; if (k === 'seo.title' || k === 'seo.description') SS[k] = v; if (k === 'seo.picture') SS.pic = JSON.parse(v); }); }
      let listOut = { ok: true };
      if (p === '/admin/api/site/list') {
        const b = await readBody(req), shown = () => LS.order.filter(x => !LS.down.includes(x));
        if (b.act === 'up' || b.act === 'down') { const sh = shown(), i = sh.indexOf(b.id), j = b.act === 'up' ? i - 1 : i + 1; if (i >= 0 && j >= 0 && j < sh.length) { const x = LS.order.indexOf(sh[i]), y = LS.order.indexOf(sh[j]); [LS.order[x], LS.order[y]] = [LS.order[y], LS.order[x]]; } }
        if (b.act === 'hide') { if (shown().length <= 3) listOut = { error: 'min' }; else if (!LS.down.includes(b.id)) LS.down.push(b.id); }
        if (b.act === 'show') { if (shown().length >= 5) listOut = { error: 'max' }; else LS.down = LS.down.filter(x => x !== b.id); }
        if (b.act === 'add') { if (shown().length >= 5) listOut = { error: 'max' }; else { const n = String(Math.max(...LS.order.map(Number)) + 1); LS.order.push(n); listOut = { ok: true, id: n }; } }
        // stage E3: an added question can be removed; a drag or a keyboard move gives the new place among the shown ones
        if (b.act === 'remove') { if (EXQ[b.id] || !LS.order.includes(b.id)) listOut = { error: 'act' }; else { LS.order = LS.order.filter(x => x !== b.id); LS.down = LS.down.filter(x => x !== b.id); } }
        if (b.act === 'to') { const sh = shown(), i = sh.indexOf(b.id); if (i < 0 || !(b.to >= 0 && b.to < sh.length)) listOut = { error: 'act' }; else { sh.splice(b.to, 0, sh.splice(i, 1)[0]); LS.order = [...sh, ...LS.order.filter(x => LS.down.includes(x))]; } }
      }
      page.settings = { draft: false, end: ' | Phillips.', google: { title: SS['seo.title'] + ' | Phillips.', description: SS['seo.description'], site: 'Phillips.' }, fields: [
        Object.assign(field('seo.title', 'Page title', SS['seo.title'], 60, 'chars'), { help: 'Google usually shows this title. Your site name is added for you.' }),
        Object.assign(field('seo.description', 'Description', SS['seo.description'], 155, 'chars', true), { help: 'The two lines under it.' }),
        { id: 'seo.picture', kind: 'picture', label: 'Picture when this page is shared', help: 'It can appear in messages or posts that share the page.', value: SS.pic, live: null, alt: { max: 25, unit: 'words' }, spot: 'share', onPage: false, minWidth: 1200, draft: false,
          shapes: [{ name: 'share', ratio: [1200, 630], width: 1200, height: 630, scales: [1], type: 'image/jpeg' }], history: [] },
      ] };
      const faqPart = page.parts.find(x => x.key === 'faq'), items = [];
      for (const id of [...LS.order.filter(x => !LS.down.includes(x)), ...LS.order.filter(x => LS.down.includes(x))]) {
        const ex = EXQ[id], q = LS.words['faq.' + id + '.q'] ?? (ex ? ex[0] : ''), a = LS.words['faq.' + id + '.a'] ?? (ex ? ex[1] : '');
        const fq = field('faq.' + id + '.q', 'Question', q, 20, 'words'), fa = field('faq.' + id + '.a', 'Answer', a, 80, 'words', true);
        if (!ex) { fq.live = ''; fa.live = ''; }
        faqPart.fields.push(fq, fa);
        items.push({ id, title: q, words: a, hidden: LS.down.includes(id), added: !ex, fields: [fq.id, fa.id] });
      }
      faqPart.lists = [{ key: 'faq', name: 'Questions', item: 'question', fixed: false, add: true, min: 3, max: 5, shown: items.filter(i => !i.hidden).length, items }];
      const expPart = page.parts.find(x => x.key === 'experience'), figs = [['11 yrs', 'An example line under a figure'], ['4', 'A second example line'], ['8', 'A third example line'], ['2', 'A fourth example line']];
      expPart.fields = figs.flatMap(([f, w], i) => [field('experience.' + (i + 1) + '.figure', 'Figure', f, 3, 'words'), field('experience.' + (i + 1) + '.figureLine', 'Line under it', w, 10, 'words')]);
      expPart.lists = [{ key: 'experience', name: 'Figures', item: 'figure', fixed: true, add: false, min: 4, max: 4, shown: 4, items: figs.map(([f, w], i) => ({ id: String(i + 1), title: f, words: w, hidden: false, added: false, fields: ['experience.' + (i + 1) + '.figure', 'experience.' + (i + 1) + '.figureLine'] })) }];
      // moving parts: the example keeps its order and hidden parts until the preview restarts
      if (p === '/admin/api/site/layout') { const b = await readBody(req); SITE_LAYOUT = b.layout; }
      if (p === '/admin/api/site/undo') SITE_LAYOUT = null;
      const L = SITE_LAYOUT || { order: ['ways', 'quote', 'how', 'faq', 'experience', 'add-ex0001'], hidden: ['quote'], added: { 'add-ex0001': 'textPicture' } };
      // stage E3: the site's designs, and the parts the owner added (each with example words until their own are in)
      page.designs = [['textPicture', 'Text and picture', 'A heading, a few lines and a picture.'], ['threeCards', 'Three cards', 'Three short cards.'], ['figures', 'Figures', 'Four numbers, each with a short line.'], ['questions', 'Questions', 'Common questions with answers.'], ['steps', 'Steps', 'Steps in order.'], ['textButton', 'Text and button', 'A heading and one button.']].map(([id, name, line]) => ({ id, name, line, thumb: id }));
      const EXPIC = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 3 2"><rect width="3" height="2" fill="#e9e6df"/></svg>');
      Object.entries(L.added || {}).forEach(([k, d]) => {
        const des = page.designs.find(x => x.id === d) || page.designs[0];
        const hd = Object.assign(field(k + '.section', 'Heading', '', 10, 'words'), { live: null, example: 'Your heading goes here' }), ld = Object.assign(field(k + '.lede', 'Line under the heading', '', 30, 'words', true), { live: null, example: 'A few lines about this part. Say what it is and why it matters to your customer.' });
        const pic = { id: k + '.picture', kind: 'picture', label: 'Picture', value: { src: EXPIC, alt: '' }, example: true, alt: { max: 25, unit: 'words' }, count: '0 / 25 words', spot: 'part', minWidth: 920, draft: false, shapes: [{ name: 'computer', ratio: '3:2', width: 460, height: 307 }], history: [] };
        page.parts.push({ key: k, move: 'yes', hidden: false, label: des.name, first: '', draft: false, note: '', shared: false, onPage: true, google: false, added: des.id, isNew: true, boxes: { done: 0, total: 3 }, fields: [hd, ld, pic] });
      });
      const mvp = L.order.map(k => page.parts.find(x => x.key === k)).filter(Boolean);
      mvp.forEach(x => { x.hidden = L.hidden.includes(x.key); });
      page.parts = [...page.parts.filter(x => x.move === 'fixed-first'), ...mvp, ...page.parts.filter(x => x.move === 'fixed-last' || x.move === null)];
      page.layout = L;
      // the rows the page shows, as the Editor keeps them for Undo and Redo (stage E2)
      page.snap = { own: { 'hero.heading': 'An example heading for the page', _layout: SITE_LAYOUT ? JSON.stringify(SITE_LAYOUT) : null }, shared: { 'foot.line': null } };
      if (p === '/admin/api/site/layout' || p === '/admin/api/site/drafts' || p === '/admin/api/site/versions/put') return json(res, { errors: {}, page });
      if (p === '/admin/api/site/undo') return json(res, { ok: true, page });
      if (p === '/admin/api/site/list') return json(res, Object.assign(listOut, { page }));
      return json(res, p === '/admin/api/site/save' ? { saved: 1, errors: {}, page } : page);
    }
    if (p === '/admin/api/site/timing') { let b = ''; req.on('data', d => b += d); return req.on('end', () => { console.log('timing', b); json(res, { ok: true }); }); }
    if (p === '/admin/api/site/picture') { req.resume(); return req.on('end', () => json(res, { ref: require('crypto').randomBytes(16).toString('hex') + '.webp' })); }
    if (p === '/admin/api/site/publish') { SITE_DET_WAIT = false; return json(res, { changed: ['/'] }); }
    // stage E6: Pictures (example words, the repo's own photos) and Site details (illustrative values)
    if (p === '/admin/api/site/pictures') return json(res, { pictures: SITE_PICS, counts: { all: SITE_PICS.length, used: SITE_PICS.filter(x => x.pages).length, unused: SITE_PICS.filter(x => !x.pages).length } });
    if (p === '/admin/api/site/pictures/add') { req.resume(); return req.on('end', () => { const it = { id: 'lib:' + require('crypto').randomBytes(16).toString('hex') + '.jpg', src: '/images/home/shops.jpg', alt: '', width: 1600, height: 1067, added: new Date().toISOString(), built: false, uses: [], pages: 0, removable: true }; SITE_PICS.push(it); json(res, { picture: it }); }); }
    if (p === '/admin/api/site/pictures/words') { const b = await readBody(req); const it = SITE_PICS.find(x => x.id === b.id); if (!it) return json(res, { error: 'Not found' }, 404); if (!String(b.alt).trim()) return json(res, { error: 'Say what the picture shows.' }); it.alt = String(b.alt).trim(); return json(res, { picture: it, pages: it.pages }); }
    if (p === '/admin/api/site/pictures/remove') { const b = await readBody(req); const it = SITE_PICS.find(x => x.id === b.id); if (b.act === 'remove' && it) { SITE_GONE.push(it); SITE_PICS.splice(SITE_PICS.indexOf(it), 1); } if (b.act === 'back') { const g = SITE_GONE.find(x => x.id === b.id); if (g) SITE_PICS.push(g); } return json(res, { ok: true }); }
    // the Overview and All changes (Editor E7; Figma page 18, 1892:34771): example data as in the frames
    if (p === '/admin/api/site/overview') {
      if (post) { const b = await readBody(req); if (b.act === 'look') OV_STATE.look = 1; if (b.act === 'hide') OV_STATE.hidden = 1; if (b.act === 'show') OV_STATE.hidden = 0; }
      return json(res, ovOut());
    }
    if (p === '/admin/api/site/changes') return json(res, { days: [{ day: 'today', rows: OV_FEED.slice(0, 4) }, { day: 'before', rows: OV_FEED.slice(4) }] });
    if (p === '/admin/api/site/details' && req.method === 'GET') return json(res, detOut({}));
    if (p === '/admin/api/site/details') {
      const b = await readBody(req), v = b.values || {}, errors = {};
      for (const [k, x] of Object.entries(v)) {
        if (k === 'coNumber') { const n = String(x).replace(/\s+/g, '').toUpperCase(); if (n && !/^([0-9]{8}|[A-Z]{2}[0-9]{6})$/.test(n)) { errors.coNumber = 'A company number has 8 characters, like 01234567 or SC123456.'; continue; } SITE_DET.coNumber = n; continue; }
        if (k === 'social') { let bad = false; x.forEach((s, i) => { if (s.url && s.site === 'LinkedIn' && !/linkedin\.com\/(in|company|school)\/[^/]+/.test(s.url)) { errors['social.' + i] = `This doesn\u2019t look like a ${s.site} page. Copy the address from your page and paste it here.`; bad = true; } }); if (!bad) SITE_DET.social = x.filter(s => s.url); continue; }
        SITE_DET[k] = String(x);
      }
      SITE_DET_WAIT = true;
      return json(res, detOut(errors));
    }
    if (p === '/admin/site/frame') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end('<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Example</title><meta property="og:image" content="https://www.phillips-uk.com/images/og-agency.png"></head><body style="font:16px sans-serif;margin:0"><section data-fs="hero" style="padding:64px"><h1 data-f="hero.heading">An example heading for the page</h1><p data-f="hero.lede">An example line under the heading.</p></section><section data-fs="ways" style="padding:64px"><h2>Two ways to work together.</h2><figure style="margin:0"><img data-f="ways.photo" src="/images/home/ely-1000.jpg" width="1000" height="416" alt="Ely Cathedral above the trees, seen across the fen" style="display:block;width:100%;height:auto;aspect-ratio:21/8;object-fit:cover;border-radius:20px"></figure></section><section data-fs="how" style="padding:64px"><h2 data-f="how.heading">How I work.</h2></section><section data-fs="faq" style="padding:64px"><h2 data-f="faq.section">Common questions.</h2><p data-f="faq.1.q">An example question about the business?</p><p data-f="faq.2.q">A second example question?</p></section><footer data-fs="foot" style="padding:32px"><p data-f="foot.line">Example footer line</p></footer></body></html>'); }
    if (p === '/admin/api/deals' && !post) return json(res, { deals: F.deals, labels: F.labels, owners: F.owners, customFields: F.customFields, stageColours: F.stageColours || (F.stageColours = { 'Proposal drafted': 'teal' }) });
    // owners and custom fields, replaced as a whole, as the Worker does (a removed field goes off every card)
    if (p === '/admin/api/deals/owners' && post) { const b = await readBody(req); F.owners = (b.owners || []).filter(Boolean); return json(res, { owners: F.owners }); }
    if (p === '/admin/api/deals/fields' && post) {
      const b = await readBody(req);
      F.customFields = (b.fields || []).map((f, i) => ({ id: f.id || 'x' + (0x100000 + i * 7919).toString(16).slice(-6), name: f.name, type: f.type, options: f.type === 'choice' ? (f.options || []) : [] }));
      F.deals.forEach(d => { if (d.custom) d.custom = Object.fromEntries(Object.entries(d.custom).filter(([k]) => F.customFields.some(f => f.id === k))); });
      return json(res, { customFields: F.customFields });
    }
    // colours: one of eight, or none (pipeline.js COLOURS)
    const COLOURS = ['green', 'teal', 'blue', 'purple', 'pink', 'red', 'orange', 'grey'];
    if (p === '/admin/api/deals/stage-colour' && post) {
      const b = await readBody(req); if (b.colour && !COLOURS.includes(b.colour)) return json(res, { error: 'Choose a colour.' }, 400);
      F.stageColours = F.stageColours || {}; if (b.colour) F.stageColours[b.stage] = b.colour; else delete F.stageColours[b.stage];
      return json(res, { stageColours: F.stageColours });
    }
    // shared labels: add, rename, delete (deleting takes it off every card), as the Worker does
    m = p.match(/^\/admin\/api\/deals\/labels(?:\/(l[a-f0-9]{8})(\/delete)?)?$/);
    if (m && post) {
      const b = await readBody(req), name = String(b.name || '').trim().slice(0, 40);
      if (b.colour && !COLOURS.includes(b.colour)) return json(res, { error: 'Choose a colour.' }, 400);
      if (m[1] && !m[2] && !('name' in b) && 'colour' in b) { const l = F.labels.find(x => x.id === m[1]); if (!l) return json(res, { error: 'That label has been deleted.' }, 404); if (b.colour) l.colour = b.colour; else delete l.colour; return json(res, { label: l, labels: F.labels }); }
      if (m[2]) { F.labels = F.labels.filter(l => l.id !== m[1]); F.deals.forEach(d => { if (d.labels) d.labels = d.labels.filter(x => x !== m[1]); }); return json(res, { labels: F.labels }); }
      if (!name) return json(res, { error: 'Type the label first.' }, 400);
      if (F.labels.some(l => l.id !== m[1] && l.name.toLowerCase() === name.toLowerCase())) return json(res, { error: '"' + name + '" already exists. Try another name.' }, 400);
      if (m[1]) { const l = F.labels.find(x => x.id === m[1]); if (!l) return json(res, { error: 'That label has been deleted.' }, 404); l.name = name; return json(res, { label: l, labels: F.labels }); }
      const l = { id: 'l' + Math.random().toString(16).slice(2, 10).padEnd(8, '0'), name }; F.labels.push(l); return json(res, { label: l, labels: F.labels }, 201);
    }
    if (p === '/admin/api/deals' && post) { const b = await readBody(req); const d = { ...b, id: 'd_' + Date.now().toString(16).padEnd(16, '0').slice(0, 16), saved: true, comments: [], files: [], history: [{ to: b.stage, at: new Date().toISOString() }], updatedAt: new Date().toISOString() }; F.deals.push(d); return json(res, d); }
    m = p.match(/^\/admin\/api\/deals\/([^/]+)(\/.*)?$/);
    if (m && post) {
      const d = F.deals.find(x => x.id === m[1]); if (!d) return json(res, { error: 'That card is no longer on the board.' }, 404);
      const b = await readBody(req);
      if (!m[2]) {
        const now = new Date().toISOString();
        if (b.doneStep) { if (!d.nextStep) return json(res, { error: 'This card has no next step to mark done.' }, 400); d.history = (d.history || []).concat([{ at: now, done: d.nextStep }]); d.nextStep = ''; d.nextDate = ''; }
        if ('archived' in b) d.archivedAt = b.archived ? now : '';
        if (b.labels) b.labels = F.labels.map(l => l.id).filter(id => b.labels.includes(id));
        if (b.colour && !COLOURS.includes(b.colour)) return json(res, { error: 'Choose a colour.' }, 400);
        delete b.doneStep; delete b.archived;
        if (b.stage && b.stage !== d.stage) d.history = (d.history || []).concat([{ from: d.stage, to: b.stage, at: now }]);
        Object.assign(d, b, { updatedAt: now });
      }
      else if (m[2] === '/delete') { if (!d.archivedAt) return json(res, { error: 'Archive the card first. Only an archived card can be deleted for good.' }, 400); F.deals.splice(F.deals.indexOf(d), 1); return json(res, { ok: true }); }
      else if (m[2] === '/comments') d.comments = (d.comments || []).concat([{ id: 'c' + Date.now(), text: b.text, at: new Date().toISOString() }]);
      return json(res, d);
    }
    if (p === '/admin/api/brief' && !post) return json(res, F.brief);
    if (p === '/admin/api/brief/subscribers') return json(res, F.subscribers);
    // the Marked up card's picture: a made-up drawing in place of the one exported from Figma
    m = p.match(/^\/admin\/api\/brief\/(\d{4}-\d{2}-\d{2})\/social\/(\d{4}-\d{2}-\d{2})\/picture$/);
    if (m && !post) {
      res.writeHead(200, { 'Content-Type': 'image/svg+xml' });
      return res.end('<svg xmlns="http://www.w3.org/2000/svg" width="920" height="620" viewBox="0 0 920 620"><rect width="920" height="620" rx="28" fill="#F3E9DA"/><rect x="40" y="56" width="840" height="440" rx="16" fill="#FFFFFF"/><rect x="88" y="120" width="220" height="24" rx="12" fill="#D8D2C8"/><rect x="88" y="190" width="232" height="132" rx="14" fill="#F1EEE9"/><rect x="344" y="190" width="232" height="132" rx="14" fill="#F6EADB" stroke="#9A5A34" stroke-width="2"/><rect x="600" y="190" width="232" height="132" rx="14" fill="#F6EADB" stroke="#9A5A34" stroke-width="2"/><path d="M88 440 L240 420 L380 430 L520 390 L660 400 L832 360" fill="none" stroke="#9A5A34" stroke-width="5"/><ellipse cx="588" cy="256" rx="270" ry="92" fill="none" stroke="#14171A" stroke-width="7" transform="rotate(-3 588 256)"/><rect x="560" y="470" width="280" height="68" rx="10" fill="#14171A"/></svg>');
    }
    m = p.match(/^\/admin\/api\/brief\/(\d{4}-\d{2}-\d{2})\/social\/(\d{4}-\d{2}-\d{2})\/(approve|withdraw|post-now|posted|layout)$/);
    if (m && post) {
      const x = F.brief.social.posts.find(y => y.day === m[2]); if (!x) return json(res, { error: 'There is no post for ' + m[2] + '.' }, 404);
      const b = await readBody(req);
      if (m[3] === 'layout') { if (!(x.layouts || []).includes(b.layout)) return json(res, { error: 'That card is not ready for this post.' }, 400); x.layout = b.layout; return json(res, { ok: true }); }
      if ((m[3] === 'approve' || m[3] === 'post-now') && !/^iVBORw0KGgo/.test(b.png || '')) return json(res, { error: 'The card picture did not come through. Try again.' }, 400);
      if (m[3] === 'approve') Object.assign(x, { status: 'approved', approvedAt: new Date().toISOString(), canApprove: false });
      if (m[3] === 'withdraw') Object.assign(x, { status: 'ready', canApprove: true });
      if (m[3] === 'post-now' || m[3] === 'posted') Object.assign(x, { status: 'posted', postedAt: new Date().toISOString(), url: m[3] === 'posted' ? null : 'https://www.linkedin.com/feed/update/urn:li:share:0000000000000000001/', canApprove: false, canPostNow: false });
      return json(res, { ok: true });
    }
    m = p.match(/^\/admin\/api\/brief\/(\d{4}-\d{2}-\d{2})\/(page|email|test|approve|withdraw|send-now)$/);
    if (m) {
      const i = F.brief.issues.find(x => x.date === m[1]);
      if (m[2] === 'page' || m[2] === 'email') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end('<!doctype html><meta charset="utf-8"><title>Example issue</title><p style="font:16px system-ui;padding:24px">The issue preview, from the Worker in the real admin.</p>'); }
      if (m[2] === 'test') return json(res, { ok: true, to: 'you@example.com' });
      if (m[2] === 'approve') { i.status = 'approved'; i.canSendNow = false; } if (m[2] === 'withdraw') i.status = 'draft';
      return json(res, { ok: true });
    }
    if (p === '/admin/api/tool-usage') return json(res, { weeks: F.weeks });
    if (p === '/admin/api/billing' && !post) return json(res, F.billing);
    m = p.match(/^\/admin\/api\/billing\/([^/]+)(\/former)?$/);
    if (m && post) { const b = await readBody(req); F.billing.clients[m[1]] = m[2] ? { ...F.billing.clients[m[1]], former: b.former, formerAt: b.former ? new Date().toISOString() : null } : { ...F.billing.clients[m[1]], ...b, fee: b.fee === '' ? null : Number(b.fee), day: Number(b.day) || null }; return json(res, F.billing); }
    if (p === '/admin/api/xero/sync') return json(res, F.billing);
    // Set up in Xero on a Won card (cloudflare/src/xero-setup.js). PREVIEW_XERO=read-only or =off shows the reconnect / connect notice.
    m = p.match(/^\/admin\/api\/xero\/setup\/(d_[a-f0-9]{16})$/);
    if (m) {
      F.setups = F.setups || {};
      const d = F.deals.find(x => x.id === m[1]) || {};
      const mode = process.env.PREVIEW_XERO || 'write';
      const xero = { connected: mode !== 'off', canWrite: mode === 'write', connectUrl: '/admin/xero/connect' };
      const [first, ...rest] = String(d.contact || '').split(' ');
      const prefill = { name: d.name || '', first: first || '', last: rest.join(' '), email: d.email || '', address1: '', address2: '', city: '', postcode: '', terms: 7, date: day(0),
        fees: (d.values || []).filter(v => v.amount > 0).map(v => ({ id: v.id, label: v.label, amount: v.amount, basis: v.basis, tick: v.basis !== 'daily' })), reference: ((d.values || [])[0] || {}).label || '' };
      if (!post) return json(res, { xero, setup: F.setups[m[1]] || null, prefill, match: null });
      const b = await readBody(req);
      for (const [k, label] of [['name', 'business name'], ['first', 'first name'], ['email', 'email for invoices'], ['address1', 'first line of the address'], ['city', 'town or city'], ['postcode', 'postcode']]) {
        if (!b[k]) { res.writeHead(400, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ error: 'Enter the ' + label + '.', field: k })); }
      }
      const total = (d.values || []).filter(v => (b.fees || []).includes(v.id)).reduce((t, v) => t + v.amount, 0);
      const terms = b.terms === '' ? 7 : Number(b.terms);
      const due = new Date(new Date(b.date + 'T12:00:00Z').getTime() + terms * 864e5).toISOString().slice(0, 10);
      F.setups[m[1]] = { dealId: m[1], contactId: 'x9', contactName: b.name, at: new Date().toISOString(), terms, slug: 'example-kitchens-ltd', folder: b.name, folderMade: null, contactUrl: 'https://go.xero.com/Contacts/View/x9',
        ...(b.invoice ? { invoiceId: 'i9', number: 'INV-0043', total, date: b.date, due, status: b.send ? 'AUTHORISED' : 'DRAFT', sentAt: b.send ? new Date().toISOString() : null, invoiceUrl: 'https://go.xero.com/AccountsReceivable/View.aspx?InvoiceID=i9' } : {}) };
      return json(res, { ok: true, xero, setup: F.setups[m[1]], prefill });
    }
    if (p === '/admin/api/settings') return json(res, { email: { month: day(0).slice(0, 7), sent: 142, cap: 900 } });
    // the data shape check (cloudflare/src/shape-check.js): one table to fix, one as expected, one not checked
    if (p === '/admin/api/health/shape') { if (post) F.shape.ranAt = new Date().toISOString(), F.shape.by = 'now'; return json(res, { result: F.shape }); }
    if (p === '/admin/api/desk') return json(res, F.desk);
    // PREVIEW_GOOGLE=off: the Overview as it is before Lewis gives the service account access (not connected yet)
    const off = process.env.PREVIEW_GOOGLE === 'off', notYet = { at: at(0, 5, 15), by: 'daily', ok: false, error: 'Not connected yet: the GA4_SERVICE_ACCOUNT_JSON secret is not set' };
    if (p === '/admin/api/home') return json(res, off ? { ...homeExample(u.searchParams.get('range') || 'today'), google: null, seoRun: notYet } : homeExample(u.searchParams.get('range') || 'today'));
    if (p === '/admin/api/ga4') return json(res, off ? { range: u.searchParams.get('range') || 'today', ready: false, error: 'Google Analytics is not connected yet', account: null } : ga4Example(u.searchParams.get('range') || 'today'));
    if (p === '/admin/api/seo' || p === '/admin/api/seo/snapshot') return json(res, off ? { account: null, propertyId: '536911816', run: notYet, snapshot: null } : seoExample());
    m = p.match(/^\/admin\/api\/doc\/([a-f0-9]{16})$/);
    if (m) return F.docs[m[1]] ? json(res, { id: m[1], ...F.docs[m[1]], syncedAt: at(0, 6) }) : json(res, { error: 'That document is no longer in the latest sync. Open it in Obsidian instead.' }, 404);
    if (p.startsWith('/admin/api/pricing')) {
      if (!pricing) pricing = await pricingData();
      if (p === '/admin/api/pricing' && !post) return json(res, pricing.data);
      if (p === '/admin/api/pricing/preview') { const b = await readBody(req); const v = pricing.P.validate(b.settings || {}); if (v.error) return json(res, { error: v.error }, 400); const s = pricing.P.SAMPLES[b.sample] || pricing.P.SAMPLES.small || Object.values(pricing.P.SAMPLES)[0]; return json(res, { label: s.label, quote: pricing.P.quote({ version: 'preview', settings: v.settings }, s.weaknesses, new Date(), s.workload || null), hourlyRate: Math.round(pricing.P.hourlyRate(v.settings) * 100) / 100 }); }
      return json(res, { error: 'Not in the preview' }, 404);
    }
    if (p.startsWith('/admin/api/')) return json(res, { ok: true });
    if (p === '/tools/google-ads-check/demos') return json(res, { demos: [{ id: 'trades', name: 'Example Trades Co', size: 'Small', model: 'Leads', build: 'Search', note: 'A made-up local trades account.' }, { id: 'shop', name: 'Example Shop Ltd', size: 'Medium', model: 'Sales', build: 'Shopping', note: 'A made-up online shop.' }] });
    if (p === '/tools/website-check/demos') return json(res, { demos: [{ id: 'cafe', name: 'Example Cafe', size: 'Small', model: 'Local', build: 'Old site', note: 'A made-up cafe website.' }] });
    if (p === '/google-ads-audit' || p === '/website-check') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end('<!doctype html><meta charset="utf-8"><title>Example report</title><p style="font:16px system-ui;padding:24px">The tool report, served by the Worker in the real admin.</p>'); }
    let f = path.join(ROOT, decodeURIComponent(p));
    if (!f.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
    fs.readFile(f, (err, buf) => { if (err) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); res.end(buf); });
  });
}

module.exports = { server, SEEDS };

if (require.main === module) {
  const i = process.argv.indexOf('--port'), port = i !== -1 ? Number(process.argv[i + 1]) : 8791;
  server().listen(port, '127.0.0.1', () => console.log(`admin preview with example data: http://127.0.0.1:${port}/admin`));
}

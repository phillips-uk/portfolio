#!/usr/bin/env node
// check-admin-system.cjs: the code half of the group Admin Kit's check (Obsidian 04_Projects/Client Dashboard Kit/
// 01_Admin Kit.md; its Figma half is dash-audit.js v2 in that folder). Copied from Before You Pay's
// scripts/check-dash-system.cjs (the client kit's check, 25 Nov 2026) and changed only for the admin: the shell rule (G)
// and the screens. It serves /admin with made-up data (scripts/preview-admin.cjs), opens every place in this Mac's
// Chrome, headless, at 2000, 1440, 768 and 375, and fails on anything off the kit (Lewis 26 Nov 2026, "Yes build it"):
//   A. type scale: every visible text size is on the scale for its width (desktop and tablet 60 52 48 40 32 22 21 19 17 15 14
//      13; phone 34 28 24 19 18 17 16 14 13, note 146);
//   B. calm record: no red, amber or green (the --ok, --attn and --bad tones) in text, fills or borders: status is in words;
//   C. panels: radius 20 and padding 24 (20 on phones);
//   D. no eyebrows: no small text (15 or less) straight above a heading (19 or more);
//   E. one main action: at most one primary button on screen (inside an open drawer or centred card, only it counts);
//   F. less text: words a screen outside lists, tables, facts and the shell, 90 on desktop and tablet, 60 on phones;
//   G. the admin shell: from 1024 the sidebar (14 places at most, in named groups) and the top bar, no tab bar; below
//      1024 the top bar and the tab bar (four places and Menu), the sidebar only as the Menu sheet;
//   H. no link inside a sentence; and no sideways scroll, measured against the width asked for: below 768 Chrome emulates a
//      phone, and a phone window widens to fit a page that is too wide, so innerWidth would grow with the page (28 Nov
//      2026, found by The Director's Office and Index Point: at 375 the old rule passed a 430px page);
//   J. no text cut off: (1) none past the screen edge outside the kit's sideways scrollers (.adm-scroll, .dash-tabs, the
//      Prospects board, a document's code and tables, the pricing quote), since a drawer that scrolls hides its overflow
//      from the page rule; and (2) none cut off sideways by a box that hides overflow or clamps lines (overflow hidden or
//      clip, -webkit-line-clamp), even inside a scroller and without widening the page (The Director's Office found a
//      clamped box cutting a long link mid-line), or pushed past the side of a box that scrolls but isn't one of the
//      named sideways scrollers (a drawer, a box capped by max-height: Before You Pay's check). Only a deliberate
//      text-overflow ellipsis is left out. A scroller is named, never found by computed overflow (a drawer with
//      overflow-y auto computes overflow-x auto too). Form fields count as well: a select is as wide as its longest
//      choice, and Before You Pay found one pushing a reply box to 426 at 375;
//   I. wide windows: from 1024 the page fills the room beside the sidebar up to 1600 of content, then sits in the middle
//      (Lewis, 27 Nov 2026: "wide windows make sense to do if the right isn't used"; the same rule as Before You Pay's).
//   0. every screen opened (28 Nov 2026, sent on from Search Desk, whose dashboard check checked an empty page and passed
//      when its made-up company wouldn't open): before any rule runs, the screen it meant to test must be there, its place
//      (an unknown address falls back to the Overview), its heading, the drawer, card, tab or fold its act opens, an
//      example record from the preview, and the long seeds that screen shows; and each seed must still be long. If not,
//      the check stops at once with exit code 2 and says what is missing, so a broken seed, a mistyped route or a sign-in
//      bounce can't look like a pass.
// Example data only, nothing sent, no cost. Run it before Lewis sees an admin change and before every deploy of one:
//   node scripts/check-admin-system.cjs              every screen below
//   node scripts/check-admin-system.cjs prospects    the screens whose name contains "prospects"
//   node scripts/check-admin-system.cjs --shots <folder>   also saves a picture of each screen it checks
//   node scripts/check-admin-system.cjs --rings    only the keyboard focus rings, on the same screens (24 Dec 2026): every link,
//      button and field shows a ring of 2px or more at 3:1, with its white gap (scripts/lib/a11y-check.cjs, part 'rings')
// Exit code 1 on any finding, 2 when a screen did not open (nothing on it was checked).
'use strict';
const fs = require('fs'), path = require('path'), os = require('os');
const { spawn } = require('child_process');
const { server, SEEDS } = require('./preview-admin.cjs');
const { A11Y } = require('./lib/a11y-check.cjs');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

// ── the kit, in one place (keep in step with dash-audit.js, Before You Pay's check-dash-system.cjs and admin.html) ──
const SYS = {
  scale: { desk: [60, 52, 48, 40, 32, 22, 21, 19, 17, 15, 14, 13], phone: [34, 28, 24, 19, 18, 17, 16, 14, 13] },
  words: { desk: 90, phone: 60 }, screen: { desk: 900, tab: 1024, phone: 812 },
  panel: { pad: 24, padPhone: 20, radius: 20 },
  // the Editor's own approved look (D1 and the design finish; Figma page 18 and page 27, 2539:40387 to 2539:40389), on
  // the Editor's screens only: its title, window titles, section titles, a list with nothing in it, counts and tags
  editor: { desk: [34, 20, 18, 16, 12], phone: [30, 22, 20, 15, 12] },
  places: 14, tabs: 5,
  wide: 1600,   // the admin's content cap on wide windows (--adm-content-max in admin.html, section 2)
};
const WIDTHS = [2000, 1440, 768, 375];
const STOPPED = 'Stopped (rule 0): a screen this check meant to test did not open, so a pass would mean nothing. A broken seed in\n' +
  'scripts/preview-admin.cjs, a mistyped address or act in SCREENS, a sign-in bounce, or an admin change that moved what the\n' +
  'screen shows. Fix that, or update the screen\'s "want" if the change is meant, then run the check again.';
// every place in the admin; "act" opens a drawer, a card or a menu first; "want" is what proves it opened (rule 0):
//   h1     the place's heading (a pattern); its place is the address's first part, as the router reads it
//   layer  the drawer or centred card the act opens (its id); its own text is then where "see" looks
//   on     what the act switched on (a tab, a range, a fold, a menu button): it must show, and be pressed, selected or open
//   see    text that must be on screen: an example record, and the long seeds (S.*) that screen shows
//   wide   more of the same from 1024 only (narrower screens leave that column out)
const S = SEEDS;
const PHONE_H1 = { '': 'Website', pages: 'Pages', pictures: 'Pictures', details: 'Site details' };
const TAB = sel => `document.querySelector('${sel}')`;
const SCREENS = [
  ['overview', '', '', { h1: 'Overview', see: ['Example data', S.PATH, S.SEARCH] }],
  ['overview', '30 days', "document.querySelector('#o-range [data-range=\"30d\"]').click()", { h1: 'Overview', on: TAB('#o-range [data-range="30d"]'), see: ['Example data', S.PATH, S.SEARCH] }],
  ['overview', 'revenue chart', "document.querySelector('#o-series [data-s=revenue]').click()", { h1: 'Overview', on: TAB('#o-series [data-s=revenue]'), see: ['Example data'] }],
  ['clients', '', '', { h1: 'Clients', see: ['Example Builders Ltd'], wide: [S.SITE] }],
  ['clients', 'former tab', "document.querySelector('#cl-tabs [data-t=former]').click()", { h1: 'Clients', on: TAB('#cl-tabs [data-t=former]'), see: ['Example Joinery Ltd'] }],
  ['client/example-builders', '', '', { h1: 'Example Builders Ltd', see: ['Check the tag on', S.SITE] }],
  ['client/example-builders', 'billing tab', "document.querySelector('#c-tabs [data-t=billing]').click()", { h1: 'Example Builders Ltd', on: TAB('#c-tabs [data-t=billing]'), see: ['INV-0042'] }],
  ['client/example-builders', 'reports tab', "document.querySelector('#c-tabs [data-t=reports]').click()", { h1: 'Example Builders Ltd', on: TAB('#c-tabs [data-t=reports]'), see: ['October searches'] }],
  ['client/example-builders', 'edit billing drawer', "document.querySelector('#c-actions .btn.primary').click()", { h1: 'Example Builders Ltd', layer: 'bill-dw', see: ['Edit billing', S.CHOICE] }],
  ['doc/a10123456789abcd/example-builders', '', '', { h1: 'Week of .+', see: ['Search, Builders', S.SITE] }],
  ['prospects', '', '', { h1: 'Prospects', see: ['Example Cafe Ltd', S.SITE] }],   // the Ledger card (20 Dec 2026) shows no contact line; the long email is checked in the card drawer
  ['prospects', 'won tab', "document.querySelector('#p-tabs [data-t=won]').click()", { h1: 'Prospects', on: "document.getElementById('board').dataset.tab === 'won'", see: ['Example Kitchens Ltd'] }],   // phones show stage tabs instead, so the board says which tab is on
  ['prospects', 'card drawer', "document.querySelector('.adm-deal').click()", { h1: 'Prospects', layer: 'dw', see: ['Example Cafe Ltd', S.EMAIL] }],
  // the Trello-style parts (5 Dec 2026): the card menu, the filter panel (a sheet on phones), the Archived tab and an
  // archived card, the label picker, and the shortcuts list (desktop only: below 1024 there is no button for it)
  // a Won card's Set up in Xero section (cloudflare/src/xero-setup.js), scrolled into view
  ['prospects', 'won card xero set-up', "location.hash = '#prospects/d_10090123456789ab'; setTimeout(() => document.getElementById('dw-xr-sec').scrollIntoView(), 500)", { h1: 'Prospects', layer: 'dw', see: ['Set up in Xero', 'Payment terms', 'Approve and email', 'Example Kitchens Ltd'] }],
  ['prospects', 'card menu', "document.querySelector('.adm-deal-mn').click()", { h1: 'Prospects', on: TAB('.adm-deal-mn'), see: ['Open card', 'Move to', 'Mark next step done', 'Archive'] }],
  ['prospects', 'filter panel', "document.getElementById('p-filter').click()", { h1: 'Prospects', on: TAB('#p-filter'), see: ['Filter cards', 'Referral', 'No changes for 14 days or more'] }],
  ['prospects', 'archived tab', "document.querySelector('#p-tabs [data-t=archived]').click()", { h1: 'Prospects', on: "document.getElementById('board').dataset.tab === 'archived'", see: ['Example Printers Ltd'] }],
  ['prospects', 'archived card drawer', "document.querySelector('#p-tabs [data-t=archived]').click(); document.querySelector('.adm-stage[data-stage=Archived] .adm-deal').click()", { h1: 'Prospects', layer: 'dw', see: ['Example Printers Ltd', 'This card is archived.', 'Restore card', 'Delete for good'] }],
  ['prospects', 'label picker', "document.querySelector('.adm-deal').click(); document.getElementById('dw-lb-add').click()", { h1: 'Prospects', layer: 'dw', see: ['Example Cafe Ltd', 'Labels are shared across cards.', 'Ecommerce', '1 of 3'] }],
  ['prospects', 'shortcuts', "innerWidth >= 1024 ? document.getElementById('p-keys').click() : 0", { h1: 'Prospects', on: "innerWidth < 1024 || !document.getElementById('p-keysdlg').hidden", see: ['Example Cafe Ltd'] }],
  // the Table and the Timeline views (18 Dec 2026): the same cards as the board; a row or a bar opens the card
  ['prospects', 'board settings', "document.getElementById('p-setup').click()", { h1: 'Prospects', layer: 'p-setdlg', see: ['Board settings', 'Label colours', 'Custom fields', 'Add field'] }],
  // colour coding (Lewis, 20 Dec 2026): the card menu's Colour submenu, From labels and eight swatches
  ['prospects', 'colour menu', "document.querySelector('.adm-deal-mn').click(); [...document.querySelectorAll('#p-menu button')].find(b => b.textContent.trim() === 'Colour').click()", { h1: 'Prospects', on: "!!document.getElementById('p-submenu')", see: ['From labels', 'Example Cafe Ltd'] }],   // Ledger cards show labels as colour strips, so the label name is no longer on screen
  ['prospects', 'table view', "document.querySelector('#p-views [data-v=table]').click()", { h1: 'Prospects', on: "!document.getElementById('p-table').hidden", see: ['Example Cafe Ltd', '£600'] }],
  ['prospects', 'timeline view', "document.querySelector('#p-views [data-v=timeline]').click()", { h1: 'Prospects', on: "!document.getElementById('p-timeline').hidden", see: ['Example Cafe Ltd', 'No dates'] }],
  ['products', '', '', { h1: 'Products', see: ['Search Desk'] }],
  ['links', '', '', { h1: 'Invite links', see: ['Example Dental Practice', S.CHOICE], wide: [S.REF] }],
  ['links', 'rows ticked', "document.querySelectorAll('#invites .adm-check')[0].click(); document.querySelectorAll('#invites .adm-check')[1].click()", { h1: 'Invite links', on: "document.getElementById('lk-bulk')", see: ['Example Dental Practice'] }],
  ['links', 'link drawer', "document.querySelector('#invites tr.click td.lead').click()", { h1: 'Invite links', layer: 'lk', see: ['Example Dental Practice', S.REF] }],
  ['links', 'new link drawer', "document.getElementById('lk-new').click()", { h1: 'Invite links', layer: 'nl-dw', see: ['New link'] }],
  // a demo link's offer: each kind, the errors, and a link the client has opened (its offer is fixed)
  ['links', 'new link, all features', "document.getElementById('lk-new').click(); var set = function (i, v) { var e = document.getElementById(i); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); }; document.getElementById('f-name').value = 'Example Window Cleaning'; set('f-pages', 'fresh-window-services'); set('of-kind', 'features')", { h1: 'Invite links', layer: 'nl-dw', see: ['Normal extras (£)', 'See your offer'] }],
  ['links', 'new link, custom offer', "document.getElementById('lk-new').click(); var set = function (i, v) { var e = document.getElementById(i); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); }; document.getElementById('f-name').value = 'Example Window Cleaning'; set('f-pages', 'fresh-window-services'); set('of-kind', 'custom'); set('of-wording', 'First 3 months half price'); set('of-offerBuild', '0'); set('of-offerMonthly', '22.50'); set('of-offerMonths', '3')", { h1: 'Invite links', layer: 'nl-dw', see: ['Months at the offer price', 'Free design and build'] }],
  ['links', 'new link, errors', "document.getElementById('lk-new').click(); var set = function (i, v) { var e = document.getElementById(i); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); }; document.getElementById('f-name').value = 'Example Window Cleaning'; set('f-pages', 'fresh-window-services'); set('of-kind', 'build'); set('of-build', ''); set('of-lastDay', ''); document.getElementById('f-go').click()", { h1: 'Invite links', layer: 'nl-dw', see: ['There is a problem', 'Enter the normal build price'] }],
  ['links', 'edit link, opened', "Array.prototype.filter.call(document.querySelectorAll('#invites tr.click'), function (r) { return /Gutter/.test(r.textContent); })[0].querySelector('td.lead').click(); Array.prototype.filter.call(document.querySelectorAll('#lk-links button'), function (b) { return b.textContent === 'Edit link'; })[0].click()", { h1: 'Invite links', layer: 'nl-dw', see: ['Edit link', 'the offer and prices are fixed'] }],
  ['brief', '', '', { h1: 'The Monday Brief', see: ['Google Ads changes for December', 'LinkedIn posts', 'Posting by hand', 'Copy text', 'Download image', S.REF] }],
  ['brief', 'post menu', "document.querySelectorAll('#br-li-row .adm-more .dash-ib')[1].click()", { h1: 'The Monday Brief', on: "document.querySelectorAll('#br-li-row .adm-more .dash-ib')[1]", see: ['Copy first comment', 'Mark as posted'] }],
  ['brief', 'mark posted card', "var m = document.querySelectorAll('#br-li-row .adm-more')[1]; m.querySelector('.dash-ib').click(); [...m.querySelectorAll('.dash-menu button')].find(b => b.textContent === 'Mark as posted').click()", { h1: 'The Monday Brief', layer: 'cf', see: ['Mark the'] }],
  ['brief', 'confirm card', "document.querySelector('#br-next-a .btn.primary').click()", { h1: 'The Monday Brief', layer: 'cf', see: ['Approve'] }],
  ['brief', 'card choice', "document.querySelector('#br-li-row .br-li-pick').click()", { h1: 'The Monday Brief', layer: 'lc', see: ['Choose the card', 'Big type', 'Marked up', 'Cheat sheet', 'Cancel'] }],
  ['list', '', '', { h1: 'Email list', see: [S.READER] }],
  ['demos', '', '', { h1: 'Demo clients', see: ['Example Trades Co'] }],
  ['pricing', '', '', { h1: 'Pricing', see: [S.CHOICE] }],
  ['site', '', '', { h1: 'Site', see: ['Free checks', 'Audits', 'Shortcuts'] }],
  // the Editor place (stage E1, Figma page 18 "Admin · P. Editor"): the websites, a website's pages, review and publish
  ['editor', '', '', { h1: 'Editor', see: ['Edit the words, pictures and Google details on your websites.', 'phillips-uk.com', 'Changes waiting on 1 page and the footer.', 'Last published', 'Edit pages'] }],
  // the Overview, All changes and Help (Editor E7; Figma page 18, 1892:34771, 1894:34923, 1897:36155, 1897:36419)
  ['editor/phillips-uk.com', '', '', { h1: 'phillips-uk.com', on: "document.querySelector('#se-tabs [data-t=overview][aria-selected=true]')", see: ['Overview', 'phillips-uk.com is live. 2 changes are waiting to be published.', 'Get to know your site', '2 of 5 done', 'Try a change on your home page', 'Open Home', 'Review and publish', 'Mark as done', 'Hide this list', 'Things to check', 'Web design', 'needs a description for Google', 'Add description', 'Shorten title', '2 pictures need descriptions', 'Describe pictures', '1 footer link needs finishing', 'Finish links', 'Links to other websites checked 15 Dec.', 'Recent changes', 'You changed your site details', 'Open page', 'See all changes'], phone: ['phillips-uk.com \u00b7 Live', '2 changes not live yet', 'Publish', 'Pages', 'Pictures', 'Site details'], phoneOn: null }],
  ['editor/phillips-uk.com', 'help', "document.querySelector('[data-menu=adm-help-menu]').click()", { h1: 'phillips-uk.com', layer: 'se-hp', see: ['Help', 'Publish your changes', 'Set your site details', 'Your changes save by themselves as a draft.', 'Change a picture', 'Need a hand?', 'Ask Phillips. a question'] }],
  ['editor/phillips-uk.com', 'help page', "document.querySelector('[data-menu=adm-help-menu]').click(); setTimeout(function () { [].filter.call(document.querySelectorAll('.se-hp-row'), function (b) { return /Change a picture/.test(b.textContent); })[0].click(); }, 200)", { h1: 'phillips-uk.com', layer: 'se-hp', see: ['\u2190 All help', 'Change a picture', 'Choose Change picture.'] }],
  ['editor/phillips-uk.com', 'help, no match', "document.querySelector('[data-menu=adm-help-menu]').click(); setTimeout(function () { var q = document.querySelector('.se-hp-q input'); q.value = 'gallery'; q.dispatchEvent(new Event('input')); }, 200)", { h1: 'phillips-uk.com', layer: 'se-hp', see: ['Nothing matches \u201cgallery\u201d.'] }],
  ['editor/phillips-uk.com/changes', '', '', { h1: 'All changes', see: ['Overview', 'Everything done to your site, newest first. To put an earlier version back, open the page.', 'Today', 'You saved a draft on About', 'Phillips. added a new page: Shop fitting', 'Open page'] }],
  ['editor/phillips-uk.com/pages', '', '', { h1: 'phillips-uk.com', see: ['Not live yet', 'Drafts', 'Taken down', 'Top of every page', 'Bottom of every page', 'Changes not live yet', 'Home', 'Live'], wide: ['View site', 'New page', 'Your changes only go live when you publish.', 'Publish 2 changes', 'On every page', 'Not changed', 'Last changed'] }],
  ['editor/phillips-uk.com/pages', 'search, no match', "var q = document.getElementById('se-q'); q.value = 'pricng'; q.dispatchEvent(new Event('input'))", { h1: 'phillips-uk.com', see: ['No page matches \u201cpricng\u201d.', 'Clear search'] }],
  ['editor/phillips-uk.com/pages', 'search by address', "var q = document.getElementById('se-q'); q.value = '/web'; q.dispatchEvent(new Event('input'))", { h1: 'phillips-uk.com', see: ['Web design'] }],
  ['editor/phillips-uk.com/pages', 'changes waiting', "document.querySelector('.se-chip[data-f=waiting]').click()", { h1: 'phillips-uk.com', on: "document.querySelector('.se-chip[data-f=waiting]')", see: ['Bottom of every page', 'Home'] }],
  ['editor/phillips-uk.com/pages', 'review', "document.getElementById(innerWidth < 768 ? 'se-sitebar-go' : 'se-pg-pub').click()", { h1: 'phillips-uk.com', layer: 'se-rv', see: ['Choose what goes live', 'Only ticked changes go live.', 'Bottom of every page', 'Home', 'Cancel', 'Tick something to publish'] }],
  ['editor/phillips-uk.com/pages', 'review, could not publish', "var f0 = window.fetch; window.fetch = function (u) { return String(u).indexOf('/admin/api/site/publish') !== -1 ? Promise.reject(new Error('offline')) : f0.apply(this, arguments); }; document.getElementById(innerWidth < 768 ? 'se-sitebar-go' : 'se-pg-pub').click(); var t = setInterval(function () { if (!document.getElementById('se-rv').hidden) { clearInterval(t); document.querySelector('#se-rv input[type=checkbox]:not(:disabled)').click(); document.getElementById('se-rv-go').click(); } }, 50)", { h1: 'phillips-uk.com', layer: 'se-rv', see: ['Couldn\u2019t publish. Your changes are saved. Your live site is unchanged. Try again.', 'Publish'] }],
  ['site', 'free checks tab', "document.querySelector('#s-tabs [data-t=checks]').click()", { h1: 'Site', on: TAB('#s-tabs [data-t=checks]'), see: ['Shortcuts'] }],
  ['site', 'audits tab', "document.querySelector('#s-tabs [data-t=audits]').click()", { h1: 'Site', on: TAB('#s-tabs [data-t=audits]'), see: ['Reports', 'Old landing page audits'] }],
  // stage E4 (Copy Desk ui-admin-editor-new-page): make a page from a design, take a page down, put it back
  ['editor/phillips-uk.com/pages', 'new page, design', "document.getElementById('se-pg-new').click()", { h1: 'phillips-uk.com', layer: 'se-np', see: ['Step 1 of 2', 'New page', 'Choose one of your site\u2019s designs.', 'Service page', 'For one service, like Google Ads.', 'Guide', 'Simple page', 'Cancel', 'Next'] }],
  ['editor/phillips-uk.com/pages', 'new page, details', "document.getElementById('se-pg-new').click(); [].filter.call(document.querySelectorAll('#se-np button'), function (b) { return b.textContent.trim() === 'Next'; })[0].click()", { h1: 'phillips-uk.com', layer: 'se-np', see: ['Step 2 of 2 \u00b7 Service page', 'Page name', 'Describe the page in a few words.', 'Address', 'Page group', 'Back', 'Create page'] }],
  ['editor/phillips-uk.com/pages', 'new page, address taken', "document.getElementById('se-pg-new').click(); [].filter.call(document.querySelectorAll('#se-np button'), function (b) { return b.textContent.trim() === 'Next'; })[0].click(); var n = document.getElementById('se-np-name'); n.value = 'About'; n.dispatchEvent(new Event('input'))", { h1: 'phillips-uk.com', layer: 'se-np', see: ['About already uses this address. Try another.'] }],
  ['editor/phillips-uk.com/pages', 'drafts', "document.getElementById('se-chip-d').click()", { h1: 'phillips-uk.com', on: "document.getElementById('se-chip-d')", see: ['An example new page', '/example-new-page', 'Draft'] }],
  ['editor/phillips-uk.com/pages', 'take page down', "[].filter.call(document.querySelectorAll('#se-rows tr, .se-pg-narrow li'), function (t) { return t.getClientRects().length && /Web design/.test(t.textContent); })[0].querySelector('.se-rowmore').click(); [].filter.call(document.querySelectorAll('#se-menu button'), function (b) { return /^Take down/.test(b.textContent.trim()); })[0].click()", { h1: 'phillips-uk.com', layer: 'se-td', see: ['Hide this page', 'Visitors won\u2019t see this page. You can show it again at any time.', 'Send visitors to', '3 links on your site will also go to your chosen page.', 'Hide page', 'Keep it live'] }],
  ['editor/phillips-uk.com/pages', 'taken down', "document.getElementById('se-chip-x').click()", { h1: 'phillips-uk.com', on: "document.getElementById('se-chip-x')", see: ['An example old page', 'Sends visitors to Web design', 'Taken down', 'Put back', 'Pages taken down stay here. Put back brings one back, with its words and its address.'] }],
  ['editor/phillips-uk.com/page/', '', '', { h1: 'Home', see: ['Top of the page', 'Footer, on every page'], phone: ['Your page is made of sections. Tap one to change it.', 'Undo', 'Preview', 'Publish (2)'] }],
  // stage E6 (Copy Desk ui-admin-editor-pictures-details; Figma 1873:33157, 1874:33270, 1874:33518, 1877:33574): Pictures,
  // a picture opened, Choose a picture and Site details
  ['editor/phillips-uk.com/pictures', '', '', { h1: 'phillips-uk.com', on: "document.querySelector('#se-tabs [data-t=pictures][aria-selected=true]')", see: ['Pages', 'Pictures', 'Site details', 'Add a picture once, then use it on any page.', 'All (7)', 'In use (5)', 'Not used (2)', 'Add pictures', 'On 3 pages', 'On 1 page', 'Not used yet', 'Describe this picture'], phone: ['Sharing picture', 'Add a picture once, then use it on any page.', 'In use', 'Not used', 'Add pictures'], phoneOn: null }],
  ['editor/phillips-uk.com/pictures', 'search, no match', "var q = document.getElementById('se-lq'); q.value = 'zebra'; q.dispatchEvent(new Event('input'))", { h1: 'phillips-uk.com', see: ['No picture matches \u201czebra\u201d.', 'Clear search'] }],
  ['editor/phillips-uk.com/pictures', 'picture open', "var t = setInterval(function () { var x = document.querySelector('#se-lgrid .se-tile'); if (x) { clearInterval(t); x.click(); } }, 50)", { h1: 'phillips-uk.com', layer: 'se-pp', see: ['Picture', '920 \u00d7 1200 pixels', 'This picture came with your site. You can replace it on any page, but it can\u2019t be removed.', 'What the picture shows', 'These words change on all 3 pages when you publish.', 'Used on', 'Open \u2192'] }],
  ['editor/phillips-uk.com/pictures', 'added picture open', "var t = setInterval(function () { var x = document.querySelectorAll('#se-lgrid .se-tile'); if (x.length > 5) { clearInterval(t); x[5].click(); } }, 50)", { h1: 'phillips-uk.com', layer: 'se-pp', see: ['Picture', 'What the picture shows', 'Remove picture'] }],
  ['editor/phillips-uk.com/page/', 'choose a picture', "document.querySelector('.se-row[data-part=ways] .se-rn').click(); setTimeout(function () { [].filter.call(document.querySelectorAll('#se-fields button'), function (b) { return b.textContent.trim() === 'Change picture'; })[0].click(); if (innerWidth < 768) document.getElementById('se-psh-site').click(); }, 400)", { h1: 'Home|Two ways to work together', layer: 'se-cp', phone: ['Pictures on your site', 'Fits this spot', 'Too small for this spot'], see: ['Choose a picture', 'Your pictures', 'Add a new picture', 'Choose a picture at least 2384 pixels wide so it looks sharp.', 'In use here', 'Too small for this spot'] }],
  ['editor/phillips-uk.com/details', '', '', { h1: 'phillips-uk.com', on: "document.querySelector('#se-tabs [data-t=details][aria-selected=true]')", see: ['Set these once. They show on every page and tell Google about your business.', 'Your business', 'Business name', 'Logo', 'Your logo is part of your site\u2019s design. Ask Phillips. to change it.', 'Contact and location', 'Phone', 'Leave blank to keep it off your site.', 'Public address', 'Areas you cover', 'Visitors can contact you through your contact form. Your email address never appears on your site.', 'Social links', 'LinkedIn', 'Add a social link', '2 of 6 links.', 'Company details', 'Limited companies must provide these details by law. They show at the foot of every page.', 'Registered company name', 'Company number', 'Registered office address'], phoneOn: null }],
  ['editor/phillips-uk.com/details', 'social link open', "var t = setInterval(function () { var x = document.querySelector('.se-soc-h'); if (x) { clearInterval(t); x.click(); } }, 50)", { h1: 'phillips-uk.com', see: ['Which site?', 'Link to your page', 'Remove link'] }],
  // stage E5 (Copy Desk ui-admin-editor-menu-footer; Figma 1863:31322, 1864:31584, 1864:32362, 1864:33405, 1864:33600)
  ['editor/phillips-uk.com/footer', '', '', { h1: 'Bottom of every page', on: "!document.getElementById('se-panel').hidden", see: ['Changes here show on every page once you publish.', 'Links in Services', '3 of 6', 'Add a link', 'Always on every page', 'Privacy, Terms, Cookie settings, "Powered by Phillips." and the group links can\'t be removed.'] }],
  ['editor/phillips-uk.com/footer', 'link open', "document.querySelector('.se-irow[data-item=\"foot1.1\"] .se-rn').click(); document.querySelector('[data-ibody=\"foot1.1\"] .se-goto').click()", { h1: 'Bottom of every page', see: ['Text', 'Goes to', 'Choose a live page or the contact form.', 'Web design', 'Contact form'] }],
  ['editor/phillips-uk.com/top', '', '', { h1: 'Top of every page', on: "!document.getElementById('se-panel').hidden", see: ['Button text', 'Goes to', 'All free checks', 'Choose a live page or the contact form.'] }],
  ['editor/phillips-uk.com/page/', 'parts to move', "if (innerWidth < 768) document.querySelector('#se-pvsw [data-v=parts]').click(); document.querySelector('.se-parts').scrollIntoView()", { h1: 'Home', see: ['Drag to move sections, or hide them.', 'Hidden', 'Always at the top of the page.', 'Always at the bottom of the page.'], phone: ['Use the dots to move a section. Tap Hide to stop visitors seeing it.', 'Two ways to work together'] }],
  // drag parts (Lewis, 16 Dec 2026): the grip menu, and the tip on a part that can't hide
  ['editor/phillips-uk.com/page/', 'grip menu', "document.querySelectorAll('.se-row:not(.fixed) .se-grip')[1].click()", { h1: 'Home', see: ['Move up', 'Move down'] }],
  ['editor/phillips-uk.com/page/', 'can\u2019t hide tip', "document.querySelector('.se-eye.off').click()", { h1: 'Home', see: ['Can\u2019t hide this part. Links on the site point here.'] }],
  ['editor/phillips-uk.com/page/', 'part open', "document.querySelector('.se-row[data-part=hero] .se-rn').click()", { h1: 'Home|Top of the page', on: "!document.getElementById('se-panel').hidden", see: ['Line under the heading', 'Earlier versions (2)', 'Use this version', 'Next section'], phone: ['Line under the heading', 'Earlier versions (2)', 'Use this version', 'Next: Two ways to work together'] }],
  // stage E3 (Copy Desk ui-admin-editor-parts-items): a list's items as slim rows, one open below its row
  ['editor/phillips-uk.com/page/', 'list open', "document.querySelector('.se-row[data-part=faq] .se-rn').click(); document.querySelector('[data-item=\"faq.2\"] .se-rn').click()", { h1: 'Home|Common questions', on: "!document.getElementById('se-panel').hidden", see: ['Questions', '4 of 5', 'Hidden', 'Add a question', 'Question', 'Answer'], wide: ['Click a question to edit it.'] }],
  ['editor/phillips-uk.com/page/', 'item menu', "document.querySelector('.se-row[data-part=faq] .se-rn').click(); setTimeout(function () { document.querySelector('.se-irow .se-grip').click(); }, 1200)", { h1: 'Home|Common questions', on: "!document.getElementById('se-panel').hidden", see: ['Move down'] }],
  // (the example keeps what earlier widths added: once the list is full, the question added before is opened instead)
  ['editor/phillips-uk.com/page/', 'item added', "document.querySelector('.se-row[data-part=faq] .se-rn').click(); var a = document.querySelector('#se-fields .se-addrow'); if (a) a.click(); else [].filter.call(document.querySelectorAll('#se-fields .se-irow'), function (r) { return /Add the question/.test(r.textContent); })[0].querySelector('.se-rn').click()", { h1: 'Home|Common questions', on: "[].some.call(document.querySelectorAll('#se-fields .se-rm'), function (b) { return !!b.offsetParent; })", see: ['Add the question', 'Fill this in before you publish.', 'Remove this question'] }],
  ['editor/phillips-uk.com/page/', 'figures open', "document.querySelector('.se-row[data-part=experience] .se-rn').click()", { h1: 'Home|Track record', on: "!document.getElementById('se-panel').hidden", see: ['Figures', '4 of 4', 'This list needs exactly 4 figures.'] }],
  // stage E3: Add a part, the picker, and a part the owner added
  ['editor/phillips-uk.com/page/', 'add a part', "document.querySelector('.se-addpart').click()", { h1: 'Home', layer: 'se-pk', see: ['Add a section', 'Pick a design from your site. Nothing goes live until you publish.', 'Text and picture', 'A heading, a few lines and a picture.', 'Three cards', 'Figures', 'Questions', 'Steps', 'Text and button', 'It goes below Text and picture. You can move it later.', 'Cancel', 'Add section'] }],
  ['editor/phillips-uk.com/page/', 'added part open', "document.querySelector('.se-row[data-part=add-ex0001] .se-rn').click()", { h1: 'Home|Text and picture', on: "!document.getElementById('se-panel').hidden", see: ['Needs words', 'Only you can see this section. Replace the example words and any picture, then publish.', '0 of 3 boxes done', 'Heading', 'Picture', 'Change picture', 'Remove section', 'Previous section'], phone: ['Needs words', 'Only you can see this section. Replace the example words and any picture, then publish.', '0 of 3 boxes done', 'Change picture', 'Last section'] }],
  ['editor/phillips-uk.com/page/', 'page settings', "document.getElementById(innerWidth < 620 ? 'se-settings-2' : 'se-settings').click()", { h1: 'Home|Page settings', on: "!document.getElementById('se-panel').hidden", see: ['Page title', 'Google usually shows this title. Your site name is added for you.', 'Description', 'The two lines under it.', 'When someone shares this page', 'Using your site\u2019s sharing picture.', 'Use a picture for this page', 'Change the site\u2019s picture', 'How it may look on Google'] }],
  ['editor/phillips-uk.com/page/', 'picture open', "document.querySelector('.se-row[data-part=ways] .se-rn').click()", { h1: 'Home|Two ways to work together', on: "!document.getElementById('se-panel').hidden", see: ['Picture', 'Change picture', 'What the picture shows', 'Earlier versions (1)', 'Use this version'] }],
  // a made-up 3000 by 1800 picture, chosen as if from the file picker: the fit step in the shape this screen sees
  ['editor/phillips-uk.com/page/', 'fit the picture', "document.querySelector('.se-row[data-part=ways] .se-rn').click(); var c = document.createElement('canvas'); c.width = 3000; c.height = 1800; var x = c.getContext('2d'); x.fillStyle = '#2a6f97'; x.fillRect(0, 0, 3000, 1800); var d = atob(c.toDataURL('image/jpeg', 0.6).split(',')[1]), a = new Uint8Array(d.length); for (var i = 0; i < d.length; i++) a[i] = d.charCodeAt(i); var t = new DataTransfer(); t.items.add(new File([a], 'example.jpg', { type: 'image/jpeg' })); var inp = document.querySelector('[data-pic] input[type=file]'); inp.files = t.files; inp.dispatchEvent(new Event('change'))", { h1: 'Home|Two ways to work together', on: "!!document.querySelector('.se-fit')", see: ['Fit the picture', 'Drag to move it. Use the slider to zoom.', 'Zoom', 'Choose another', 'Use this picture'] }],
  // never lose work (stage E2, Lewis 16 Dec 2026, Figma page 18): More, Discard all changes, Share preview, a save that
  // failed, and leaving while a change can't save
  // Tester fixes 1 (Copy Desk ui-admin-editor-tester-fixes-1; Figma 1912:37114, 1912:37747, 1912:38309, 1913:39671)
  ['editor/phillips-uk.com/page/', 'earlier versions', "var m = [].filter.call(document.querySelectorAll('[data-h=more]'), function (b) { return b.offsetParent; })[0]; m.click(); [].filter.call(document.querySelectorAll('#se-menu .se-mi'), function (b) { return b.textContent === 'Earlier versions'; })[0].click(); ", { h1: 'Home|Earlier versions of Home', on: "!document.getElementById('se-panel').hidden", see: ['See every published version of this page.', 'Live now', 'As first built', 'View version', 'Use this version'] }],
  ['editor/phillips-uk.com/page/', 'viewing a version', "var m = [].filter.call(document.querySelectorAll('[data-h=more]'), function (b) { return b.offsetParent; })[0]; m.click(); [].filter.call(document.querySelectorAll('#se-menu .se-mi'), function (b) { return b.textContent === 'Earlier versions'; })[0].click(); setTimeout(function () { document.querySelectorAll('.se-vrow')[1].querySelector('.btn').click(); }, 1200)", { h1: 'Home|Earlier versions of Home', see: ['Back to my draft', ' as published '] }],
  ['editor/phillips-uk.com/page/', 'put back confirm', "var m = [].filter.call(document.querySelectorAll('[data-h=more]'), function (b) { return b.offsetParent; })[0]; m.click(); [].filter.call(document.querySelectorAll('#se-menu .se-mi'), function (b) { return b.textContent === 'Earlier versions'; })[0].click(); setTimeout(function () { var b = document.querySelectorAll('.se-vrow')[1].querySelectorAll('.btn'); b[b.length - 1].click(); }, 1200)", { h1: 'Home|Earlier versions of Home', layer: 'se-cf', see: ['Use this version', 'You can undo this until you publish.'] }],
  ['editor/phillips-uk.com/page/', 'more menu', "var m = [].filter.call(document.querySelectorAll('[data-h=more]'), function (b) { return b.offsetParent; })[0]; m.click(); ", { h1: 'Home', see: ['Share preview', 'Discard all changes'] }],
  ['editor/phillips-uk.com/page/', 'discard confirm', "var m = [].filter.call(document.querySelectorAll('[data-h=more]'), function (b) { return b.offsetParent; })[0]; m.click(); [].filter.call(document.querySelectorAll('#se-menu .se-mi'), function (b) { return b.textContent === 'Discard all changes'; })[0].click()", { h1: 'Home', layer: 'se-cf', see: ['Discard all unpublished changes on this page?', 'This removes all unpublished changes on this page. Your footer changes and live page stay as they are.', 'Discard all changes', 'Keep changes'] }],
  ['editor/phillips-uk.com/page/', 'share preview', "var m = [].filter.call(document.querySelectorAll('[data-h=more]'), function (b) { return b.offsetParent; })[0]; m.click(); [].filter.call(document.querySelectorAll('#se-menu .se-mi'), function (b) { return b.textContent === 'Share a preview'; })[0].click()", { h1: 'Home', layer: 'se-sh', see: ['Share a preview of Home', 'Anyone with this link can see your unpublished changes to this page for 7 days.', 'Link expires on 24 Dec 2026.', 'Your latest changes appear in the preview too.', 'Stop sharing', 'Copy link'] }],
  ['editor/phillips-uk.com/page/', 'save failed', "var f0 = window.fetch; window.fetch = function (u) { return String(u).indexOf('/admin/api/site/save') !== -1 ? Promise.reject(new Error('offline')) : f0.apply(this, arguments); }; document.querySelector('.se-row[data-part=hero] .se-rn').click(); var i = document.querySelector('#se-fields [data-id]'); i.value += ' x'; i.dispatchEvent(new Event('input')); i.blur(); if (innerWidth < 620) { var t = setInterval(function () { if (document.querySelector('.se-st-bad')) { clearInterval(t); document.getElementById('se-save').click(); } }, 50); }", { h1: 'Home|Top of the page', on: "innerWidth < 620 || !document.getElementById('se-panel').hidden", see: ['Couldn\u2019t save your changes. Trying again.', 'Try again'] }],
  ['editor/phillips-uk.com/page/', 'leaving', "var f0 = window.fetch; window.fetch = function (u) { return String(u).indexOf('/admin/api/site/save') !== -1 ? Promise.reject(new Error('offline')) : f0.apply(this, arguments); }; document.querySelector('.se-row[data-part=hero] .se-rn').click(); var i = document.querySelector('#se-fields [data-id]'); i.value += ' x'; i.dispatchEvent(new Event('input')); i.blur(); var t = setInterval(function () { if (document.querySelector('.se-st-bad')) { clearInterval(t); document.getElementById('se-save').click(); document.querySelector(innerWidth < 620 ? '#tabbar a[href]' : '#se-up').click(); } }, 50)", { h1: 'Home', layer: 'se-cf', see: ['You have unsaved changes.', 'Stay to let your changes save. If you leave, unsaved changes will be lost.', 'Leave anyway', 'Stay'] }],
  ['editor/phillips-uk.com/page/', 'phone preview', "document.querySelector('#se-dev [data-d=phone]').click()", { h1: 'Home', see: ['Top of the page'] }],
  ['settings', '', '', { h1: 'Settings', see: ['Xero'] }],
  ['settings', 'Xero open', "document.querySelector('#st-conns button.adm-h').click()", { h1: 'Settings', on: TAB('#st-conns button.adm-h'), see: ['Example Group Ltd'] }],
  ['settings', 'Google data open', "document.querySelectorAll('#st-conns button.adm-h')[4].click()", { h1: 'Settings', on: "document.querySelectorAll('#st-conns button.adm-h')[4]", see: [S.ACCOUNT] }],
  ['settings', 'data shape open', "document.querySelectorAll('#st-shape button.adm-h').forEach(b => b.click())", { h1: 'Settings', on: "document.querySelectorAll('#st-shape button.adm-h')", see: ['Example Opticians'] }],
  ['overview', 'switcher open', "document.querySelector((innerWidth < 1024 ? '#adm-sw-top' : '#adm-sw') + ' .adm-sw-btn').click()", { h1: 'Overview', on: "document.querySelector((innerWidth < 1024 ? '#adm-sw-top' : '#adm-sw') + ' .adm-sw-btn')", see: ['Phillips Group'] }],
  ['overview', 'menu sheet', "innerWidth < 1024 ? document.getElementById('adm-menu-tab').click() : 0", { h1: 'Overview', on: "innerWidth < 1024 ? document.body.classList.contains('adm-sheet') : true" }],
];
// the seeds' own test (rule 0): each unbroken seed keeps a run of 62+ characters with no space, hyphen or slash, and the
// long dropdown choice stays 60+ characters; on the page each is looked for by its first 24 unbroken characters (a long
// task is cut to 77 characters, a web address loses its https://), the choice by its whole text
const RUN = v => v.split(/[\s/-]+/).reduce((a, b) => (b.length > a.length ? b : a), '');
const MARK = v => (v === S.CHOICE ? v : RUN(v).slice(0, 24));
const SEED_NAME = Object.fromEntries(Object.entries(S).map(([k, v]) => [v, k]));
function seedsOk() {
  const bad = [];
  for (const [k, v] of Object.entries(S)) { if (k === 'CHOICE' ? v.length < 60 : RUN(v).length < 62) bad.push(`the ${k} seed is no longer long (${k === 'CHOICE' ? v.length + ' characters, 60 wanted' : 'longest unbroken run ' + RUN(v).length + ', 62 wanted'})`); }
  return bad;
}

async function chrome() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'admcheck-'));
  const proc = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
  const portFile = path.join(dir, 'DevToolsActivePort');
  for (let i = 0; i < 100 && !fs.existsSync(portFile); i++) await new Promise(r => setTimeout(r, 100));
  const port = fs.readFileSync(portFile, 'utf8').split('\n')[0];
  const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const pageT = list.find(t => t.type === 'page');
  const ws = new WebSocket(pageT.webSocketDebuggerUrl);
  await new Promise(r => ws.addEventListener('open', r, { once: true }));
  let id = 0; const wait = new Map(), events = [];
  ws.addEventListener('message', m => { const d = JSON.parse(m.data); if (d.id && wait.has(d.id)) { wait.get(d.id)(d); wait.delete(d.id); } else if (d.method) events.push(d.method); });
  const send = (method, params = {}) => new Promise(r => { const i = ++id; wait.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Page.enable');
  return { send, events, close: () => { try { ws.close(); } catch {} proc.kill(); try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {} } };
}

// Rule 0, inside the page: is this the screen the check meant to test? Returns what is missing (empty when it opened).
const LOADED = (want, on) => {
  const miss = [];
  const vis = el => { if (!el || !el.isConnected) return false; const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none') return false;
    const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const app = document.querySelector('#app');
  if (!app) return ['the admin page is not there (no #app): /admin did not serve admin.html'];
  if (app.hidden) return ['the signed-out screen is showing: the preview did not sign in (a sign-in bounce)'];
  const panes = [...document.querySelectorAll('[data-pane]')].filter(p => !p.hidden), pane = panes[0];
  if (panes.length !== 1 || pane.dataset.pane !== want.pane) return [`the router showed ${panes.map(p => '"' + p.dataset.pane + '"').join(' and ') || 'no place'}, not "${want.pane}" (an address it doesn't know falls back to the Overview)`];
  const h1 = [...pane.querySelectorAll('h1')].find(vis), head = h1 ? h1.textContent.replace(/\s+/g, ' ').trim() : '';
  if (!new RegExp('^(?:' + want.h1 + ')$').test(head)) miss.push(head ? `its heading reads "${head.slice(0, 40)}", not "${want.h1}"` : 'it has no heading');
  const open = [...document.querySelectorAll('#cf, #lc, #se-rv, #se-cf, #se-sh, #se-pk, #se-np, #se-td, #se-pp, #se-cp, #se-hp, #p-setdlg, .adm-dw-wrap')].filter(e => !e.hidden && vis(e)), layer = open[open.length - 1] || null;
  if (want.layer && (!layer || layer.id !== want.layer)) miss.push(`the ${want.layer} drawer or card did not open${layer ? ' (#' + layer.id + ' is open instead)' : ''}`);
  if (!want.layer && layer) miss.push(`#${layer.id} is open on a screen meant to have no drawer or card`);
  if (want.on) { const got = on(), els = got === true || got === false ? null : got instanceof Element ? [got] : got ? [...got] : [];
    if (els === null) { if (!got) miss.push('what its act should switch on is off'); }
    else if (!els.length) miss.push('what its act should switch on is not on the page');
    else for (const el of els) { const off = ['aria-pressed', 'aria-selected', 'aria-expanded', 'aria-checked'].find(a => el.hasAttribute(a) && el.getAttribute(a) !== 'true');
      if (!vis(el) || off) { miss.push(`its act did not switch on ${el.id ? '#' + el.id : (el.getAttribute('data-t') || el.getAttribute('data-range') || el.getAttribute('data-s') || el.textContent.trim()).slice(0, 30)}${off ? ' (' + off + ' is ' + el.getAttribute(off) + ')' : ' (not showing)'}`); break; } } }
  // the text on screen: what is rendered (closed folds and hidden places are not), plus dropdown choices and field values
  const scope = layer && want.layer ? layer : document.body;
  let text = scope.innerText;
  for (const f of scope.querySelectorAll('select, input, textarea')) if (vis(f)) text += '\n' + (f.tagName === 'SELECT' ? [...f.options].map(o => o.text).join('\n') : f.value);
  for (const [label, mark] of want.see) if (!text.includes(mark)) miss.push(`${label} is not on screen${want.layer ? ' in the ' + want.layer + ' drawer or card' : ''}`);
  return miss;
};

// Runs inside the page. Returns a list of findings.
const AUDIT = async (SYS) => {
  const W = SYS.width || innerWidth, size = W < 620 ? 'phone' : W < 1024 ? 'tab' : 'desk', out = [];
  const px = v => Math.round(parseFloat(v));
  const vis = el => { if (!el || !el.isConnected) return false; const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none') return false;
    if (el.closest('details:not([open])') && !el.closest('summary')) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (el.offsetParent !== null || cs.position === 'fixed' || cs.position === 'sticky'); };
  const where = el => (el.id ? '#' + el.id : el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : el.tagName.toLowerCase()).slice(0, 40);
  const app = document.querySelector('#app');
  if (!app || app.hidden) return ['the admin did not open (signed-out screen showing)'];
  if (document.documentElement.scrollWidth > W + 1) out.push(`sideways scroll: page is ${document.documentElement.scrollWidth}px wide`);
  // I. wide windows: the page uses the room beside the sidebar (up to the cap) and sits in the middle of it
  { const pg = document.querySelector('#adm-page'), mn = document.querySelector('.app > .main');
    if (W >= 1024 && pg && mn) {
      const m = mn.getBoundingClientRect(), r = pg.getBoundingClientRect(), padX = px(getComputedStyle(pg).paddingLeft) + px(getComputedStyle(pg).paddingRight);
      // the room the Editor's Help leaves beside it (E7: the page stays usable beside Help) is not the page's
      const keep = px(getComputedStyle(mn).paddingRight), mw = m.width - keep, mr = m.right - keep;
      const want = Math.min(mw, SYS.wide + padX);
      if (r.width < want - 2) out.push(`wide window: the page is ${Math.round(r.width)}px wide where ${Math.round(want)}px fits`);
      if (Math.abs((r.left - m.left) - (mr - r.right)) > 2) out.push(`wide window: the page sits ${Math.round(r.left - m.left)}px from the left and ${Math.round(m.right - r.right)}px from the right`);
    } }
  const ED = /^#editor/.test(location.hash);
  // an open drawer or centred card is the screen: only it is checked for main buttons and words
  const layer = [...document.querySelectorAll('#cf, #lc, #se-rv, #se-cf, #se-sh, #se-pk, #se-np, #se-td, #se-pp, #se-cp, #se-hp, #p-setdlg, .adm-dw-wrap')].filter(e => !e.hidden).pop() || null;
  const texts = []; { const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n; (n = tw.nextNode());) { const el = n.parentElement; if (!n.textContent.trim() || !el || !vis(el) || el.closest('script, style, [aria-hidden="true"], .dash-sr, #signin')) continue;
      if (parseFloat(getComputedStyle(el).fontSize) === 0) continue;
      texts.push([n, el]); } }
  // A. type scale (tablet uses the desktop scale)
  { const k = size === 'phone' ? 'phone' : 'desk', scale = SYS.scale[k].concat(ED ? SYS.editor[k] : []), off = {};
    for (const [n, el] of texts) { if (el.closest('.se-shc-b')) continue;   // the card drawn as another app would show it (E29)
      const z = Math.round(parseFloat(getComputedStyle(el).fontSize) * 2) / 2; if (!scale.includes(z)) (off[z] = off[z] || []).push(n.textContent.trim().slice(0, 18) + ' (' + where(el) + ')'); }
    for (const [z, l] of Object.entries(off)) out.push(`size ${z}px is off the type scale (${l.length}×, e.g. "${l[0]}")`); }
  // B. calm record: no verdict colours
  { const root = getComputedStyle(document.documentElement), bad = {};
    for (const t of ['--ok', '--ok-wash', '--ok-dot', '--attn', '--attn-wash', '--attn-dot', '--bad', '--bad-wash', '--bad-dot']) { const v = root.getPropertyValue(t).trim(); if (!v) continue; const p = document.createElement('i'); p.style.color = v; document.body.appendChild(p); bad[getComputedStyle(p).color] = t; p.remove(); }
    const hits = new Set();
    // (the Editor's E2 red for a failed save and Discard went with the calm colours, Figma page 27, 2539:39962, 24 Dec 2026)
    for (const el of document.body.querySelectorAll('*')) { if (!vis(el)) continue; const cs = getComputedStyle(el);
      for (const k of ['color', 'backgroundColor', 'borderTopColor', 'borderLeftColor']) { const c = cs[k]; if (bad[c] && !(k !== 'color' && k !== 'backgroundColor' && parseFloat(cs[k.replace('Color', 'Width')]) === 0)) hits.add(bad[c] + ' on ' + where(el)); }
      for (const pe of ['::before', '::after']) { const ps = getComputedStyle(el, pe); if (ps.content !== 'none' && bad[ps.backgroundColor]) hits.add(bad[ps.backgroundColor] + ' on ' + where(el) + pe); } }
    if (hits.size) out.push(`verdict colour (say it in words, ink and brand only): ${[...hits].slice(0, 4).join('; ')}${hits.size > 4 ? ' and ' + (hits.size - 4) + ' more' : ''}`); }
  // C. panels
  { const bad = new Set(), want = size === 'phone' ? SYS.panel.padPhone : SYS.panel.pad;
    for (const p of [...app.querySelectorAll('.dash-panel')].filter(vis)) { if (p.matches('.se-pglist')) continue;   // the Editor's list card runs edge to edge (2533:2181)
      const cs = getComputedStyle(p);
      if (px(cs.borderTopLeftRadius) !== SYS.panel.radius) bad.add(`${where(p)} radius ${px(cs.borderTopLeftRadius)}`);
      if (px(cs.paddingLeft) !== want) bad.add(`${where(p)} padding ${px(cs.paddingLeft)}`); }
    if (bad.size) out.push(`panels off the kit (radius ${SYS.panel.radius}, padding ${want}): ${[...bad].slice(0, 4).join(', ')}`); }
  // D. no eyebrows
  for (const h of [...document.querySelectorAll('h1, h2, h3')].filter(vis)) { if (parseFloat(getComputedStyle(h).fontSize) < 19) continue; const p = h.previousElementSibling;
    if (p && vis(p) && !p.matches('#se-pnum, .dash-back, nav, button, a.btn, img, svg') && !p.children.length && p.textContent.trim() && p.textContent.trim().length < 40 && parseFloat(getComputedStyle(p).fontSize) <= 15) out.push(`small label "${p.textContent.trim().slice(0, 20)}" above "${h.textContent.trim().slice(0, 20)}" (no eyebrows)`); }
  // E. one main action: a main button is filled with the brand colour, whatever its class says
  { const probe = document.createElement('i'); probe.style.color = getComputedStyle(document.documentElement).getPropertyValue('--brand'); document.body.appendChild(probe); const brand = getComputedStyle(probe).color; probe.remove();
    const scope = layer || app, mains = [...scope.querySelectorAll('a, button')].filter(b => vis(b) && b.textContent.trim() && getComputedStyle(b).backgroundColor === brand && !b.disabled);
    if (mains.length > 1) out.push(`${mains.length} main buttons on one screen (${mains.slice(0, 3).map(b => '"' + b.textContent.trim().slice(0, 20) + '"').join(', ')}): keep one, make the rest White or Tint`); }
  // F. less text (the Editor's Google and sharing previews are the page's own words; lists, tables, facts, menus, forms and the shell don't count; a document's own text is the page)
  if (!layer) { const DATA = '.dash-rows, .dash-facts, .dash-meter, .adm-qs, .adm-chs, .adm-hs, .adm-h-more, .adm-board, .adm-table, .dash-stats, .dash-tabs, .adm-steps, .side, .top, .tabbar, label, select, button, .btn, .dash-menu, .dash-tag, .pr-fields, .sc-chart, .sc-legend, .dm-pick, .doc, .adm-perf, .lk-list, .dash-notice, .pr-savebar, .se-ov-steps, .se-ov-chks, .se-ov-chs-list, .se-shc, .se-gp';
    let words = 0; for (const [n, el] of texts) { if (el.closest(DATA) || el.closest('.adm-dw-wrap, #cf, #lc, #se-rv, #se-cf, #se-sh, #se-pk')) continue; words += n.textContent.split(/\s+/).filter(Boolean).length; }
    const page = document.querySelector('#adm-page'), pan = document.querySelector('#se-panel'),
      // a section open in the Editor on a phone fills the screen and scrolls inside itself, so its own length counts
      h = Math.max(page ? page.getBoundingClientRect().height : innerHeight, ED && W < 768 && pan && vis(pan) ? Math.max(...[pan, ...pan.querySelectorAll('*')].map(e => e.scrollHeight)) : 0), screens = Math.max(1, h / SYS.screen[size]);
    const per = Math.round(words / screens), budget = SYS.words[size === 'phone' ? 'phone' : 'desk'];
    if (per > budget) out.push(`word budget: ${per} words a screen, budget ${budget} (hide first: cut, or put it behind a tap)`); }
  // J. text cut off: past the screen edge outside the kit's sideways scrollers, or sideways by a box that hides overflow
  { const SCROLLERS = '.adm-scroll, .dash-tabs, .adm-board, .doc pre, .doc .tbl, .pr-quote', edge = new Set(), cut = new Set();
    const say = (n, el, x) => `"${n.textContent.trim().slice(0, 24)}" in ${where(el)}${x}`;
    for (const [n, el] of texts) {
      let faded = false; for (let a = el; a && a !== document.body; a = a.parentElement) if (getComputedStyle(a).opacity === '0') { faded = true; break; }
      if (faded) continue;   // a tooltip waiting for a hover
      const inScroller = !!el.closest(SCROLLERS), rg = document.createRange(); rg.selectNodeContents(n);
      for (const r0 of rg.getClientRects()) {
        let l = r0.left, rr = r0.right, by = null;
        for (let a = el; a && a !== document.body && a !== document.documentElement; a = a.parentElement) {
          const cs = getComputedStyle(a); if (cs.overflowX === 'visible') continue;
          const b = a.getBoundingClientRect(), named = a.matches(SCROLLERS), clipping = cs.overflowX === 'hidden' || cs.overflowX === 'clip';
          // an ellipsis is meant, and so is the sideways scroll of a named scroller; anything else past a box's side is cut
          if (!by && !named && !(clipping && cs.textOverflow === 'ellipsis') && (rr > b.right + 1 || l < b.left - 1)) by = a;
          l = Math.max(l, b.left); rr = Math.min(rr, b.right);
        }
        if (by) { cut.add(say(n, el, by === el ? '' : ' by ' + where(by))); break; }
        if (!inScroller && rr - l > 0.5 && (rr > W + 1 || l < -1)) { edge.add(say(n, el, rr > W + 1 ? ' runs to ' + Math.round(rr) : ' starts at ' + Math.round(l))); break; }
      }
    }
    // form fields: past the screen edge, or past the side of the box around them that isn't a named scroller
    for (const f of [...document.querySelectorAll('select, textarea, input:not([type=checkbox]):not([type=radio]):not([type=hidden])')].filter(vis)) {
      if (f.closest('#signin')) continue;
      const r = f.getBoundingClientRect(), name = (f.getAttribute('aria-label') || f.name || f.id || f.tagName.toLowerCase()).slice(0, 24);
      if (!f.closest(SCROLLERS) && (r.right > W + 1 || r.left < -1)) { edge.add(`the ${f.tagName.toLowerCase()} "${name}" ${r.right > W + 1 ? 'runs to ' + Math.round(r.right) : 'starts at ' + Math.round(r.left)}`); continue; }
      for (let a = f.parentElement; a && a !== document.body && a !== document.documentElement; a = a.parentElement) {
        const cs = getComputedStyle(a); if (cs.overflowX === 'visible') continue;
        if (a.matches(SCROLLERS)) break;
        const b = a.getBoundingClientRect(); if (r.right > b.right + 1 || r.left < b.left - 1) cut.add(`the ${f.tagName.toLowerCase()} "${name}" by ${where(a)}`);
        break;
      }
    }
    const list = s => [...s].slice(0, 4).join('; ') + (s.size > 4 ? ' and ' + (s.size - 4) + ' more' : '');
    if (edge.size) out.push(`text past the screen edge at ${W} (let it wrap: overflow-wrap anywhere): ${list(edge)}`);
    if (cut.size) out.push(`text cut off by its box (let it wrap: overflow-wrap anywhere; only an ellipsis may hide it): ${list(cut)}`); }
  // G. the admin shell (a page open in the Editor fills the screen with its own bars, body.se-full: E37 and D1)
  const FULL = document.body.classList.contains('se-full');
  if (FULL && W < 620 && ![...document.querySelectorAll('#se-pg-bar, #se-panel, [data-pane="sitepage"] .dash-back')].some(vis)) out.push('a page open in the Editor on a phone: none of its own bars show');
  // The full-screen editor (Lewis, 13 Dec 2026) hides the admin's bars from 620 up and shows its own: a back link to Site
  // and the page's Undo changes, Preview and Publish. On phones too since E37 (19 Dec 2026).
  const full = document.body.classList.contains('se-full') && W >= 620;
  if (full) {
    const eb = document.querySelector('[data-pane="sitepage"] > .ph');
    if (!vis(eb)) out.push('full-screen editor: no editor bar');
    else { if (!vis(eb.querySelector('.dash-back'))) out.push('full-screen editor: no way back to Site'); if (!vis(document.querySelector('#se-publish'))) out.push('full-screen editor: no Publish in the bar'); }
    if (vis(document.querySelector('#adm-side')) || vis(document.querySelector('#adm-top')) || vis(document.querySelector('#tabbar'))) out.push('full-screen editor: an admin bar still shows');
  }
  else { const side = document.querySelector('#adm-side'), top = document.querySelector('#adm-top'), bar = document.querySelector('#tabbar'), sheet = document.body.classList.contains('adm-sheet');
    if (!vis(top) && !sheet && !FULL) out.push('no top bar');
    const places = [...side.querySelectorAll('.nav a[data-view]')];
    if (places.length > SYS.places) out.push(`${places.length} places in the sidebar, ${SYS.places} at most`);
    if (side.querySelectorAll('.adm-grp').length && [...side.querySelectorAll('.adm-grp')].some(g => /[A-Z]{2}/.test(g.textContent) || getComputedStyle(g).textTransform === 'uppercase')) out.push('group names in capitals (sentence case only)');
    if (W >= 1024) { if (!vis(side)) out.push('desktop: no sidebar'); if (vis(bar)) out.push('desktop: the tab bar shows'); }
    else if (!FULL) { if (vis(side) && !sheet) out.push('below 1024: the sidebar shows (only as the Menu sheet)'); if (!vis(bar)) out.push('below 1024: no tab bar');
      const t = [...bar.children].filter(vis); if (t.length > SYS.tabs) out.push(`${t.length} items on the tab bar, ${SYS.tabs} at most`);
      if (!/Menu/.test((t[t.length - 1] || {}).textContent || '')) out.push('below 1024: the last tab is not Menu'); } }
  // H. no link inside a sentence
  for (const l of [...document.querySelectorAll('#adm-page a, .adm-dw a')].filter(vis)) {
    if (l.closest('.btn, .dash-go, .dash-back, nav, .side, .top, .tabbar, .dash-menu, .dash-row, .adm-ch, summary, .dash-ph2, .adm-table td.lead, .cm-text, .dash-stat, .att') || l.matches('.btn, .dash-go, .dash-back, .dash-stat, .dash-row, .adm-ch, .se-live, .se-pvlink, .se-detrow, .se-shs-link')) continue;   // the Editor's: the link after a page's state, and rows that open a place
    const p = l.parentElement; if (!p || !/^(P|H1|H2|H3|DD|SPAN|LI|DIV|TD)$/.test(p.tagName)) continue;
    const all = p.textContent.replace(/\s+/g, ' ').trim(), own = [...p.querySelectorAll('a')].map(x => x.textContent.replace(/\s+/g, ' ').trim()).join(' ');
    if (all !== own) { out.push(`link inside a sentence: "${all.slice(0, 50)}" (make the sentence plain and put the link after it)`); break; }
  }
  return out;
};

(async () => {
  const rings = process.argv.includes('--rings'), args = process.argv.slice(2).filter(a => a !== '--rings'), si = args.indexOf('--shots'), shots = si === -1 ? null : args.splice(si, 2)[1];
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const want = args;
  const list = SCREENS.filter(s => !want.length || want.some(w => (s[0] + ' ' + (s[1] || '')).includes(w)));
  const srv = server(); await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}/admin`;
  // rule 0: the seeds are still long before any screen is opened
  const short = seedsOk();
  if (short.length) { console.log(`STOP the preview's seeds\n  - ${short.join('\n  - ')}\n\n${STOPPED}`); srv.close(); process.exit(2); }
  const c = await chrome();
  let total = 0, parts = 0, stopped = null;
  // waits up to 6 seconds for the screen to show what it should; returns what is still missing
  const loaded = async (hash, want, w) => {
    // the Editor below 768 (E37, tester fixes 12): a website opens on its places and each place is named by its own heading,
    // so an entry's phone words ("phone") replace "see" there
    const ph = w < 768 && /^editor\/[^/]+/.test(hash);
    if (ph) want = { ...want, see: want.see && (want.phone || want.see), h1: want.h1 === 'phillips-uk.com' ? PHONE_H1[hash.split('/')[2] || ''] : want.h1, on: want.phoneOn === undefined ? want.on : want.phoneOn };
    // a page open in the Editor shows in the sitepage pane (#editor/<host>/page/<path>, #editor/<host>/footer)
    const spec = { pane: /^editor\/[^/]+\/(page\/|footer$|top$)/.test(hash) ? 'sitepage' : hash.split('/')[0], h1: want.h1, layer: want.layer || null, on: !!want.on,
      see: [...(want.see || []), ...(w >= 1024 ? want.wide || [] : [])].map(v => [SEED_NAME[v] ? `the long ${SEED_NAME[v]} seed` : `"${v}"`, MARK(v)]) };
    let miss = ['could not ask the page'];
    for (let i = 0; i < 24; i++) {
      const r = await c.send('Runtime.evaluate', { expression: `(${LOADED.toString()})(${JSON.stringify(spec)}, () => (${want.on || 'null'}))`, returnByValue: true });
      miss = (r.result && r.result.result && r.result.result.value) || [`could not ask the page: ${JSON.stringify(r.result && r.result.exceptionDetails || r.error).slice(0, 200)}`];
      if (!miss.length) return miss;
      await new Promise(r => setTimeout(r, 250));
    }
    return miss;
  };
  try {
    screens: for (const [hash, label, act, want] of list) {
      for (const w of WIDTHS) {
        const name = `${hash}${label ? ' (' + label + ')' : ''} @${w}`;
        await c.send('Emulation.setDeviceMetricsOverride', { width: w, height: w < 620 ? 812 : w < 1024 ? 1024 : 900, deviceScaleFactor: 1, mobile: w < 768 });
        c.events.length = 0;
        await c.send('Page.navigate', { url: base + '?t=' + Date.now() + '#' + hash });
        for (let i = 0; i < 100 && !c.events.includes('Page.loadEventFired'); i++) await new Promise(r => setTimeout(r, 50));
        await new Promise(r => setTimeout(r, 1500));
        // rule 0: the place itself has opened before its act runs, the act runs without an error, and then the screen is all there
        let miss = await loaded(hash, { h1: want.h1 }, w);
        if (!miss.length && act) {
          const a = await c.send('Runtime.evaluate', { expression: act });
          const err = a.result && a.result.exceptionDetails;
          if (err) miss = [`its act failed: ${((err.exception && err.exception.description) || err.text || '').split('\n')[0]}`];
          else await new Promise(r => setTimeout(r, 600));
        }
        if (!miss.length) miss = await loaded(hash, want, w);
        if (miss.length) { stopped = `STOP ${name}: the screen did not open, so nothing on it was checked\n  - ${miss.join('\n  - ')}`; break screens; }
        if (rings) {
          // one real Tab press, so the browser treats focus as keyboard focus
          for (const type of ['keyDown', 'keyUp']) await c.send('Input.dispatchKeyEvent', { type, key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
          const r = await c.send('Runtime.evaluate', { expression: `(${A11Y.toString()})(${w}, 'rings')`, awaitPromise: true, returnByValue: true }), v = r.result && r.result.result && r.result.result.value;
          const found = v ? v.finds.filter(f => /^(focus ring|no visible focus style)/.test(f)) : [`could not measure: ${JSON.stringify(r.result && r.result.exceptionDetails || r.error).slice(0, 300)}`];
          if (v && !v.tested) found.push('nothing to focus: did the screen open?');
          total += found.length; parts += v ? v.tested : 0;
          console.log(`${found.length ? 'FAIL' : 'ok  '} ${name}, ${v ? v.tested : 0} parts${found.map(f => '\n  - ' + f).join('')}${v ? v.checks.map(f => '\n  ~ check: ' + f).join('') : ''}`);
          continue;
        }
        const r = await c.send('Runtime.evaluate', { expression: `(${AUDIT.toString()})(${JSON.stringify({ ...SYS, width: w })})`, awaitPromise: true, returnByValue: true });
        const found = (r.result && r.result.result && r.result.result.value) || [`could not measure: ${JSON.stringify(r.result && r.result.exceptionDetails || r.error).slice(0, 300)}`];
        total += found.length;
        if (shots) { const img = await c.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }); if (img.result) fs.writeFileSync(path.join(shots, `${(hash + (label ? '-' + label : '')).replace(/[^a-z0-9]+/gi, '-').replace(/-+$/, '')}@${w}.png`), Buffer.from(img.result.data, 'base64')); }
        console.log(`${found.length ? 'FAIL' : 'ok  '} ${hash}${label ? ' (' + label + ')' : ''} @${w}${found.length ? '\n  - ' + found.join('\n  - ') : ''}`);
      }
    }
  } finally { c.close(); srv.close(); }
  if (stopped) { console.log(`${stopped}\n\n${STOPPED}`); process.exit(2); }
  if (!list.length) { console.log(`STOP: no screen's name contains "${want.join(' ')}", so nothing was checked\n\n${STOPPED}`); process.exit(2); }
  if (rings) { console.log(total ? `\n${total} finding(s): focus rings under 2px or 3:1, or without their gap (${parts} parts)` : `\nevery focus ring passes: ${parts} parts on ${list.length} screen(s)`); process.exit(total ? 1 : 0); }
  console.log(total ? `\n${total} finding(s): off the Admin Kit` : `\nall ${list.length} screen(s) opened and on the Admin Kit at ${WIDTHS.join(', ')}`);
  process.exit(total ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

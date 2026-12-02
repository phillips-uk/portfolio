#!/usr/bin/env node
// The product pictures of the industry pages and the rest of the site, drawn on the Figma "V5 Tool picture" template (group file, 03 Components, 528:503;
// Search Desk's free tools use it: src/site/toolpics.js there). Lewis, 29 Nov 2026: "for the product based sections, we have
// a figma template for these now, used on search desk already". Each is a result card (title, the Example tag, one figure,
// one visual, two rows at most) with a floating note, on the brand wash, as inline SVG on the site's tokens (pictures.css).
// Every figure is the written rules' output on a made-up demo (cloudflare/src/ads-check/demos.js, website-demos.js); if a
// demo changes, change its figures here. Text is never under 16 units of the 600-wide drawing.
//
//   node scripts/tool-pictures.cjs           write each picture between its <!-- tp:id --> markers
//   node scripts/tool-pictures.cjs --check   fail if a page is out of date or a marker is missing
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// Text with its top edge at y (as in Figma), the baseline set from the size
const T = (x, top, size, cls, s, anchor = 'start', extra = '') =>
  `<text x="${x}" y="${(top + size * 0.86).toFixed(1)}" class="${cls}" font-size="${size}" text-anchor="${anchor}"${extra}>${esc(s)}</text>`;
const r1 = n => Math.round(n * 10) / 10;
const wOf = (s, size, k = 0.56) => s.length * size * k;   // rough Manrope widths, for pills and notes

const CX = 28, CY = 22, CW = 440, CH = 320, PAD = 30, RIGHT = CW - PAD;
function frame(title, body, noteA, noteB, noteTone, label) {
  const nw = Math.round(Math.max(wOf(noteA, 17, 0.52), wOf(noteB, 26, 0.56)) + 40);
  return `<svg class="vtp" viewBox="0 0 600 400" role="img" aria-label="${esc(label)}" preserveAspectRatio="xMidYMid slice">`
    + `<rect class="tp-stage" width="600" height="400"/>`
    + `<circle class="tp-ring" cx="600" cy="80" r="270"/><circle class="tp-ring" cx="600" cy="80" r="185"/>`
    + `<g transform="translate(${CX} ${CY})"><rect class="tp-card" width="${CW}" height="${CH}" rx="22"/>`
    + T(PAD, 28, 20, 'tp-l', title)
    + `<rect class="tp-tag" x="${RIGHT - 88}" y="25" width="88" height="30" rx="15"/>${T(RIGHT - 44, 31, 16, 'tp-tagt', 'Example', 'middle')}`
    + body + `</g>`
    + `<g transform="translate(${600 - 24 - nw} 312)"><rect class="tp-note" width="${nw}" height="80" rx="18"/>`
    + T(20, 15, 17, 'tp-s', noteA) + T(20, 38, 26, ('tp-n ' + (noteTone || '')).trim(), noteB) + `</g></svg>`;
}
const pt = (cx, cy, r, a) => [r1(cx + r * Math.cos(a * Math.PI / 180)), r1(cy + r * Math.sin(a * Math.PI / 180))];
const arc = (cx, cy, r, a0, a1, cls, w) => { const [x0, y0] = pt(cx, cy, r, a0), [x1, y1] = pt(cx, cy, r, a1);
  return `<path class="${cls}" d="M${x0} ${y0}A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1} ${y1}" stroke-width="${w}" fill="none" stroke-linecap="round"/>`; };
const big = (s, top = 66) => T(PAD, top, 60, 'tp-f', s);
const sub = (s, top = 134) => T(PAD, top, 17, 'tp-s', s);
// a pill on the right: tone 'bad', 'ok' or 'info'
const pill = (right, top, s, tone = 'bad') => { const w = Math.round(wOf(s, 17, 0.56) + 28);
  const [bg, fg] = { bad: ['tp-badw', 'tp-badt'], ok: ['tp-okw', 'tp-okt'], info: ['tp-tag', 'tp-tagt'] }[tone];
  return `<rect class="${bg}" x="${right - w}" y="${top}" width="${w}" height="34" rx="17"/>${T(right - w / 2, top + 8, 17, fg, s, 'middle')}`; };
// a row: a rule above, the label, a pill on the right
const row = (y, label, p, tone, cls = 'tp-w', extra = '') => `<rect class="tp-rule" x="${PAD}" y="${y}" width="${RIGHT - PAD}" height="1.5"/>`
  + T(PAD, y + 17, 19, cls, label, 'start', extra) + (p ? pill(RIGHT, y + 11, p, tone) : '');
// a score out of 100 on a half gauge (Google's bands: 0-49 poor, 50-89 needs work, 90+ good)
const gauge = (score, line) => { const cx = CW / 2, cy = 214, R = 112, a = 180 + score / 100 * 180;
  const tone = score >= 90 ? 'tp-arc-ok' : score >= 50 ? 'tp-arc-attn' : 'tp-arc-bad';
  return arc(cx, cy, R, 180, 360, 'tp-ringtrack', 22) + arc(cx, cy, R, 180, a, tone, 22)
    + T(cx, cy - 74, 64, 'tp-f', String(score), 'middle') + T(cx, cy - 8, 17, 'tp-m', 'out of 100', 'middle')
    + T(cx - R, cy + 18, 16, 'tp-m', '0', 'middle') + T(cx + R, cy + 18, 16, 'tp-m', '100', 'middle')
    + (line ? T(PAD, 270, 17, 'tp-s', line) : ''); };
// a summary row: label left, value right
const fact = (y, label, value, cls = 'tp-w') => `<rect class="tp-rule" x="${PAD}" y="${y}" width="${RIGHT - PAD}" height="1.5"/>`
  + T(PAD, y + 17, 19, 'tp-s', label) + T(RIGHT, y + 17, 19, cls, value, 'end');

const P = {};
// ── Trades: Google Ads demo "trades" (Local trade, one campaign), Website Check demo "trades" ──
P['trades-calls'] = () => frame('Main goals, last 30 days', big('0 calls') + sub('recorded, while the ads had 345 clicks')
  + row(172, 'Contact form', '9', 'ok') + row(222, 'Calls from ads', 'None', 'bad'),
  'Recorded nothing', 'Calls from ads', 'tp-badt',
  'Example: of a made-up plumber’s two main goals, Contact form recorded 9 and Calls from ads none in 30 days, while the ads had 345 clicks');
P['trades-broad'] = () => frame('Keywords and bids', big('£557') + sub('spent on 18 broad match keywords')
  + row(172, 'Match type', 'Broad', 'bad') + row(222, 'Bids', 'Set by hand', 'bad'),
  'Negative keywords', 'None', 'tp-badt',
  'Example: a made-up plumber’s 18 broad match keywords spent £557 in 30 days on bids set by hand, with no negative keywords');
P['trades-area'] = () => { const cx = 120, cy = 186, R = 74;
  const inside = [[-30, -24], [18, -40], [34, 10], [-8, 22], [-40, 30]], out = [[-98, -58], [92, 70], [-96, 76]];
  const body = `<circle class="tp-area" cx="${cx}" cy="${cy}" r="${R}"/>`
    + inside.map(([x, y]) => `<circle class="tp-dot" cx="${cx + x}" cy="${cy + y}" r="7"/>`).join('')
    + out.map(([x, y]) => `<circle class="tp-dotout" cx="${cx + x}" cy="${cy + y}" r="6"/>`).join('')
    + T(244, 104, 17, 'tp-m', 'Your ads can show to')
    + `<circle class="tp-dot" cx="252" cy="${148 + 10}" r="7"/>` + T(268, 148, 19, 'tp-w', 'People in the area')
    + `<circle class="tp-dotout" cx="252" cy="${190 + 10}" r="6"/>` + T(268, 190, 19, 'tp-w', 'People elsewhere');
  return frame('Location setting', body, 'Set to reach people', 'In, or interested in', 'tp-badt',
    'Example: a made-up plumber’s campaign is set to reach people in, or interested in, its area, so its ads can show to people elsewhere'); };
P['trades-homepage'] = () => { const body = `<rect class="tp-box" x="${PAD}" y="78" width="210" height="112" rx="16"/>`
    + pill(PAD + 62, 92, 'Ad', 'info')
    + `<rect class="tp-track" x="${PAD + 18}" y="140" width="170" height="12" rx="6"/><rect class="tp-track" x="${PAD + 18}" y="162" width="120" height="12" rx="6"/>`
    + `<path class="tp-line" d="M${PAD + 105} 196 V226"/><path class="tp-line" d="M${PAD + 97} 218 L${PAD + 105} 228 L${PAD + 113} 218"/>`
    + `<rect class="tp-badw" x="${PAD}" y="236" width="210" height="44" rx="14"/>` + T(PAD + 105, 247, 19, 'tp-badt', 'Your homepage', 'middle')
    + T(272, 90, 52, 'tp-f', '100%') + T(272, 154, 17, 'tp-s', 'of non-brand ads') + T(272, 176, 17, 'tp-s', 'go to the homepage');
  return frame('Where the ad sends people', body, 'Send people to', 'A page for the job', '',
    'Example: the only Search ad of a made-up plumber sends people to the homepage, not a page for the job'); };
P['trades-speed'] = () => frame('Speed on a phone', gauge(24), 'Main content after', 'About 8.9 seconds', 'tp-badt',
  'Example: Google’s speed test scored a made-up plumber’s home page 24 out of 100 on a phone, with about 8.9 seconds to show the main content');
P['trades-report'] = () => frame('Your Google Ads report', big('£655') + sub('spent in the last 30 days')
  + fact(172, 'Conversions', '9, £73 each') + row(222, 'To fix', '19', 'bad', 'tp-s'),
  'Start with', 'Calls from ads', '',
  'Example: a made-up plumber’s Google Ads report: £655 spent in 30 days, 9 conversions at £73 each, 19 things to fix, starting with Calls from ads');

// ── Clinics: Google Ads demos "new" (physio) and "clinic" (dental), Website Check demo "clinic" ──
P['clinics-tracking'] = () => frame('Conversion tracking', big('£382') + sub('spent in 30 days, on 201 clicks')
  + row(172, 'Conversion actions', 'None', 'bad') + row(222, 'Enquiries counted', '0', 'bad'),
  'Clicks linked to enquiries', 'None', 'tp-badt',
  'Example: a made-up physio clinic spent £382 on 201 clicks in 30 days with no conversion actions, so no enquiries were counted');
P['clinics-working'] = () => frame('What’s working', big('28') + sub('checks passed, nothing found to fix')
  + row(172, 'Booking request', 'Recorded', 'ok') + row(222, 'Calls from ads', 'Recorded', 'ok'),
  'Treatment Search ads go to', 'Treatment pages', 'tp-okt',
  'Example: a made-up dental clinic passed 28 checks with nothing to fix; booking requests and calls are recorded, and treatment ads go to treatment pages');
P['clinics-speed'] = () => frame('Speed on a phone', gauge(94), 'Good is', '90 or more', 'tp-okt',
  'Example: Google’s speed test scored a made-up dental practice’s home page 94 out of 100 on a phone');
P['clinics-report'] = () => frame('Your Google Ads report', big('£5,850') + sub('spent in the last 30 days')
  + fact(172, 'Conversions', '157, £37 each') + row(222, 'To fix', 'None', 'ok', 'tp-s'),
  'Against the 60 days before', 'Cost down 8%', 'tp-okt',
  'Example: a made-up dental clinic’s Google Ads report: £5,850 spent in 30 days, 157 conversions at £37 each, nothing to fix, and cost per conversion down 8% against the 60 days before');

// ── Shopify shops: Google Ads demo "shop", Website Check demo "shop" ──
P['shops-double'] = () => { const bx = PAD, bw = RIGHT - PAD, rows = [['Purchase', 'Google Ads tag', 87], ['GA4 purchase', 'Google Analytics 4', 81]];
  const body = big('87 and 81') + sub('recorded in 30 days by two main goals')
    + rows.map(([n, s, v], i) => { const y = 174 + 56 * i; return T(bx, y, 19, 'tp-w', n) + T(bx + wOf(n, 19, 0.6) + 10, y + 2, 16, 'tp-m', s)
      + T(RIGHT, y, 19, 'tp-w', String(v), 'end') + `<rect class="tp-track" x="${bx}" y="${y + 28}" width="${bw}" height="12" rx="6"/>`
      + `<rect class="${i ? 'tp-bar2' : 'tp-bar'}" x="${bx}" y="${y + 28}" width="${Math.round(v / 87 * bw)}" height="12" rx="6"/>`; }).join('');
  return frame('Main goals counting sales', body, 'May count', 'The same sale twice', 'tp-badt',
    'Example: a made-up candle shop’s two main goals, Purchase from the Google Ads tag and GA4 purchase from Google Analytics 4, recorded 87 and 81 in 30 days, so a sale may be counted twice'); };
P['shops-products'] = () => { const X = PAD, W = RIGHT - PAD, y = 184;
  const body = big('£225') + sub('spent on 5 products with no sales')
    + `<rect class="tp-track" x="${X}" y="${y}" width="${W}" height="22" rx="11"/><rect class="tp-barbad" x="${X}" y="${y}" width="${r1(W * 0.18)}" height="22" rx="11"/>`
    + T(X, y + 40, 17, 'tp-badt', '18% of product spend') + T(RIGHT, y + 40, 17, 'tp-m', 'All products', 'end');
  return frame('Spend by product', body, 'Sales from them', 'None in 30 days', 'tp-badt',
    'Example: 5 of a made-up candle shop’s products spent £225 in 30 days with no sales, 18% of its product spend'); };
P['shops-brand'] = () => { const cx = 116, cy = 196, R = 82, w = 24, rm = R - w / 2, a1 = -90 + 360 * 0.22, lx = 236;
  const body = `<circle class="tp-ringtrack" cx="${cx}" cy="${cy}" r="${rm}" stroke-width="${w}" fill="none"/>` + arc(cx, cy, rm, -90, a1, 'tp-good', w)
    + T(cx, cy - 22, 36, 'tp-f', '22%', 'middle') + T(cx, cy + 16, 16, 'tp-m', 'your name', 'middle')
    + `<circle class="tp-dot" cx="${lx + 6}" cy="128" r="7"/>` + T(lx + 22, 118, 16, 'tp-m', 'With your name') + T(lx + 22, 140, 26, 'tp-w', '£200')
    + `<circle class="tp-dot" cx="${lx + 6}" cy="${128 + 76}" r="7" opacity=".35"/>` + T(lx + 22, 194, 16, 'tp-m', 'Other searches') + T(lx + 22, 216, 26, 'tp-w', '78%');
  return frame('Performance Max searches', body, 'Also running', 'Search | Brand', '',
    'Example: £200 of a made-up candle shop’s Performance Max search spend, 22%, went on searches containing its own name, while it also runs a brand Search campaign'); };
P['shops-budget'] = () => { const X = PAD, W = RIGHT - PAD, s = v => r1(X + v / 60 * W), y = 178;
  const body = big('£51 a day') + sub('average spend, last 30 days')
    + `<rect class="tp-track" x="${X}" y="${y}" width="${W}" height="22" rx="11"/><rect class="tp-bar" x="${X}" y="${y}" width="${r1(s(51) - X)}" height="22" rx="11"/>`
    + `<rect class="tp-mark" x="${r1(s(52) - 1.5)}" y="${y - 12}" width="3" height="46" rx="1.5"/>`
    + T(X, y + 42, 17, 'tp-s', 'Spend £51') + T(RIGHT, y + 42, 17, 'tp-a', 'Budget £52', 'end');
  return frame('Daily spend', body, 'Campaign', 'PMax | All products', '',
    'Example: a made-up candle shop’s Performance Max campaign averaged £51 a day against a daily budget of £52'); };
P['shops-speed'] = () => frame('Speed on a phone', gauge(38), 'Real visitors wait', 'About 3.9 seconds', 'tp-badt',
  'Example: Google’s speed test scored a made-up candle shop’s Shopify home page 38 out of 100 on a phone; for real visitors the main content took about 3.9 seconds');
P['shops-report'] = () => frame('Your Google Ads report', big('375%') + sub('return on ad spend, last 30 days')
  + fact(172, 'Spent', '£1,850') + fact(222, 'Conversion value', '£6,940'),
  'To fix', '7 things', 'tp-badt',
  'Example: a made-up candle shop’s Google Ads report: £1,850 spent in 30 days, £6,940 in conversion value, a return of 375%, and 7 things to fix, starting with sales that may be counted twice');

// ── Home improvements: Google Ads demo "national", Website Check demo "relaunch" ──
P['home-silent'] = () => frame('Main goals, last 30 days', big('0') + T(PAD + 48, 82, 19, 'tp-s', 'recorded, while the ads') + T(PAD + 48, 106, 19, 'tp-s', 'had 23,736 clicks')
  + row(172, 'Qualified lead (CRM import)', 'None', 'bad') + row(222, 'Survey booked (CRM import)', 'None', 'bad'),
  'Main goals', '2 of 5 silent', 'tp-badt',
  'Example: a made-up home improvements firm’s two imported goals, Qualified lead (CRM import) and Survey booked (CRM import), recorded nothing in 30 days while the ads had 23,736 clicks');
P['home-brochure'] = () => frame('Main goals', big('1') + T(PAD + 48, 82, 19, 'tp-s', 'low-value action') + T(PAD + 48, 106, 19, 'tp-s', 'counted as a main goal')
  + row(172, 'Brochure download', 'Main goal', 'bad'),
  'Counts in', 'Conversions', 'tp-badt',
  'Example: a made-up home improvements firm counts Brochure download as a main goal, so it counts in the Conversions column alongside real enquiries');
P['home-target'] = () => { const X = PAD, W = RIGHT - PAD, s = v => r1(X + v / 100 * W), rows = [['Competitor', 93], ['Conservatories North', 92], ['Windows Midlands', 59]];
  const body = big('11') + T(PAD + 74, 82, 19, 'tp-s', 'campaigns well over') + T(PAD + 74, 106, 19, 'tp-s', 'the target')
    + rows.map(([n, v], i) => { const y = 160 + 40 * i; return T(X, y, 17, 'tp-w', n) + T(RIGHT, y, 17, 'tp-badt', `£${v}`, 'end')
      + `<rect class="tp-track" x="${X}" y="${y + 24}" width="${W}" height="9" rx="4.5"/><rect class="tp-barbad" x="${X}" y="${y + 24}" width="${r1(s(v) - X)}" height="9" rx="4.5"/>`
      + `<rect class="tp-mark" x="${r1(s(45) - 1.5)}" y="${y + 19}" width="3" height="19" rx="1.5"/>`; }).join('');
  return frame('Cost per conversion', body, 'Target', '£45 a conversion', '',
    'Example: 11 of a made-up home improvements firm’s campaigns missed a £45 target by a wide margin, such as the competitor campaign at £93 a conversion'); };
P['home-negative'] = () => frame('A keyword that can’t show', big('1') + T(PAD + 48, 82, 19, 'tp-s', 'keyword blocked by') + T(PAD + 48, 106, 19, 'tp-s', 'your own negative')
  + row(172, 'windows prices', '−prices', 'bad', 'tp-k', ' text-decoration="line-through"'),
  'Blocked by', 'Phrase negative', 'tp-badt',
  'Example: in one of a made-up home improvements firm’s windows campaigns, the phrase match negative keyword prices stops the keyword windows prices from ever showing');
P['home-google'] = () => { const body = `<rect class="tp-box" x="${PAD}" y="72" width="${RIGHT - PAD}" height="150" rx="16"/>`
    + `<circle class="tp-radio" cx="${PAD + 34}" cy="104" r="16"/>` + T(PAD + 34, 95, 16, 'tp-w', 'D', 'middle')
    + T(PAD + 62, 86, 17, 'tp-w', 'Demo Builders') + T(PAD + 62, 108, 16, 'tp-m', 'builders-demo.example')
    + T(PAD + 18, 140, 19, 'tp-link', 'Demo Builders | Extensions and') + T(PAD + 18, 164, 19, 'tp-link', 'loft conversions in Peterborough')
    + pill(PAD + 280, 238, 'Asks Google not to list it', 'bad');
  return frame('How you look in Google', body, 'Canonical points to', 'The staging site', 'tp-badt',
    'Example: how a made-up builder’s home page would look in Google, flagged because it asks Google not to list it; its canonical tag points to the staging site'); };
P['home-report'] = () => frame('What to fix', big('13') + T(PAD + 74, 82, 19, 'tp-s', 'things to fix,') + T(PAD + 74, 106, 19, 'tp-s', '2 to fix first')
  + row(172, 'Asks Google not to list it', 'Fix first', 'bad') + row(222, 'Canonical on the test site', 'Fix first', 'bad'),
  'Also', 'Two phone numbers', '',
  'Example: a made-up builder’s Website Check after a relaunch: 13 things to fix, the first two a page that asks Google not to list it and a canonical tag on the test site');

// ── The Free checks hub's two tool sections: Google Ads demo "trades" and Website Check demo "trades" (the made-up plumber) ──
P['hub-ads'] = () => frame('What to fix first', big('19') + T(PAD + 74, 82, 19, 'tp-s', 'things to fix,') + T(PAD + 74, 106, 19, 'tp-s', '5 to fix first')
  + row(172, 'No calls recorded', 'Fix first', 'bad') + row(222, 'Broad match, manual bids', 'Fix first', 'bad'),
  'Most money at stake', 'Search Partners', '',
  'Example: a made-up plumber’s Google Ads Check report: 19 things to fix, 5 to fix first, such as no calls recorded from its ads in 30 days and broad match keywords on manual bids; the most money at stake is in Search Partners');
P['hub-web'] = () => frame('How I read your site', T(PAD, 74, 24, 'tp-n', 'A business in Ely,') + T(PAD, 106, 24, 'tp-n', 'reached by phone and email.')
  + fact(172, 'Business', 'Not clear from the page') + fact(222, 'Where', 'Ely'),
  'Things to fix', '30, 4 to fix first', 'tp-badt',
  'Example: how the Website Check reads a made-up Ely plumber’s home page: a business in Ely, reached by phone and email, the kind of business not clear from the page, and 30 things to fix, 4 of them first');

// ── The Google Ads Check page and the Insights page (the guide cards): Google Ads demos "trades" and "national" ──
const step = (y, n, label) => `<circle class="tp-dot" cx="${PAD + 16}" cy="${y + 16}" r="16"/>` + T(PAD + 16, y + 7, 17, 'tp-numt', String(n), 'middle')
  + T(PAD + 46, y + 5, 19, 'tp-w', label);
P['guides-order'] = () => frame('In priority order', step(84, 1, 'No calls from ads recorded') + `<rect class="tp-rule" x="${PAD}" y="130" width="${RIGHT - PAD}" height="1.5"/>`
  + step(146, 2, 'Low Quality Score keywords') + `<rect class="tp-rule" x="${PAD}" y="192" width="${RIGHT - PAD}" height="1.5"/>`
  + step(208, 3, 'Broad match on manual bids'),
  'Then', '16 more to fix', '',
  'Example: a made-up plumber’s Google Ads Check report in priority order: no calls from ads recorded, keywords with a Quality Score of 3 or below, broad match on manual bids, then 16 more');
P['guides-pmax'] = () => frame('PMax asset groups', big('4 of 8') + sub('rated below Good')
  + row(172, 'Doors', 'Below Good', 'bad') + row(222, 'Bi-folds', 'Below Good', 'bad'),
  'Rated Poor', '2 of them', 'tp-badt',
  'Example: 4 of a made-up home improvements firm’s 8 Performance Max asset groups are rated below Good, 2 of them Poor, such as Doors and Bi-folds');
P['guides-qs'] = () => frame('Quality Score', big('4') + T(PAD + 48, 82, 19, 'tp-s', 'keywords scored') + T(PAD + 48, 106, 19, 'tp-s', '3 or lower out of 10')
  + row(172, 'emergency plumber', '3 or lower', 'bad') + row(222, 'leaking tap', '3 or lower', 'bad'),
  'Spent on them', '£124 in 30 days', 'tp-badt',
  'Example: 4 of a made-up plumber’s keywords have a Quality Score of 3 or below out of 10, such as emergency plumber and leaking tap, and spent £124 in 30 days');

// ── The homepage's five service cards (index.html, "From getting found to growing the team"). Lewis, 29 Nov 2026: "these
// images are outdated" (the cards showed old report crops, the old Search Desk site and a stock builder). Get found is the
// Website Check demo "clinic" (Demo Dental); Win customers and Know what works are the Google Ads demo "clinic" (six
// campaigns, £5,850 in 30 days, 157 conversions); Run on systems and Grow the team draw the service itself, with no figures.
// Get found sits in the wide card, so it is drawn whole (meet) on the brand wash rather than cropped. ──
P['homepage-found'] = () => frame('How you look in Google', `<rect class="tp-box" x="${PAD}" y="72" width="${RIGHT - PAD}" height="174" rx="16"/>`
  + `<circle class="tp-radio" cx="${PAD + 34}" cy="104" r="16"/>` + T(PAD + 34, 95, 16, 'tp-w', 'D', 'middle')
  + T(PAD + 62, 86, 17, 'tp-w', 'Demo Dental') + T(PAD + 62, 108, 16, 'tp-m', 'dental-demo.example')
  + T(PAD + 18, 140, 19, 'tp-link', 'Demo Dental | Private dentist in') + T(PAD + 18, 164, 19, 'tp-link', 'Ely, Cambridgeshire')
  + T(PAD + 18, 196, 16, 'tp-s', 'Private dentist in Ely: implants,') + T(PAD + 18, 218, 16, 'tp-s', 'Invisalign, emergency appointments…'),
  'AI assistants', 'Can read the site', 'tp-okt',
  'Example: how a made-up dental practice in Ely appears in Google, with a page title and description of a good length; AI assistants can read the site')
  .replace('xMidYMid slice', 'xMidYMid meet');
P['homepage-win'] = () => frame('What the ads brought in', big('157') + T(PAD + 120, 82, 19, 'tp-s', 'bookings and calls,') + T(PAD + 120, 106, 19, 'tp-s', '£37 each')
  + fact(172, 'Spent', '£5,850') + fact(222, 'Clicks', '3,078'),
  'Cost per booking or call', 'Down 8%', 'tp-okt',
  'Example: a made-up dental clinic’s Google Ads in the last 30 days: £5,850 spent on 3,078 clicks brought 157 booking requests and calls, £37 each, with the cost of each down 8% against the 60 days before');
P['homepage-know'] = () => { const X = PAD, W = RIGHT - PAD, top = 80, s = v => r1(v / top * W), rows = [['Brand', 8], ['Emergency', 25], ['Implants', 79]];
  const body = big('£37') + T(PAD + 120, 82, 19, 'tp-s', 'on average, across') + T(PAD + 120, 106, 19, 'tp-s', '6 campaigns')
    + rows.map(([n, v], i) => { const y = 156 + 46 * i; return T(X, y, 17, 'tp-w', n) + T(RIGHT, y, 17, 'tp-w', `£${v}`, 'end')
      + `<rect class="tp-track" x="${X}" y="${y + 26}" width="${W}" height="9" rx="4.5"/><rect class="tp-bar" x="${X}" y="${y + 26}" width="${s(v)}" height="9" rx="4.5"/>`; }).join('');
  return frame('Cost per booking or call', body, 'Main goals', 'Real enquiries', 'tp-okt',
    'Example: a made-up dental clinic’s cost per booking or call is £37 on average across its 6 campaigns, from £8 on brand searches and £25 on emergency appointments to £79 on implants; its main goals are real enquiries'); };
P['homepage-systems'] = () => { const rows = [['Boiler service', 'Website form', 'Replied', 'ok'], ['Leaking tap', 'Call from an ad', 'Called back', 'ok'], ['New bathroom', 'Google Business Profile', 'Reminder sent', 'info']];
  const body = rows.map(([n, src, p, tone], i) => { const y = 76 + 62 * i;
    return (i ? `<rect class="tp-rule" x="${PAD}" y="${y - 12}" width="${RIGHT - PAD}" height="1.5"/>` : '')
      + T(PAD, y, 19, 'tp-w', n) + T(PAD, y + 26, 16, 'tp-m', src) + pill(RIGHT, y + 6, p, tone); }).join('');
  return frame('New enquiries', body, 'Every enquiry', 'In one place', '',
    'Example: a list of new enquiries for a made-up plumber, each with where it came from: a website form, a call from an ad and Google Business Profile, marked replied, called back and reminder sent'); };
P['homepage-team'] = () => frame('When you hire', step(84, 1, 'Shape the role') + `<rect class="tp-rule" x="${PAD}" y="130" width="${RIGHT - PAD}" height="1.5"/>`
  + step(146, 2, 'Recruit') + `<rect class="tp-rule" x="${PAD}" y="192" width="${RIGHT - PAD}" height="1.5"/>`
  + step(208, 3, 'Set up how the team works'),
  'Then I work', 'With your team', '',
  'Example: hiring in three steps: shape the role, recruit, then set up how the team works, and then I work with your team');

// ── The other pages (home, About, Consultancy, Google Ads, Local SEO, Marketing systems, Web design, the Website Check form):
//    Google Ads demo "national", Website Check demo "trades"; Local SEO reuses homepage-found ──
P['ads-campaigns'] = () => { const X = PAD, W = RIGHT - PAD, y = 178, seg = [[70.3, 'tp-bar'], [16.2, 'tp-bar2']];
  let x = X; const bars = seg.map(([p, c]) => { const w = r1(W * p / 100), s = `<rect class="${c}" x="${r1(x)}" y="${y}" width="${r1(w - 3)}" height="22" rx="6"/>`; x += w; return s; }).join('');
  const leg = (yy, cls, n, v, op = '') => `<circle class="${cls}" cx="${X + 7}" cy="${yy + 11}" r="7"${op}/>` + T(X + 24, yy, 19, 'tp-w', n) + T(RIGHT, yy, 19, 'tp-w', v, 'end');
  const body = big('£45,100') + sub('spent in 30 days across 21 campaigns')
    + `<rect class="tp-track" x="${X}" y="${y}" width="${W}" height="22" rx="6"/>` + bars
    + leg(222, 'tp-dot', 'Search · Non-brand', '70%') + leg(256, 'tp-dot', 'Performance Max', '16%', ' opacity=".35"');
  return frame('Spend by campaign type', body, 'Cost per conversion', '£52, target £45', 'tp-badt',
    'Example: a made-up home improvements firm spent £45,100 in 30 days across 21 campaigns, 70% on non-brand Search and 16% on Performance Max, at £52 a conversion against a £45 target'); };
P['ads-searches'] = () => frame('Off-target searches', big('£114') + T(PAD + 164, 82, 19, 'tp-s', 'on searches that share no') + T(PAD + 164, 106, 19, 'tp-s', 'words with your keywords')
  + row(172, 'window fitter jobs', 'No conversions', 'bad') + row(222, 'diy window repair', 'No conversions', 'bad'),
  'Add them as', 'Negative keywords', '',
  'Example: a made-up home improvements firm spent £114 in 30 days on two searches that share no words with its keywords, window fitter jobs and diy window repair; neither led to a conversion');
P['web-path'] = () => { const stages = [['Found', '1 of 13', 'warn'], ['First look', '2 of 8', 'bad'], ['Trust', '0 of 1', 'warn'], ['Get in touch', '2 of 4', 'warn'], ['Counted', '0 of 1', 'bad']];
  const body = T(PAD, 62, 17, 'tp-m', 'A visitor’s path, checks that pass') + stages.map(([n, v, t], i) => { const y = 92 + 40 * i;
    return (i ? `<rect class="tp-rule" x="${PAD}" y="${y - 6}" width="${RIGHT - PAD}" height="1.5"/>` : '')
      + `<circle class="tp-dot" cx="${PAD + 14}" cy="${y + 15}" r="14"/>` + T(PAD + 14, y + 7, 16, 'tp-numt', String(i + 1), 'middle')
      + T(PAD + 42, y + 5, 19, 'tp-w', n) + T(RIGHT, y + 5, 19, t === 'bad' ? 'tp-badt' : 'tp-a', v, 'end'); }).join('');
  return frame('From visit to enquiry', body, 'Enquiry tracking', 'No analytics found', 'tp-badt',
    'Example: a made-up Ely plumber’s Website Check along a visitor’s path: found 1 of 13 checks passing, first look 2 of 8, trust 0 of 1, get in touch 2 of 4, counted 0 of 1, with no Google Analytics or Tag Manager found'); };

module.exports = { P };
if (require.main !== module) return;

// ── write them into the pages ──
const PAGES = ['index.html', 'cloudflare/private/google-ads-check.html', 'guides/index.html', 'free-checks/index.html', 'free-checks/trades/index.html', 'free-checks/clinics/index.html', 'free-checks/shopify/index.html', 'free-checks/home-improvements/index.html',
  'about/index.html', 'consultancy/index.html', 'google-ads/index.html', 'local-seo/index.html', 'marketing-systems/index.html', 'web-design/index.html', 'cloudflare/private/website-check.html',
  'guides/google-shopping-feed/index.html'];
const check = process.argv.includes('--check');
let stale = 0; const used = new Set();
for (const rel of PAGES) {
  const file = path.join(ROOT, rel), src = fs.readFileSync(file, 'utf8');
  const out = src.replace(/<!-- tp:([a-z0-9-]+) -->[\s\S]*?<!-- \/tp:\1 -->/g, (m, id) => {
    if (!P[id]) { console.error(`${rel}: no picture called ${id}`); stale++; return m; }
    used.add(id); return `<!-- tp:${id} -->${P[id]()}<!-- /tp:${id} -->`; });
  if (out !== src) { if (check) { console.error(`${rel}: pictures out of date (run node scripts/tool-pictures.cjs)`); stale++; } else { fs.writeFileSync(file, out); console.log(`${rel}: pictures written`); } }
}
for (const id of Object.keys(P)) if (!used.has(id)) { console.error(`picture ${id} has no <!-- tp:${id} --> marker in a page`); stale++; }
if (stale) process.exit(1);
if (check) console.log('tool pictures: pages up to date');

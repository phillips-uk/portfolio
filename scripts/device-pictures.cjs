#!/usr/bin/env node
'use strict';
// device-pictures.cjs: the Device showcase on phillips-uk.com (group Figma file 7YVrt8qdoW6C1K0arY6aXI, page "24 Device
// showcase", section "Phillips. pictures"; Lewis, 1 Dec 2026: "Yes, build it"). Every remaining screenshot on the site sits
// in a drawn device, straight on its section's own background (2 Dec 2026: no wash behind the device):
//   - a real client site keeps its real screenshot, as an image inside a Silver laptop (a Space black phone for an app);
//     drawing a client's site would misrepresent the work. The device floats; the screenshot itself never moves.
//   - our own reports and tools are drawn screens (Sketch parts), with the group's motion: pieces rise in, the device floats.
// The devices and Sketch parts are Phillips Group's (phillips-group 29f6ace, scripts/v5-device.cjs), with the same class
// names, so the part can move into the shared v5 core. Styles: devices.css. Motion: v5-device.js.
//
// Each picture is a <figure class="... vdev-pic" data-device> with its subject between markers:
//   <!-- dp:lee-renee --> ... <!-- /dp:lee-renee -->
// The figure's own classes say its size: "tall" for Figma's 520 x 420 pictures (panels, the two-by-two cards), "tall-desk"
// for a picture that is tall only from 961 up, otherwise short (386 x 240).
//
//   node scripts/device-pictures.cjs           write every picture between its markers
//   node scripts/device-pictures.cjs --check   fail if a page is out of date or a subject is unknown
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const PAGES = ['index.html', 'about/index.html', 'consultancy/index.html', 'free-checks/index.html', 'google-ads/index.html',
  'local-seo/index.html', 'marketing-systems/index.html', 'web-design/index.html', 'work/index.html',
  'guides/google-ads-landing-pages/index.html', 'guides/index.html', 'guides/google-ads-ad-assets/index.html',
  'guides/google-ads-audiences/index.html'];

// ── Sketch parts (Figma "Sketch · ..." on page 24), in half the Screen component's pixels, as Phillips Group's ──
const L = (w, h) => `<i class="vsk-l" style="--w:${w}${h ? `;--h:${h}` : ''}"></i>`;
const LF = h => `<i class="vsk-l f"${h ? ` style="--h:${h}"` : ''}></i>`;   // a line that takes the rest of its row
const H = t => `<b class="vsk-h">${t}</b>`;
const PILL = (t, tone) => `<b class="vsk-pill ${tone}">${t}</b>`;
const GAP = '<i class="vsk-gap"></i>';
const BTN = (t, tap = ' lv-tap') => `<b class="vsk-btn${tap}">${t}</b>`;   // Phillips Group's; .lv-tap is tapped in the loop
const PHOTO = h => `<i class="vsk-photo" style="--h:${h}"></i>`;
// The two-card laptop screen (Figma "Screen · Phillips. · Landing page check" and the guide cards cloned from it): a heading
// (no tag since 2 Dec 2026), then a page on the left (its picture, two lines, its button) and a list on the right (a heading and rows).
const TOP = (title, tag) => `<span class="vsk-r lv-rise">${H(title)}${tag ? `${GAP}${PILL(tag, 'ne')}` : ''}</span>`;   // no "Example" tag (Lewis, 2 Dec 2026)
const RLIST = rows => rows.map(([t, tone]) => ROW(LF(), PILL(t, tone))).join('');
const TWO = (title, btn, sub, rows) => `${TOP(title)}
        <span class="vsk-r vsk-f vsk-st">
          <span class="vsk-card vsk-f lv-rise">${PHOTO(45)}${L(75)}${L(60)}<span class="vsk-r">${BTN(btn, '')}</span></span>
          <span class="vsk-card vsk-f lv-rise" style="--g:1">${H(sub)}${RLIST(rows)}</span>
        </span>`;
// A phone's title: the brand edge and a heading (Figma "Screen · Phillips. · AI answer")
const PTITLE = t => `<span class="vsk-r lv-rise" style="--g:4"><i class="vsk-edge" style="--h:9"></i>${H(t)}</span>`;
const ROW = (line, pill, rise = ' lv-rise') => `<span class="vsk-row${rise}">${line}${pill}</span>`;
const TREND = '<svg class="vsk-trend" viewBox="0 0 60 10"><polyline points="0,10 10,8 20,9 30,5 40,6 50,2 60,0"/></svg>';
const STAT = (fig, rise = ' lv-rise') => `<span class="vsk-card vsk-stat${rise}">${L(32, 3)}<b class="vsk-fig">${fig}</b>${TREND}</span>`;
const BARS = `<span class="vsk-bars">${[13, 20, 16, 25, 22, 33].map((b, i) => `<i${i === 5 ? ' class="on"' : ''} style="--b:${b}"></i>`).join('')}</span>`;
const CHART = (w, line) => `<span class="vsk-card vsk-chart vsk-w lv-rise" style="--w:${w}">${L(line, 3)}${BARS}</span>`;

// Key visuals (Figma "Sketch · Scene", node 1319:6774; 2 Dec 2026, Lewis: a visual on the screens that were only shapes).
// Each is 176 x 96 Figma pixels, drawn as inline SVG; every colour is a class on the site's tokens (devices.css, .vsc-*),
// the brand as the screen's own --co, so a screen in Search Desk's ink would follow.
const SC = body => `<svg class="vsk-scene" viewBox="0 0 176 96">${body}</svg>`;
const BAR = (x, y, w, c, h = 6) => `<rect class="${c}" x="${x}" y="${y}" width="${w}" height="${h}" rx="${h / 2}"/>`;
const SCENE = {
  'AI answer': SC('<rect class="vsc-card" x=".5" y=".5" width="175" height="95" rx="10"/>'
    + '<rect class="vsc-wash" x="14" y="10" width="118" height="42" rx="12"/><path class="vsc-wash" d="M30 52v10l12-10z"/>'
    + BAR(26, 19, 90, 'vsc-ink') + BAR(26, 30, 76, 'vsc-line') + BAR(26, 40, 58, 'vsc-line')
    + '<rect class="vsc-cite" x="56" y="60" width="106" height="26" rx="8"/><circle class="vsc-co" cx="70" cy="73" r="6"/>' + BAR(82, 70, 64, 'vsc-co')
    + '<path class="vsc-co" d="M152 12c1 6 3 8 9 9-6 1-8 3-9 9-1-6-3-8-9-9 6-1 8-3 9-9z"/>'),
  Audit: SC('<rect class="vsc-card" x=".5" y=".5" width="175" height="95" rx="10"/>'
    + [[13, 'attn', '<path class="vsc-mk attn" d="M141.5 16.5l7 7m0-7l-7 7"/>'],
      [39, 'attn', '<path class="vsc-mk attn" d="M145 42v5"/><circle class="vsc-attn" cx="145" cy="50" r="1.2"/>'],
      [65, 'ok', '<path class="vsc-mk ok" d="M141.8 72l2.4 2.4 4-4.8"/>']].map(([y, tone, mark]) =>
      `<circle class="vsc-ring" cx="24" cy="${y + 7}" r="7"/><circle class="vsc-co" cx="24" cy="${y + 7}" r="2.5"/>`
      + BAR(38, y + 4, 74, 'vsc-line') + `<rect class="vsc-${tone}-wash" x="130" y="${y}" width="30" height="14" rx="7"/>${mark}`).join('')),
};

// The drawn screens (Figma section "Screens · Phillips."). One line of real words each; the figures are made up and round.
const SCREENS = {
  // Search Desk · Things worth a look (Desktop), in Search Desk's own colours: the ranked list of what needs a look this week
  'search-desk': { kind: 'desktop', screen: `<span class="vsk-side"><i class="vsk-mark"></i>${[45, 35, 48, 32, 40].map((w, i) => `<span class="vsk-place${i ? '' : ' on'}">${L(w, 3)}</span>`).join('')}</span>
        <span class="vsk-main">
          <span class="vsk-r lv-rise">${H('Things worth a look')}${GAP}${PILL('This week', 'ne')}</span>
          <span class="vsk-r vsk-f vsk-st" style="--g:7">
            <span class="vsk-card vsk-f" style="--g:1">${[['£620', 'at'], ['£410', 'at'], ['£260', 'at'], ['£90', 'in'], ['Fine', 'ok']].map(([t, tone]) => ROW(LF(), PILL(t, tone))).join('')}</span>
            <span class="vsk-c vsk-w" style="--g:7;--w:95">${STAT('£1,380')}<span class="vsk-card vsk-chart vsk-f lv-rise">${L(40, 3)}${BARS}</span></span>
          </span>
        </span>` },
  // Phillips. · Monthly report (Laptop): the month's figures, the trend and what changed
  'monthly-report': { kind: 'laptop', screen: `<span class="vsk-r lv-rise">${H('Your monthly report')}${GAP}${PILL('November', 'ne')}</span>
        <span class="vsk-r" style="--g:6">${STAT('42')}${STAT('£31')}${STAT('£1,300')}</span>
        <span class="vsk-r vsk-f vsk-st" style="--g:6">${CHART(83, 45)}
          <span class="vsk-card vsk-f lv-rise">${H('What changed')}${L(150)}${L(130)}${L(140)}${L(90)}</span>
        </span>` },
  // Phillips. · AI answer (Phone): a question, the answer that cites your site (2 Dec 2026: the AI answer scene in place of
  // the answer's grey lines)
  geo: { kind: 'phone', screen: `<span class="vsk-r lv-rise" style="--g:4"><i class="vsk-edge" style="--h:9"></i>${H('AI answer')}</span>
        <span class="vsk-ask lv-rise">${L(65)}</span>
        ${SCENE['AI answer']}
        ${ROW(LF(), PILL('Cited', 'ok'))}` },
  // Phillips. · Demo Dental site (Phone): a made-up practice's landing page, its main action within reach of a thumb
  'demo-dental': { kind: 'phone', screen: `<span class="vsk-r lv-rise" style="--g:4"><i class="vsk-dot"></i>${H('Demo Dental')}</span>
        <span class="vsk-c lv-rise" style="--g:5">${PHOTO(60)}${L(75, 4)}${L(60)}${L(50)}</span>
        ${GAP}${BTN('Book a visit')}` },
  // Phillips. · Landing page check (Laptop): the page on the left, what the check found on the right
  'landing-check': { kind: 'laptop', screen: TWO('Landing page check', 'Call now', 'What we found', [['Fast', 'ok'], ['Fix', 'at'], ['Clear', 'ok'], ['Fix', 'at']]) },
  // The Insights guide cards (2 Dec 2026, Lewis: "these guide icons should use our new illustration designs, adding movement
  // too", then "these should all be different really, even if the device is different"): one drawn screen, and one
  // layout, for each guide, Figma section "Screens · Phillips." (Guide · ...). Words short, figures made up.
  // a grid of products, each with its feed issue (Figma "Screen · Phillips. · Shopping", reworded)
  'feed-check': { kind: 'laptop', screen: `${TOP('Product feed')}
        <span class="vsk-r vsk-f vsk-st" style="--g:6">${[['Short title', 'at'], ['No type', 'at'], ['Labelled', 'ok'], ['Selling', 'ok']].map(([t, tone]) => `<span class="vsk-card vsk-f lv-rise">${PHOTO(40)}${L(45)}${L(30, 3)}<span class="vsk-r">${PILL(t, tone)}</span></span>`).join('')}</span>
        ${ROW(LF(), PILL('2 to fix', 'at'))}` },
  // one asset group: image tiles, headlines and a missing video, then its ad strength
  'pmax-assets': { kind: 'laptop', screen: `${TOP('Asset group')}
        <span class="vsk-r vsk-f vsk-st" style="--g:6">
          <span class="vsk-card vsk-f lv-rise">${H('Images')}<span class="vsk-r" style="--g:4">${PHOTO(30)}${PHOTO(30)}</span><span class="vsk-r" style="--g:4">${PHOTO(30)}${PHOTO(30)}</span></span>
          <span class="vsk-card vsk-f lv-rise">${H('Headlines')}${L(70)}${L(60)}${L(65)}${L(45)}</span>
          <span class="vsk-card vsk-f lv-rise">${H('Videos')}${PHOTO(30)}<span class="vsk-r">${PILL('Missing', 'at')}</span></span>
        </span>
        ${ROW(LF(), PILL('Poor', 'at'))}` },
  // the path an enquiry takes: the form, the tag, Google Ads, then the conversions over time
  'tracking': { kind: 'laptop', screen: `${TOP('Conversion tracking', 'Last 30 days')}
        <span class="vsk-r vsk-st" style="--g:6">${[['Form', 'Sent', 'ok'], ['Tag', 'Not firing', 'at'], ['Google Ads', 'Nothing', 'at']].map(([h, t, tone]) => `<span class="vsk-card vsk-f lv-rise">${H(h)}<span class="vsk-r">${PILL(t, tone)}</span></span>`).join('')}</span>
        <span class="vsk-card vsk-chart vsk-f lv-rise">${L(45, 3)}${BARS}</span>` },
  'quality-score': { kind: 'laptop', screen: `${TOP('Quality Score')}
        <span class="vsk-card vsk-f lv-rise" style="--g:1">${H('Keywords')}${RLIST([['3/10', 'at'], ['5/10', 'in'], ['7/10', 'ok'], ['8/10', 'ok'], ['8/10', 'ok']])}</span>` },
  'ga4-imports': { kind: 'laptop', screen: `${TOP('Purchase goals')}
        <span class="vsk-r" style="--g:6">${STAT('87')}${STAT('81')}</span>
        <span class="vsk-card vsk-f lv-rise" style="--g:1">${H('Primary goals')}${RLIST([['Primary', 'in'], ['Counted twice', 'at']])}</span>` },
  'bid-strategy': { kind: 'laptop', screen: `<span class="vsk-r lv-rise">${H('Bid strategy')}${GAP}${PILL('Target CPA', 'ne')}</span>
        <span class="vsk-r" style="--g:6">${STAT('£24')}${STAT('38')}${STAT('£910')}</span>
        <span class="vsk-r vsk-f vsk-st" style="--g:6">${CHART(83, 45)}
          <span class="vsk-card vsk-f lv-rise">${H('Why this one')}${L(150)}${L(130)}${L(140)}${L(90)}</span>
        </span>` },
  // a search on a phone and the ad it shows: the ad's lines, four sitelinks under it, then the first plain result
  // three audiences side by side, each with its size and whether it can be used, then the campaign's locations
  audiences: { kind: 'laptop', screen: `${TOP('Audiences', 'Example')}
        <span class="vsk-r" style="--g:6">${[['Visitors', '2,400', 'Observing', 'ok'], ['Customers', '84', 'Too small', 'at'], ['In market', '18k', 'Observing', 'ok']].map(([h, f, t, tone]) => `<span class="vsk-card vsk-f lv-rise">${H(h)}<b class="vsk-fig">${f}</b><span class="vsk-r">${PILL(t, tone)}</span></span>`).join('')}</span>
        <span class="vsk-card vsk-f lv-rise"><span class="vsk-r">${H('Locations')}${GAP}${PILL('Presence', 'ok')}</span>${PHOTO(34)}</span>` },
  'ad-preview': { kind: 'phone', screen: `<span class="vsk-ask lv-rise">${L(65)}</span>
        <span class="vsk-card lv-rise"><span class="vsk-r">${PILL('Sponsored', 'ne')}</span>${H('Boiler repair')}${L(75)}${L(60)}
          <span class="vsk-r" style="--g:3">${PILL('Prices', 'in')}${PILL('Reviews', 'in')}</span>
          <span class="vsk-r" style="--g:3">${PILL('Book', 'in')}${PILL('Areas', 'in')}</span></span>
        ${ROW(LF(), PILL('4 sitelinks', 'ok'))}
        <span class="vsk-card lv-rise">${L(55, 4)}${L(75)}${L(65)}</span>` },
  // the Audit scene under the title, then three rows (2 Dec 2026: the fourth row is gone)
  'audit-order': { kind: 'phone', screen: `${PTITLE('Audit order')}
        ${SCENE.Audit}
        ${ROW(LF(), PILL('Fix first', 'at'))}${ROW(LF(), PILL('Next', 'in'))}${ROW(LF(), PILL('Next', 'in'))}` },
  'tcpa-few': { kind: 'phone', screen: `${PTITLE('Conversions')}
        <span class="vsk-c">${STAT('12')}</span>
        <span class="vsk-card vsk-chart lv-rise">${L(40, 3)}${BARS}</span>
        ${ROW(LF(), PILL('Too few', 'at'))}` },
};

// The real screenshots (Figma "Screen · Phillips. work · ... (real screenshot)": this site's own images, cropped from the top)
const IMG = (src, w, h, alt) => `<img src="${src}" width="${w}" height="${h}" alt="${alt}" loading="lazy">`;
const REAL = {
  'lee-renee': { kind: 'laptop', img: IMG('/images/work/leerenee-home-desk.jpg', 900, 2687, 'The Lee Renée Jewellery home page on a laptop') },
  'lee-renee-panel': { kind: 'laptop', img: IMG('/images/work/leerenee-rings-desk.jpg', 900, 2000, 'The Lee Renée Jewellery rings collection on a laptop') },
  myia: { kind: 'laptop', img: IMG('/images/work/myia-rings-desk.jpg', 900, 2250, 'The Myia Bonner Jewellery rings collection page in a desktop browser') },
  pommier: { kind: 'laptop', img: IMG('/images/work/pommier-home-2019.jpg', 900, 535, 'The Pommier home page in 2019') },
  scotfuel: { kind: 'laptop', img: IMG('/images/work/wip-scotfuel.jpg', 1000, 625, 'A ScotFuel town page: heating oil in Pitlochry, with local oil heating figures') },
  monument: { kind: 'laptop', img: IMG('/images/work/wip-monument.jpg', 1000, 625, 'The Monument Corporate Finance homepage in development, with the enquiry form at the top') },
  barber: { kind: 'phone', img: IMG('/images/work/wip-barber.jpg', 360, 779, 'The booking app prototype: choosing which barber to book') },
  // In-house roles on Work (Lewis, 2 Dec 2026: "Laptops for both"): each employer's public homepage, captured 2 Dec 2026
  // with the cookie banner hidden. Public pages only: never account data, figures or campaign screenshots.
  'go-city': { kind: 'laptop', img: IMG('/images/co/gocity-1200.jpg?v=1', 1200, 800, 'The Go City website') },
  mybuilder: { kind: 'laptop', img: IMG('/images/co/mybuilder-1200.jpg?v=1', 1200, 800, 'The MyBuilder website') },
  // Figma "Phillips Group websites" is Index Point's screenshot, "(2)" Before You Pay's
  'index-point': { kind: 'laptop', img: IMG('/images/co/ip-1200.jpg?v=3', 1200, 800, 'The Index Point website') },
  'before-you-pay': { kind: 'laptop', img: IMG('/images/co/byp-1200.jpg?v=2', 1200, 800, 'The Before You Pay website') },
  // The Director's Office: the near-square capture on the wide card from 961 up (Figma "(tall)"), the 3:2 one below ("(2)")
  tdo: { kind: 'laptop', img: `<picture><source media="(min-width:961px)" srcset="/images/co/tdo-card.jpg?v=1" width="1000" height="960">${IMG('/images/co/tdo-1200.jpg?v=2', 1200, 800, 'The Director’s Office website')}</picture>` },
};

// The device round a screen. Each part is a plain span; devices.css draws the finish, light and shadow.
const PARTS = {
  phone: scr => `<span class="vdev-case"><span class="vdev-scr">${scr}<i class="vdev-notch"></i><i class="vdev-home"></i></span><i class="vdev-key l"></i><i class="vdev-key r"></i></span>`,
  laptop: scr => `<span class="vdev-case"><span class="vdev-scr">${scr}</span><i class="vdev-cam"></i></span><span class="vdev-deck"><i></i></span>`,
  desktop: scr => `<span class="vdev-case"><span class="vdev-scr">${scr}</span><i class="vdev-chin"></i></span><i class="vdev-neck"></i><i class="vdev-foot"></i>`,
};
// A drawn screen is a picture of a screen, so it is hidden from screen readers; a real screenshot keeps its image and alt text.
const device = (kind, screen, drawn) => `<span class="vdev-stage k-${kind}"${drawn ? ' aria-hidden="true"' : ''}>`
  + (kind === 'laptop' || kind === 'desktop' ? `<i class="vdev-ground g-${kind}"></i>` : '')
  + `<span class="vdev vdev-${kind}">${PARTS[kind](screen)}</span></span>`;

function picture(id) {
  if (SCREENS[id]) { const s = SCREENS[id]; return device(s.kind, `<span class="vsk vsk-${s.kind}">${s.screen.replace(/\n\s*/g, '')}</span>`, true); }
  if (REAL[id]) return device(REAL[id].kind, REAL[id].img, false);
  throw new Error(`unknown device picture "${id}"`);
}

module.exports = { picture, SCREENS, REAL, PAGES };

if (require.main === module) {
  const check = process.argv.includes('--check');
  let stale = 0, count = 0;
  for (const f of PAGES) {
    const file = path.join(ROOT, f), src = fs.readFileSync(file, 'utf8');
    const out = src.replace(/<!-- dp:([\w-]+) -->[\s\S]*?<!-- \/dp:\1 -->/g, (m, id) => { count++; return `<!-- dp:${id} -->${picture(id)}<!-- /dp:${id} -->`; });
    for (const m of out.matchAll(/<figure[^>]*\bvdev-pic\b[^>]*>(?!<!-- dp:)/g)) throw new Error(`${f}: a vdev-pic figure without a dp marker`);
    if (out === src) continue;
    if (check) { console.log(`${f}: OUT OF DATE, run node scripts/device-pictures.cjs`); stale++; continue; }
    fs.writeFileSync(file, out); console.log(`${f}: device pictures written`);
  }
  if (stale) process.exit(1);
  console.log(`device pictures: ${count} in ${PAGES.length} pages${check ? ', all up to date' : ''}`);
}

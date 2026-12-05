// enquiry-email.js: the branded layout for every email phillips-uk.com sends (16 Nov 2026; rebuilt 5 Dec 2026 to match
// the V5 email frames in Figma, page "07 Emails", "PX Email · …" at 600 and 375). A white card on paper: the logo, a
// label and title, rows, a message box, the button and a note, then the footer under the card. Inline styles and
// tables, because Gmail ignores most CSS and never loads SVG or web fonts. One <style> block only stacks the rows and
// narrows the padding on a phone; a client that drops it shows the 600 layout. The logo tile is
// /email/phillips-tile.png on this site.
//
//   renderEnquiryEmail(BRANDS.phillips, {
//     kind:      label over the title, e.g. 'Contact form'
//     title:     e.g. 'New question from Joe Bloggs'
//     preheader: inbox preview line (defaults to the first 110 characters of the message)
//     fields:    [[label, value, href?, quiet?], ...]  values are escaped here; href makes the value a link; quiet marks
//                a value the site writes itself (see quietLinks), otherwise a value is the visitor's (see visitorLinks)
//     messageLabel, message   (message null: no message box; messageLabel null: a box with no label)
//     messageQuiet: true when the site wrote the message (quietLinks instead of visitorLinks)
//     primary:   { label, href }   the main button
//     secondary: { label, href }   optional text link beside it
//     note:      one line under the button
//     footer:    where and when it was sent, and what is kept (under the card)
//   }) -> { html, text }
//
//   renderEmailShell(b, { title, preheader, blocks, footerHtml }) -> html: the same card and footer around other
//   content (The Monday Brief's issue email, brief.js), with emailStyles(b) for its type.

export const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const FONT = "Manrope,-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";

export const BRANDS = {
  phillips: {
    // V5 (Figma 07 Emails): paper page, white card, ink text, amber accent
    name: 'Phillips.', site: 'phillips-uk.com', www: true, tile: 'https://www.phillips-uk.com/email/phillips-tile.png',
    page: '#F6F4EE', header: '#FFFFFF', headerText: '#14191F', headerMuted: '#985830', headerRule: true,
    accent: '#985830', button: '#985830', buttonText: '#FFFFFF', tint: '#F6F4EE', line: '#E2DFD5', text: '#14191F', muted: '#6E746C',
    legal: 'Phillips. is a trading name of PHILLIPSGROUPUK LIMITED, a company registered in England and Wales (company number 17567515). Registered office: 124-128 City Road, London, EC1V 2NX.',
  },
};

// A mailto: address with anything that would start a query (?, &, #, %) encoded, so a typed address can never add its
// own cc, bcc or body.
export const mailtoAddress = a => encodeURIComponent(a).replace(/%40/g, '@');

// Gmail turns any text that looks like an email address or a domain into a link of its own, in Gmail blue (checked
// 16 Nov 2026). So the email writes those links itself, in two kinds (the same rule on all five sites, Lewis 16 Nov:
// "Yes, match them"). Every piece is escaped either way, and an href is only ever built from a matched address
// (mailto:) or domain (https:).
//
// quietLinks: text the site writes (Sent from, the note, the footer, the brand line). Links in the colour of the text
// around them, no underline. An address becomes a mailto: link; a domain only when it is the site's own.
const QUIET = /([A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,})|((?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,}(?:\/[^\s]*[^\s.,;:!?)])?)/g;
function quietLinks(s, color, b) {
  const str = String(s == null ? '' : s);
  let out = '', last = 0;
  for (const m of str.matchAll(QUIET)) {
    let href;
    if (m[1]) href = 'mailto:' + mailtoAddress(m[1]);
    else {
      const host = m[2].split('/')[0].toLowerCase();
      if (host !== b.site && host !== 'www.' + b.site) continue;
      href = 'https://' + (b.www && host === b.site ? 'www.' : '') + m[2];
    }
    out += esc(str.slice(last, m.index)) + `<a href="${esc(href)}" style="color:${color};text-decoration:none">${esc(m[0])}</a>`;
    last = m.index + m[0].length;
  }
  return out + esc(str.slice(last));
}

// visitorLinks: what the visitor typed (the message, and any address or web address inside a field). Links in the
// brand accent, underlined, like the Email row. A domain is linked when it has http(s)://, starts with www., or ends in
// a common top-level domain, so "e.g." or "end.Next" stay text. Line breaks become <br>.
const VISITOR = /([A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,})|((?:https?:\/\/)?(?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,24}(?:[/?#](?:[^\s<>"']*[^\s<>"'.,;:!?)\]])?)?)/gi;
const TLDS = new Set(('com uk org net io ai app dev co info biz me eu ie us ca au nz de fr es it nl be ch se no dk fi pl pt at ' +
  'shop store online site website xyz tech agency studio design digital london scot wales cymru blog news media tv club cloud email live').split(' '));
const plain = s => esc(s).replace(/\n/g, '<br>');
function visitorLinks(s, color) {
  const str = String(s == null ? '' : s);
  let out = '', last = 0;
  for (const m of str.matchAll(VISITOR)) {
    let href;
    if (m[1]) href = 'mailto:' + mailtoAddress(m[1]);
    else {
      const scheme = /^https?:\/\//i.test(m[2]);
      const host = m[2].replace(/^https?:\/\//i, '').split(/[/?#]/)[0].toLowerCase();
      if (!scheme && !host.startsWith('www.') && !TLDS.has(host.split('.').pop())) continue;
      href = (scheme ? '' : 'https://') + m[2];
    }
    out += plain(str.slice(last, m.index)) + `<a href="${esc(href)}" style="color:${color};text-decoration:underline">${esc(m[0])}</a>`;
    last = m.index + m[0].length;
  }
  return out + plain(str.slice(last));
}

function brandBlock(b) {
  const name = b.name.endsWith('.') ? esc(b.name.slice(0, -1)) + `<span style="color:${b.accent}">.</span>` : esc(b.name);
  const label = b.label === null ? '' : `<p style="margin:2px 0 0;font-size:11px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:${b.headerMuted}">${esc(b.label || 'Website contact form')}</p>`;
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>` +
    `<td style="vertical-align:middle"><img src="${esc(b.tile)}" width="32" height="32" alt="" style="display:block;border:0;outline:none;border-radius:8px"></td>` +
    `<td style="vertical-align:middle;padding-left:10px;font-family:${FONT}">` +
    `<p style="margin:0;font-size:18px;line-height:1.2;font-weight:700;letter-spacing:-.035em;color:${b.headerText}">${name}</p>${label}</td></tr></table>`;
}

// The V5 email type (Figma 07 Emails). Classes are for the phone rules in MOBILE.
export function emailStyles(b) {
  return {
    font: FONT,
    kind: `margin:0 0 8px;font-family:${FONT};font-size:12px;line-height:1.35;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:${b.accent}`,
    h1: `margin:0;font-family:${FONT};font-size:28px;line-height:1.2;font-weight:800;color:${b.text}`,
    h2: `margin:0;font-family:${FONT};font-size:24px;line-height:1.2;font-weight:800;color:${b.text}`,
    p: `margin:0;font-family:${FONT};font-size:16px;line-height:1.5;color:${b.text}`,
    label: `margin:0 0 4px;font-family:${FONT};font-size:14px;line-height:1.5;color:${b.muted}`,
    small: `margin:0;font-family:${FONT};font-size:14px;line-height:1.5;color:${b.muted}`,
    box: `background:${b.tint};border-radius:20px;border-collapse:separate`,
    link: `color:${b.accent};text-decoration:underline`,
    rule: `border-top:1px solid ${b.line}`,
  };
}

const MOBILE = '<style>@media only screen and (max-width:480px){' +
  '.px-wrap{padding:16px 16px 0!important}.px-hd{padding:24px 24px 20px!important}.px-bd{padding:24px 24px 28px!important}' +
  '.px-ft{padding:24px 24px 32px!important}.px-gap{padding-top:16px!important}.px-h1{font-size:24px!important}' +
  '.px-h2{font-size:20px!important}.px-p{font-size:15px!important}.px-msg{padding:20px!important}.px-mt{font-size:16px!important}' +
  '.px-l{display:block!important;width:auto!important;padding:12px 0 0!important;border-bottom:0!important}' +
  '.px-v{display:block!important;padding:4px 0 12px!important;font-size:16px!important}' +
  '.px-btn{display:inline-block!important}.px-sec{display:block!important;padding:14px 0 0!important}}</style>';

// The card and footer around any list of blocks (each an HTML string; null ones are skipped), 20px apart (16 on a phone).
export function renderEmailShell(b, { title, preheader, blocks, footerHtml }) {
  const rows = blocks.filter(Boolean).map((h, i) => `<tr><td${i ? ' class="px-gap" style="padding-top:20px"' : ''}>${h}</td></tr>`).join('');
  return `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${esc(title)}</title>${MOBILE}</head>` +
    `<body style="margin:0;padding:0;background:${b.page}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all">${esc(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${b.page}"><tr><td align="center" class="px-wrap" style="padding:40px 12px 0">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background:#FFFFFF;border:1px solid ${b.line};border-radius:20px;border-collapse:separate">
<tr><td class="px-hd" style="background:${b.header};border-radius:20px 20px 0 0;padding:32px 40px 24px;${b.headerRule ? `border-bottom:1px solid ${b.line};` : ''}">${brandBlock(b)}</td></tr>
<tr><td class="px-bd" style="padding:32px 40px 40px;font-family:${FONT}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${rows}</table></td></tr>
</table>
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px"><tr><td class="px-ft" style="padding:24px 40px 32px;font-family:${FONT};font-size:13px;line-height:1.5;color:${b.muted}">
<p style="margin:0">${footerHtml}</p>
<p style="margin:12px 0 0">${esc(b.name)} &middot; ${quietLinks(b.site, b.muted, b)}</p>
</td></tr></table>
</td></tr></table>
</body></html>`;
}

export function renderEnquiryEmail(b, e) {
  const S = emailStyles(b);
  const cell = 'vertical-align:top;border-bottom:1px solid ' + b.line;
  const rows = e.fields.map(([label, value, href, quiet]) => {
    const val = href ? `<a href="${esc(href)}" style="${S.link}">${esc(value)}</a>`
      : quiet ? quietLinks(value, b.text, b) : visitorLinks(value, b.accent);
    return `<tr><td class="px-l" width="140" style="${cell};width:140px;padding:12px 16px 12px 0;font-family:${FONT};font-size:14px;line-height:1.5;color:${b.muted}">${esc(label)}</td>` +
      `<td class="px-v" style="${cell};padding:12px 0;font-family:${FONT};font-size:17px;line-height:1.5;font-weight:500;color:${b.text}">${val}</td></tr>`;
  }).join('');
  const secondary = e.secondary
    ? `<td class="px-sec" style="padding-left:18px;vertical-align:middle;font-family:${FONT};font-size:14px;line-height:1.5"><a href="${esc(e.secondary.href)}" style="${S.link}">${esc(e.secondary.label)}</a></td>`
    : '';
  const pre = e.preheader || String(e.message == null ? e.title : e.message).replace(/\s+/g, ' ').slice(0, 110);
  const html = renderEmailShell(b, {
    title: e.title,
    preheader: pre,
    blocks: [
      `<p style="${S.kind}">${esc(e.kind)}</p><h1 class="px-h1" style="${S.h1}">${esc(e.title)}</h1>`,
      rows ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="${S.rule}">${rows}</table>` : null,
      e.message == null ? null : `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="${S.box}"><tr><td class="px-msg" style="padding:20px 24px;font-family:${FONT}">` +
        (e.messageLabel === null ? '' : `<p style="${S.label};margin-bottom:8px">${esc(e.messageLabel || 'Message')}</p>`) +
        `<p class="px-mt" style="margin:0;font-size:17px;line-height:1.5;color:${b.text}">${e.messageQuiet ? quietLinks(e.message, b.text, b) : visitorLinks(e.message, b.accent)}</p></td></tr></table>`,
      `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:8px"><tr>` +
        `<td class="px-btn" style="background:${b.button};border-radius:999px"><a href="${esc(e.primary.href)}" style="display:inline-block;padding:15px 28px;font-family:${FONT};font-size:17px;line-height:18px;font-weight:600;color:${b.buttonText};text-decoration:none;border-radius:999px">${esc(e.primary.label)}</a></td>${secondary}</tr></table>`,
      e.note ? `<p style="${S.small}">${quietLinks(e.note, b.muted, b)}</p>` : null,
    ],
    footerHtml: quietLinks(e.footer, b.muted, b),
  });
  const text = [
    `${b.name}: ${e.kind}`, '', e.title, '',
    ...e.fields.map(([l, v]) => `${l}: ${v}`), e.fields.length ? '' : null,
    ...(e.message == null ? [] : [e.messageLabel === null ? null : `${e.messageLabel || 'Message'}:`, e.message, '']),
    `${e.primary.label}: ${e.primary.href}`,
    e.secondary ? `${e.secondary.label}: ${e.secondary.href}` : null,
    e.note || null, '', e.footer,
  ].filter(l => l !== null).join('\n');
  return { html, text };
}

'use strict';
// Keyboard focus rings, read offline. Adapted from Before You Pay's scripts/test-focus-ring.cjs (4ee821c590, 24 Dec 2026; Lewis:
// "Approve the outline"). Until then the ring was --brand-ring, the brand at 32%: about 1.6:1, where WCAG 1.4.11 asks for 3:1, and
// the form fields showed no focus change because the field rule outweighed its own :focus rule.
//   1. The tokens: an ink ring and a white gap, 9:1 or more against each other, so one of the two is 3:1 or more on any surface.
//   2. No focus rule draws a ring of its own: every outline or shadow under :focus, :focus-visible or :focus-within asks for
//      --focus-ring or --focus-gap (or removes one), at least 2px, never --brand-ring.
//   3. Every stylesheet with a base rule has the ring and carries both tokens, and nothing after the v5 core takes it away.
// The rings themselves are measured in a browser by check-v5-system.cjs (pages) and check-admin-system.cjs --rings (the admin).
//   node scripts/test-focus-ring.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execSync } = require('node:child_process');
const ROOT = path.join(__dirname, '..');
const R = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const strip = s => s.replace(/\/\*[\s\S]*?\*\//g, '');

// ── 1. the tokens ──
const lum = h => { const f = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; const n = [1, 3, 5].map(i => f(parseInt(h.slice(i, i + 2), 16))); return 0.2126 * n[0] + 0.7152 * n[1] + 0.0722 * n[2]; };
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const names = f => Object.fromEntries([...strip(R(f)).matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(m => [m[1], m[2].trim()]));
const own = { ...names('tokens/modes.css'), ...names('tokens/brand.css') };
const hex = v => { while (/^var\(/.test(v)) v = own[v.slice(4, -1)]; assert.match(v, /^#[0-9a-f]{6}$/i, `a focus colour is a solid colour, not ${v}`); return v; };
assert.equal(own['--focus-ring'], 'var(--ink)', 'the ring is Figma ink/base');
assert.equal(own['--focus-gap'], 'var(--surface)', 'the gap is Figma surface/card');
assert.ok(ratio(hex(own['--focus-ring']), hex(own['--focus-gap'])) >= 9, 'the ring and its gap are 9:1 or more against each other');

// ── 2. every focus rule in the code ──
// Left out on purpose. The cookie banner has its own solid brand ring (changing the banner needs Lewis's yes); the two prospect
// pages have their own look; the last two are old files no visitor gets (landing-page-audit.html redirects, brand.css is unused).
const LEFT = ['consent.js', 'cloudflare/private/the-loft.html', 'cloudflare/private/monument.html', 'landing-page-audit.html', 'brand.css'];
const files = execSync('git ls-files -z -- "*.css" "*.html" "*.js"', { cwd: ROOT, encoding: 'utf8' }).split('\0')
  .filter(f => f && !/^(scripts|netlify|cloudflare\/test)\//.test(f) && !LEFT.includes(f) && fs.existsSync(path.join(ROOT, f)));
function faults(css) {
  const out = [];
  for (const m of strip(css).matchAll(/([^{}'"`;]*:focus(?:-visible|-within)?(?![\w-])[^{}]*)\{([^{}]*)\}/g)) {
    const sel = m[1].trim().slice(-90), body = m[2];
    for (const d of body.matchAll(/(?:^|;)\s*(outline|box-shadow|outline-color)\s*:\s*([^;]+)/g)) { const v = d[2].replace(/!important/, '').trim();
      if (/^(none|0)$/.test(v)) continue;
      if (/--brand-ring/.test(v)) { out.push(`${sel}: --brand-ring is about 1.6:1`); continue; }
      if (d[1] === 'outline') { const w = parseFloat((v.match(/([\d.]+)px/) || [])[1]); if (!/var\(--focus-ring/.test(v)) out.push(`${sel}: outline ${v}, not --focus-ring`); else if (!(w >= 2)) out.push(`${sel}: the ring is ${w}px, not 2`); }
      else if (d[1] === 'outline-color') { if (!/var\(--focus-ring/.test(v)) out.push(`${sel}: outline-color ${v}`); }
      // a shadow on focus is the gap, or a resting depth put back while the button inside shows its own ring
      else if (!/var\(--focus-gap/.test(v) && !/:has\(/.test(sel)) out.push(`${sel}: box-shadow ${v}, not --focus-gap`); }
  }
  return out;
}
// the test itself catches the old rules
assert.equal(faults('.v5 .vb:focus-visible{outline:3px solid var(--brand-ring);outline-offset:3px}').length, 1);
assert.equal(faults('.a:focus{border-color:var(--brand);box-shadow:0 0 0 1px var(--brand)}').length, 1);
assert.equal(faults('.a:focus-visible{outline:1px solid var(--focus-ring)}').length, 1);
assert.equal(faults('.a:focus-visible{outline:2px solid var(--focus-ring);outline-offset:2px;box-shadow:0 0 0 2px var(--focus-gap)}').length, 0);
const bad = files.flatMap(f => faults(R(f)).map(x => `${f}: ${x}`));
assert.deepEqual(bad, [], 'every focus rule uses the shared ring');

// ── 3. the base rules and their tokens ──
for (const f of ['v5.css', 'agency.css', 'cloudflare/private/admin.html', 'cloudflare/private/rate-card.html']) {
  const css = strip(R(f));
  assert.match(css, /--focus-ring: var\(--ink\); --focus-gap: var\(--surface\);/, `${f} carries both focus tokens (node scripts/build-tokens.js)`);
  assert.match(css, /(^|[\s}])(\.v5 )?:focus-visible ?\{ ?outline: ?2px solid var\(--focus-ring\)/, `${f} has the one ring for everything`);
}
const layer = R('v5.css').split('/* tokens:end */')[1];
assert.ok(layer && !/\.v5 :focus-visible/.test(strip(layer)), 'no base focus rule after the v5 core in v5.css: it would win over the core');
console.log(`ok: focus rings: tokens, ${files.length} files, base rules`);

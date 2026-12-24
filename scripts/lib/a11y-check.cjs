'use strict';
// a11y-check.cjs: the accessibility half of scripts/check-v5-system.cjs (Design Brain action plan, Phase 2 step K1;
// Lewis, 23 Dec 2026: "start Phase 2"). Site-neutral: copy this file unchanged into every site repo that carries
// check-v5-system.cjs, then add the same few lines that call it (see "How to copy" in VAULT/00_Design Brain/Action plan.md).
// The Figma twin is .design/figma-a11y-audit.js: the same rules, the same thresholds, the same words.
//
// What it measures, in a real browser, with the page loaded under prefers-reduced-motion: reduce:
//   1. Reflow (WCAG 1.4.10): at 320px wide nothing scrolls sideways (tables and the named side-scrollers excepted).
//   2. Focus (2.4.7, 1.4.11, 2.4.11): every focusable element shows a visible change when it takes keyboard focus; a ring
//      is at least 3:1 against what is behind it (and, house standard, at least 2px: note 19 section 27), or two tones of
//      2px each that are 9:1 against each other, which show on any surface (C40; Figma F1's ink ring and white gap); the focused
//      element is not fully hidden under a sticky header or bar.
//   3. Text contrast (1.4.3): the WCAG formula, 4.5:1, or 3:1 for large text (24px, or 18.67px at weight 700 or more).
//      No rounding: 4.49 fails. Text over a photo or gradient is listed to check by eye, never guessed.
//      Field edges (1.4.11): an input, select or text area's border or fill is 3:1 against what is around it.
//   4. Targets (2.5.8): every target at least 24 x 24, or spaced so a 24px circle on it touches no other target; links
//      inside a sentence are exempt. On phones, buttons and controls under 44px tall are listed to check (Apple).
//   5. Clipped text (1.4.12): with WCAG's text spacing applied (line height 1.5, letters 0.12em, words 0.16em,
//      paragraphs 2em) no text is cut off by its box or spills out of a fixed-height box.
//   6. Reduced motion (2.3.3, 2.2.2): with reduced motion asked for, nothing still animates or moves on its own once the
//      page has loaded, and the page does not scroll smoothly.
// Findings are words, never colours. "finding" means it fails the rule; "check" means a person looks (photo
// backgrounds, focus shown by colour only, small phone controls).
// No packages, no network, no cost: it runs inside the page through the DevTools protocol, as the rest of the check does.

// Runs inside the page. W: the width asked for. part: 'all' (1440, 768, 375), 'narrow' (320: reflow and clipping only)
// or 'rings' (keyboard focus only, for scripts/check-focus-rings.cjs).
const A11Y = async (W, part) => {
  const finds = [], checks = [], size = W < 761 ? 'phone' : W <= 960 ? 'tab' : 'desk';
  const add = (list, key, item) => { let g = list.find(x => x.key === key); if (!g) list.push(g = { key, items: [] }); if (g.items.length < 400) g.items.push(item); };
  const where = el => { const t = el.tagName.toLowerCase(); const c = el.id ? '#' + el.id : (typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '');
    const txt = (el.getAttribute('aria-label') || el.textContent || el.getAttribute('placeholder') || el.value || '').replace(/\s+/g, ' ').trim().slice(0, 28);
    return `${t}${c}${txt ? ` "${txt}"` : ''}`; };
  const hiddenForAll = el => !!el.closest('script, style, noscript, template, [aria-hidden="true"], .sr-only, .sr, [hidden]');
  const shown = el => { if (!el.isConnected) return false; if (el.closest('details:not([open])') && !el.closest('summary')) return false;
    const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return false;
    for (let x = el; x && x.nodeType === 1; x = x.parentElement) { const cs = getComputedStyle(x); if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) return false; if (x.hasAttribute('inert')) return false; }
    return true; };
  // drawn pictures: their words are part of the drawing (the system check skips them the same way)
  const PICTURE = '.vdev, .vdevs, [data-drawing], [data-picture], svg, figure.vfig-draw';
  // phillips-uk.com copy (23 Dec 2026): the only change from Before You Pay 4ee821c590 (the ring checks, 24 Dec 2026). This site's drawn pictures use
  // the v5 names above, but it has two side-scrollers of its own, added to both scroller lists below: .code-block (the code
  // samples in the guides) and .seg-wrap (the segment table in the Google Ads Check report).
  // ── colour: any CSS colour to [r, g, b, a] through a 1px canvas (handles oklch, color-mix and named colours) ──
  const cv = document.createElement('canvas'); cv.width = cv.height = 1; const cx = cv.getContext('2d', { willReadFrequently: true }); const cache = new Map();
  const rgba = s => { if (!s || s === 'transparent') return [0, 0, 0, 0]; if (cache.has(s)) return cache.get(s); cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = s; cx.fillRect(0, 0, 1, 1);
    const d = cx.getImageData(0, 0, 1, 1).data, v = [d[0], d[1], d[2], d[3] / 255]; cache.set(s, v); return v; };
  const over = (top, bot) => { const a = top[3] + bot[3] * (1 - top[3]); if (!a) return [0, 0, 0, 0]; return [0, 1, 2].map(i => (top[i] * top[3] + bot[i] * bot[3] * (1 - top[3])) / a).concat(a); };
  const lum = c => { const f = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const hex = c => '#' + c.slice(0, 3).map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
  const r2 = v => Math.floor(v * 100) / 100;   // shown to two places, rounded down, so 4.499 shows as 4.49 (and fails)
  const opac = el => { let o = 1; for (let x = el; x && x.nodeType === 1; x = x.parentElement) o *= +getComputedStyle(x).opacity; return o; };
  // what sits behind an element, from its ancestors only (enough for rings and field edges)
  const behind = el => { let acc = [0, 0, 0, 0]; for (let x = el; x && x.nodeType === 1; x = x.parentElement) { const cs = getComputedStyle(x);
      if (cs.backgroundImage !== 'none') return null; const b = rgba(cs.backgroundColor); if (b[3]) { acc = over(acc, b); if (acc[3] >= 0.999) return acc; } }
    return over(acc, [255, 255, 255, 1]); };
  // fixed and sticky parts: hidden while text under them is measured, so a header does not stand in for a page's background
  const fixedEls = [...document.querySelectorAll('body *')].filter(el => /^(fixed|sticky)$/.test(getComputedStyle(el).position));

  // ── 6. reduced motion, first, before the other tests change the page (it was loaded with prefers-reduced-motion: reduce) ──
  if (part === 'all') {
    if (getComputedStyle(document.documentElement).scrollBehavior === 'smooth') add(finds, 'smooth scrolling still on with reduced motion asked for (2.3.3)', 'html');
    const running = document.getAnimations().filter(a => a.playState === 'running' && a.effect && a.effect.target && shown(a.effect.target instanceof Element ? a.effect.target : document.body));
    for (const a of running) { const t = a.effect.getComputedTiming(); add(finds, 'still animating with reduced motion asked for (2.3.3)', `${where(a.effect.target)}: ${a.animationName || a.transitionProperty || 'script animation'}${t.iterations === Infinity ? ', loops for ever' : ''}`); }
    // movement from script (requestAnimationFrame, timers): compare positions, transforms and opacity a moment apart
    const els = [...document.querySelectorAll('body *')].filter(el => !hiddenForAll(el) && shown(el)).slice(0, 6000);
    const pose = el => { const r = el.getBoundingClientRect(), cs = getComputedStyle(el); return `${Math.round(r.left)},${Math.round(r.top + scrollY)},${cs.transform},${cs.opacity}`; };
    const a0 = els.map(pose); await new Promise(r => setTimeout(r, 900)); const moved = [];
    els.forEach((el, i) => { if (pose(el) !== a0[i] && !moved.some(m => m.contains(el))) moved.push(el); });
    for (const m of moved.slice(0, 20)) add(finds, 'moves on its own with reduced motion asked for (2.3.3, 2.2.2)', where(m));
  }

  // ── 1. reflow at 320 ──
  if (part === 'narrow') {
    const sw = document.documentElement.scrollWidth;
    if (sw > W + 1) { const wide = [];
      for (const el of document.querySelectorAll('body *')) { if (!shown(el) || el.closest('.vtable, .doc .tbl, .code-block, .seg-wrap')) continue; const r = el.getBoundingClientRect(); if (r.right <= W + 1) continue;
        let inScroller = false; for (let x = el.parentElement; x && x !== document.body; x = x.parentElement) if (getComputedStyle(x).overflowX !== 'visible') { inScroller = true; break; }
        if (!inScroller && ![...el.children].some(c => c.getBoundingClientRect().right > W + 1)) wide.push(`${where(el)} to ${Math.round(r.right)}px`); }
      add(finds, `sideways scroll at ${W}px: the page is ${sw}px wide (reflow, 1.4.10)`, wide.length ? wide.slice(0, 6).join('; ') : 'cause not found'); }
  }

  // ── 2. focus ──
  const FOCUSABLE = 'a[href], button, input:not([type=hidden]), select, textarea, summary, [tabindex]:not([tabindex="-1"]), [contenteditable=""], [contenteditable="true"]';
  const focusables = [...document.querySelectorAll(FOCUSABLE)].filter(el => !el.disabled && !hiddenForAll(el) && shown(el));
  if (part === 'all' || part === 'rings') {
    const stop = document.createElement('style'); stop.textContent = '*,*::before,*::after{transition:none!important;animation:none!important}'; document.head.appendChild(stop);
    const PROPS = ['outlineStyle', 'outlineWidth', 'outlineColor', 'boxShadow', 'borderTopColor', 'borderBottomColor', 'borderLeftColor', 'borderTopWidth', 'borderBottomWidth', 'backgroundColor', 'backgroundImage', 'color', 'textDecorationLine', 'textDecorationColor', 'textDecorationThickness', 'opacity'];
    const snap = el => { const o = {}; const up = [el.parentElement, el.parentElement && el.parentElement.parentElement, el.parentElement && el.parentElement.parentElement && el.parentElement.parentElement.parentElement];
      const parts = [[el, null], [el, '::before'], [el, '::after'], ...up.map(x => [x, null])];   // ancestors too: a wrapper can show focus with :focus-within
      parts.forEach(([x, ps], i) => { if (!x) return; const cs = getComputedStyle(x, ps); if (ps && cs.content === 'none') { o[i + 'content'] = 'none'; return; }
        for (const p of PROPS) o[i + p] = cs[p]; if (cs.outlineStyle === 'none' || parseFloat(cs.outlineWidth) === 0) { o[i + 'outlineColor'] = o[i + 'outlineWidth'] = ''; o[i + 'outlineStyle'] = 'none'; } });
      return o; };
    // The bands a focus ring is made of, out from the edge: a box-shadow with no offset and no blur, and the outline. Passes when a
    // band of 2px or more is 3:1 against what is behind it, or when two such bands side by side are 9:1 against each other: then
    // one of the two is 3:1 or more on any colour, a photo or gradient included (WCAG technique C40).
    const ringOf = (x, out, sh) => {
      const cs = getComputedStyle(x), off = parseFloat(cs.outlineOffset) || 0, ow = parseFloat(cs.outlineWidth) || 0, bands = [];
      const drawn = out && cs.outlineStyle !== 'none' && ow > 0, layers = cs.boxShadow === 'none' ? [] : cs.boxShadow.split(/,(?![^(]*\))/), inside = drawn ? off < 0 : sh && layers.length > 0 && layers.every(l => /inset/.test(l));
      if (sh) { let from = 0;
        for (const layer of layers) { if (/inset/.test(layer) !== inside) continue; const c = (layer.match(/[a-z]+\([^)]*\)|#[0-9a-f]+/i) || [])[0], n = [...layer.replace(c, '').matchAll(/(-?[\d.]+)px/g)].map(m => +m[1]);
          if (n[0] || n[1] || n[2] || !(n[3] > from)) continue; bands.push({ c: rgba(c), from, to: n[3] }); from = n[3]; } }
      if (drawn) { const from = inside ? Math.max(0, -off - ow) : off, to = from + ow;   // the outline is painted over the shadows
        for (const b of bands) { if (b.from < from && b.to > from) b.to = from; else if (b.from >= from && b.from < to) b.from = Math.min(b.to, to); }
        bands.push({ c: rgba(cs.outlineColor), from, to }); }
      const o = opac(x), bg = behind(inside ? x : (x.parentElement || x)), list = bands.filter(b => b.to > b.from && b.c[3] * o > 0.02).sort((p, q) => p.from - q.from);
      const solid = list.map(b => ({ ...b, w: b.to - b.from, c: over(b.c.slice(0, 3).concat(b.c[3] * o), bg || [255, 255, 255, 1]), a: b.c[3] * o }));
      const pair = solid.some((b, i) => i && b.w >= 2 && solid[i - 1].w >= 2 && b.from - solid[i - 1].to < 0.5 && b.a > 0.99 && solid[i - 1].a > 0.99 && ratio(b.c, solid[i - 1].c) >= 9);
      const scored = bg ? solid.map(b => ({ ...b, r: ratio(b.c, bg) })).sort((p, q) => (q.r >= 3) - (p.r >= 3) || q.w - p.w || q.r - p.r) : [];
      const top = scored[0] || {}, good = scored.find(b => b.r >= 3 && b.w >= 2);
      // cut off: sides of the outer band that fall outside a box hiding its overflow, though the element itself is inside it
      const cut = [], reach = inside ? 0 : Math.max(0, ...solid.map(b => b.to)), q = x.getBoundingClientRect();
      if (reach) for (let p = x.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) { const ps = getComputedStyle(p), scr = /auto|scroll/.test(ps.overflowX + ps.overflowY); if (!scr && !/hidden|clip/.test(ps.overflowX + ps.overflowY)) continue; const b = p.getBoundingClientRect();
        if (q.top >= b.top - 1 && q.top - reach < b.top - 1) cut.push('top'); if (q.bottom <= b.bottom + 1 && q.bottom + reach > b.bottom + 1) cut.push('bottom');
        if (scr) { if (cut.length) break; continue; }   // a scrolling row: a half-scrolled card at its side is no fault
        if (q.left >= b.left - 1 && q.left - reach < b.left - 1) cut.push('left'); if (q.right <= b.right + 1 && q.right + reach > b.right + 1) cut.push('right'); if (cut.length) break; }
      return { bands: solid, bg, pass: !!(good || pair), pair, c: top.c, r: top.r, w: top.w, cut };
    };
    let untested = 0;
    const probe = document.createElement('i'); probe.style.color = 'var(--focus-ring, transparent)'; document.body.appendChild(probe);
    const ink = rgba(getComputedStyle(probe).color), ringInk = ink && ink[3] > 0.99 ? ink : null; probe.remove();
    for (const el of focusables) {
      if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
      const before = snap(el);
      try { el.focus({ preventScroll: true, focusVisible: true }); } catch { el.focus({ preventScroll: true }); }
      if (document.activeElement !== el) { untested++; continue; }
      if (!el.matches(':focus-visible')) { untested++; continue; }
      const after = snap(el), changed = Object.keys(after).filter(k => after[k] !== before[k]);
      const who = where(el);
      if (!changed.length) { add(finds, 'no visible focus style (2.4.7): the element looks the same when it has keyboard focus', who); }
      else {
        // the rings: every solid band that focus drew, on the element or on a wrapper round it (:focus-within on a search bar)
        const own = [el, ...[1, 2, 3].map(n => { let x = el; for (let k = 0; k < n && x; k++) x = x.parentElement; return x; })];
        const hosts = [0, 3, 4, 5].map((i, n) => ({ x: own[n], out: changed.some(k => k.startsWith(i + 'outline')), sh: changed.includes(i + 'boxShadow') })).filter(h => h.x && (h.out || h.sh));
        const seen = hosts.map(h => ringOf(h.x, h.out, h.sh)).filter(r => r.bands.length);
        if (seen.length) {
          const ok = seen.find(r => r.pass), best = ok || seen.sort((p, q) => (q.r || 0) - (p.r || 0))[0];
          if (!ok && best.bg === null) add(checks, 'focus ring over a photo or gradient: check by eye', who);
          else if (!ok && best.r < 3) add(finds, 'focus ring under 3:1 against what is behind it (1.4.11)', `${who}: ${hex(best.c)} on ${hex(best.bg)}, ${r2(best.r)}:1`);
          else if (!ok) add(finds, 'focus ring thinner than the house standard of 2px (note 19 section 27)', `${who}: ${best.w}px`);
          // the house ring is two-tone (--focus-ring and --focus-gap): a part's own resting shadow can win and take the gap away
          else if (!ok.pair && ringInk && ok.bands.some(b => b.c.slice(0, 3).every((v, i) => Math.abs(v - ringInk[i]) < 2))) add(finds, 'focus ring without its white gap: a box-shadow of its own outweighs the ring rule', who);
          else if (ok.cut.length > 1) add(checks, 'focus ring cut off by a box that hides its overflow: draw it inside the element', `${who}: ${ok.cut.join(', ')}`);
        } else add(checks, 'focus shown only by a change of colour, fill or underline: check by eye that the change is 3:1 or more', `${who} (${[...new Set(changed.map(k => k.replace(/^\d/, '')))].slice(0, 3).join(', ')})`);
      }
      // 2.4.11: let the browser scroll the element into view as a Tab would, then see whether a fixed or sticky part covers all of it
      if (fixedEls.length) { el.blur(); el.focus(); const r = el.getBoundingClientRect(); const pts = [[r.left + 2, r.top + 2], [r.right - 2, r.top + 2], [r.left + 2, r.bottom - 2], [r.right - 2, r.bottom - 2], [(r.left + r.right) / 2, (r.top + r.bottom) / 2]];
        const covered = pts.every(([x, y]) => { if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return true; const t = document.elementFromPoint(x, y); return t && !el.contains(t) && !t.contains(el) && fixedEls.some(f => f.contains(t) && !f.contains(el)); });
        if (covered) add(finds, 'focused element hidden under a sticky or fixed part (2.4.11): add scroll-padding', `${who}`); }
    }
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); window.scrollTo(0, 0);
    stop.remove();
    if (untested) add(checks, 'focus could not be tested by script: check these by tabbing', `${untested} element(s)`);
  }

  if (part === 'rings') return { finds: finds.map(g => `${g.key} (${g.items.length}×): ${[...new Set(g.items)].slice(0, 6).join('; ')}`), checks: checks.map(g => `${g.key} (${g.items.length}×): ${[...new Set(g.items)].slice(0, 6).join('; ')}`), raw: { finds, checks }, tested: focusables.length };

  // ── 3. text contrast and field edges ──
  if (part === 'all') {
    const texts = []; const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n; (n = tw.nextNode());) { const el = n.parentElement; if (!n.textContent.trim() || !el || hiddenForAll(el) || el.closest(PICTURE) || el.closest('option, select, textarea')) continue;
      if (el.closest('button:disabled, input:disabled, [aria-disabled="true"]')) continue; texts.push([n, el]); }
    const seen = new Set(), sample = [];
    for (const [n, el] of texts) { if (seen.has(el)) continue; seen.add(el); if (!shown(el)) continue; const rg = document.createRange(); rg.selectNodeContents(n); const rr = [...rg.getClientRects()].find(r => r.width >= 1 && r.height >= 1); if (!rr) continue;
      sample.push({ el, n, y: rr.top + scrollY, x: rr.left + rr.width / 2, h: rr.height, inFixed: fixedEls.some(f => f.contains(el)) }); }
    const measure = (s) => { const { el } = s, cs = getComputedStyle(el);
      // the point to read: the middle of the first line of the text, in the viewport now
      const rg = document.createRange(); rg.selectNodeContents(s.n); const rr = [...rg.getClientRects()].find(r => r.width >= 1 && r.height >= 1); if (!rr) return;
      const px = rr.left + Math.min(rr.width / 2, 40), py = rr.top + rr.height / 2; if (py < 0 || py > innerHeight || px < 0 || px > innerWidth) return;
      const stack = document.elementsFromPoint(px, py); let i = stack.findIndex(x => x === el || x.contains(el)); if (i < 0) i = 0;
      let acc = [0, 0, 0, 0], unknown = null;
      for (const x of stack.slice(i)) { const xs = getComputedStyle(x); if (x !== el && el.contains(x)) continue;
        if (/^(IMG|VIDEO|CANVAS|PICTURE|IFRAME)$/.test(x.tagName) || (x.tagName === 'svg' && !x.contains(el))) { unknown = 'a picture'; break; }
        if (xs.backgroundImage !== 'none') { unknown = /url\(/.test(xs.backgroundImage) ? 'a photo' : 'a gradient'; break; }
        const b = rgba(xs.backgroundColor); if (b[3]) { acc = over(acc, b.slice(0, 3).concat(b[3] * +xs.opacity)); if (acc[3] >= 0.999) break; } }
      if (unknown) { add(checks, `text over ${unknown}: check its contrast by eye or put it on a solid plate`, where(el)); return; }
      const bg = over(acc, [255, 255, 255, 1]), fc = rgba(cs.color), fg = over(fc.slice(0, 3).concat(fc[3] * opac(el)), bg);
      const fs = parseFloat(cs.fontSize), wt = +cs.fontWeight || 400, large = fs >= 24 || (fs >= 18.66 && wt >= 700), need = large ? 3 : 4.5, r = ratio(fg, bg);
      if (r < need) add(finds, `text contrast under ${need}:1 (1.4.3${large ? ', large text' : ''})`, `${hex(fg)} on ${hex(bg)}, ${r2(r)}:1, ${Math.round(fs)}px ${wt}: ${where(el)}`); };
    // read the page a screen at a time, fixed parts hidden; then the fixed parts themselves, from the top
    const vh = innerHeight; fixedEls.forEach(f => f.style.setProperty('visibility', 'hidden', 'important'));
    const rest = sample.filter(s => !s.inFixed).sort((a, b) => a.y - b.y);
    for (let i = 0; i < rest.length;) { const top = Math.max(0, rest[i].y - 40); window.scrollTo(0, top); const sy = scrollY; let j = i;
      while (j < rest.length && rest[j].y + rest[j].h <= sy + vh - 2) { measure(rest[j]); j++; } if (j === i) { measure(rest[i]); j = i + 1; } i = j; }
    fixedEls.forEach(f => f.style.removeProperty('visibility')); window.scrollTo(0, 0);
    for (const s of sample.filter(s => s.inFixed)) measure(s);
    // placeholders are text too
    for (const el of document.querySelectorAll('input[placeholder], textarea[placeholder]')) { if (el.value || !shown(el) || hiddenForAll(el)) continue; const bg = behind(el); if (!bg) continue;
      const pc = rgba(getComputedStyle(el, '::placeholder').color), fg = over(pc.slice(0, 3).concat(pc[3] * opac(el)), bg), r = ratio(fg, bg);
      if (r < 4.5) add(finds, 'placeholder text contrast under 4.5:1 (1.4.3)', `${hex(fg)} on ${hex(bg)}, ${r2(r)}:1: ${where(el)}`); }
    // field edges: the border or the fill marks the field out at 3:1 against what is around it
    for (const el of document.querySelectorAll('input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=checkbox]):not([type=radio]), select, textarea')) {
      if (!shown(el) || hiddenForAll(el)) continue; const cs = getComputedStyle(el), out = behind(el.parentElement); if (!out) continue;
      const fill = over(rgba(cs.backgroundColor), out), bw = parseFloat(cs.borderBottomWidth) || 0, edge = bw ? over(rgba(cs.borderBottomColor), out) : fill;
      const best = Math.max(ratio(fill, out), bw ? ratio(edge, out) : 0, bw ? ratio(edge, fill) : 0);
      // the field's own box: if a wrapper draws the edge (a search bar), measure the nearest wrapper with a border, up to three levels
      let wbest = 0;
      for (let wrap = el.parentElement, k = 0; wrap && k < 3; wrap = wrap.parentElement, k++) { const wcs = getComputedStyle(wrap), wb = parseFloat(wcs.borderBottomWidth) || 0; if (!wb) continue;
        const wout = behind(wrap.parentElement); if (wout) wbest = Math.max(ratio(over(rgba(wcs.borderBottomColor), wout), wout), ratio(over(rgba(wcs.backgroundColor), wout), wout)); break; }
      if (best < 3 && wbest < 3) add(finds, 'field edge under 3:1: neither its border nor its fill stands out from what is around it (1.4.11)', `${where(el)}: border ${hex(edge)}, fill ${hex(fill)}, around ${hex(out)}, best ${r2(Math.max(best, wbest))}:1`); }
  }

  // ── 4. targets ──
  if (part === 'all') {
    const inSentence = a => { if (a.tagName !== 'A') return false; const p = a.parentElement; if (!p || !/^(P|LI|DD|TD|SPAN|STRONG|EM|B|SMALL|LABEL)$/.test(p.tagName)) return false;
      const all = p.textContent.replace(/\s+/g, ' ').trim(), own = [...p.querySelectorAll('a')].map(x => x.textContent.replace(/\s+/g, ' ').trim()).join(' '); return all !== own && getComputedStyle(a).display === 'inline'; };
    const targetOf = el => { if (el.matches('input[type=checkbox], input[type=radio]')) { const r = el.getBoundingClientRect(); if (r.width < 4 || +getComputedStyle(el).opacity === 0) return el.closest('label') || (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`)) || el; } return el; };
    const tg = [...new Set(focusables.filter(el => !inSentence(el) && !el.closest(PICTURE)).map(targetOf))].filter(el => shown(el));
    const boxes = tg.map(el => { const rs = [...el.getClientRects()].filter(r => r.width && r.height); const r = rs.length === 1 || !rs.length ? el.getBoundingClientRect() : rs.reduce((a, b) => (a.width * a.height >= b.width * b.height ? a : b));
      return { el, l: r.left + scrollX, t: r.top + scrollY, w: r.width, h: r.height }; });
    const small = boxes.filter(b => b.w < 24 || b.h < 24);
    const dist = (cx, cy, b) => { const dx = Math.max(b.l - cx, 0, cx - (b.l + b.w)), dy = Math.max(b.t - cy, 0, cy - (b.t + b.h)); return Math.hypot(dx, dy); };
    for (const s of small) { const cx = s.l + s.w / 2, cy = s.t + s.h / 2;
      const clash = boxes.find(b => b !== s && !b.el.contains(s.el) && !s.el.contains(b.el) && ((b.w < 24 || b.h < 24) ? Math.hypot(cx - (b.l + b.w / 2), cy - (b.t + b.h / 2)) < 24 : dist(cx, cy, b) < 12));
      if (clash) add(finds, 'target under 24 x 24 and too close to another (2.5.8)', `${where(s.el)} ${Math.round(s.w)}x${Math.round(s.h)}, next to ${where(clash.el).slice(0, 40)}`); }
    if (size === 'phone') for (const b of boxes) { if (b.h >= 44 || !b.el.matches('button, .vb, input, select, textarea, summary, [role=button], label')) continue;
      add(checks, 'phone control under 44px tall (Apple guidance; main actions should be 44)', `${where(b.el)} ${Math.round(b.w)}x${Math.round(b.h)}`); }
  }

  // ── 5. clipped text with WCAG text spacing: only text the spacing newly cuts off counts (a box that already folds its text
  // away on purpose, a sample behind "Show more", is not a loss caused by the spacing) ──
  {
    const boxOf = el => { for (let x = el; x && x !== document.body && x !== document.documentElement; x = x.parentElement) { const c = getComputedStyle(x); if (c.overflowX !== 'visible' || c.overflowY !== 'visible') return x; } return null; };
    const items = []; { const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), done = new Set();
      for (let n; (n = tw.nextNode());) { const el = n.parentElement; if (!n.textContent.trim() || !el || done.has(el) || hiddenForAll(el) || el.closest(PICTURE) || el.closest('.vtable, .doc .tbl, .code-block, .seg-wrap, option, select, textarea')) continue; done.add(el);
        if (!shown(el)) continue; { const sw = el.closest('.vswipe'); if (sw && sw.scrollWidth > sw.clientWidth + 1) continue; } items.push([n, el]); } }
    let onPurpose = 0;
    const measure = count => items.map(([n, el]) => { const rg = document.createRange(); rg.selectNodeContents(n); const r = rg.getBoundingClientRect(); if (!r.width || !r.height) return null;
      const box = boxOf(el);
      if (box) { const bc = getComputedStyle(box); if (box.clientWidth <= 1 || box.clientHeight <= 1) return null;
        if (bc.textOverflow === 'ellipsis' || (bc.webkitLineClamp && bc.webkitLineClamp !== 'none')) { if (count) onPurpose++; return null; }
        if (/(auto|scroll)/.test(bc.overflowY + bc.overflowX)) return null;   // a box that scrolls lets the reader reach the text
        const b = box.getBoundingClientRect(), L = b.left + box.clientLeft, T = b.top + box.clientTop, R = L + box.clientWidth, B = T + box.clientHeight;
        if (r.right > R + 1 || r.left < L - 1 || r.bottom > B + 1 || r.top < T - 1) return ['cut', `${where(el)} in ${where(box).slice(0, 30)}`, box]; }
      const eb = el.getBoundingClientRect(); if (getComputedStyle(el).display !== 'inline' && r.bottom > eb.bottom + 2) return ['spill', `${where(el)}: text ${Math.round(r.height)}px in a ${Math.round(eb.height)}px box`];
      return null; });
    const before = measure(false), folds = new Set(before.filter(b => b && b[2]).map(b => b[2]));   // boxes that fold text away already
    const ts = document.createElement('style'); ts.textContent = 'body *:not(svg):not(svg *){line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important}body p{margin-bottom:2em!important}'; document.head.appendChild(ts);
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const after = measure(true); ts.remove();
    after.forEach((a, i) => { if (!a || before[i] || (a[2] && folds.has(a[2]))) return;
      if (a[0] === 'cut') add(finds, 'text cut off with WCAG text spacing (1.4.12): let the box grow (no fixed height, no hidden overflow)', a[1]);
      else add(finds, 'text spills out of a fixed-height box with WCAG text spacing (1.4.12)', a[1]); });
    if (onPurpose) add(checks, 'boxes that cut text on purpose (ellipsis or line clamp): check the full text can be reached', `${onPurpose} box(es)`);
  }

  const say = g => `${g.key} (${g.items.length}×): ${[...new Set(g.items)].slice(0, 4).join('; ')}${new Set(g.items).size > 4 ? '; ...' : ''}`;
  return { finds: finds.map(say), checks: checks.map(say), raw: { finds, checks } };
};

module.exports = { A11Y };

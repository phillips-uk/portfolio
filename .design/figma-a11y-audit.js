// figma-a11y-audit.js (v1.5, 23 Dec 2026: Phase 3 F4 Toggle, Skip link, Info button and Copy link (the skip link's Hidden is its Default, which part D does not ask for); v1.4: Phase 3 F3 booking and choice parts, with Open and Active as the combobox's focus states; v1.3: text clipped out of view is skipped, from Search Desk; v1.2: V5 Radio, Answer row and Error summary added from Phase 3 F2; v1.1: mixed stroke weights, ring read as first spread shadow less its white gap, control-only rows and Pressed on text boxes left out, from the Phase 3 F1 session): the accessibility half of the Figma check (Design Brain action plan, Phase 2
// step K2; Lewis, 23 Dec 2026: "start Phase 2"). The code twin is scripts/lib/a11y-check.cjs, called by
// scripts/check-v5-system.cjs: same rules, same thresholds, same words, so Figma and code report the same findings.
// READ ONLY: it changes nothing in the file (no writes, no plugin data, no page or selection changes it keeps).
// Claude runs this file's contents with use_figma on the group file (7YVrt8qdoW6C1K0arY6aXI). Site-neutral: copy it
// unchanged to every site repo and change only the OPTS block below (that site's templates page and frame names).
// It is long-running on a full templates page, so OPTS.from and OPTS.to run the draft frames in batches.
//
// What it measures (formulas: VAULT/00_Design Brain/26 Design tools and plugins.md section 5; 08 Accessibility checklist):
//   A. Text contrast (WCAG 1.4.3): every visible text in the draft frames. Its fill (bound variables resolved in the
//      frame's own mode) over the layers beneath it in paint order, opacity composited. Relative luminance from linear
//      sRGB; ratio (L1 + 0.05) / (L2 + 0.05). 4.5:1, or 3:1 for large text (24px, or 18.67px at weight 700 or more). No
//      rounding: 4.49 fails. Text over an image or gradient fill is listed to check by eye, never guessed. Text inside drawn
//      pictures (Picture ·, Screenshot ·, Device, Screen ·, Sketch ·) is part of the picture and skipped, as in code.
//   B. Field edges (1.4.11): V5 Field, Select, Text area and Search field: the border or the fill is 3:1 against what is
//      around it.
//   C. Targets (2.5.8): every interactive instance and link at least 24 x 24, or spaced so a 24px circle on it touches no
//      other target. On 375 frames, controls under 44px tall are listed to check (Apple).
//   D. Focus states (2.4.7, 1.4.11): every interactive component (sets and single components) has a State property with a
//      Focus value; a Focus variant's ring is at least 3:1 against the page surfaces and (house standard, note 19 s27) 2px.
//   E. Detached instances: frames with detachedInfo, and frames named like a component ("V5 ...") that are not instances.
//   F. Colour-blind simulation of the Brand tokens: Machado, Oliveira and Fernandes (2009) matrices at full severity for
//      protan, deutan and tritan, applied to linear RGB; pairs that are told apart by colour (the businesses' brand colours
//      side by side, status dots, admin label colours, brand words beside body text) and fall under a CIEDE2000 distance
//      of 10 are listed as hard to tell apart.
// Findings are words, never colours. "finding" fails the rule; "check" means a person looks.
// Returns { checked, frames: { "name @width": { finds, checks } }, components, cvd, pairs }.
const OPTS = {
  templatesPage: '05 Templates · Phillips.',       // the site's draft frames (phillips-uk.com copy, 23 Dec 2026: only OPTS changed)
  frame: /^PX .*\(draft\)$/,                       // the pattern .design/figma-audit.js uses (PREFIX 'PX')
  componentsPages: ['03 Components', '04 Sections'], // where the website's parts live (dashboards and admin: later, own run)
  from: 0, to: 999,                                  // run the frames in batches if a run times out
  parts: { A: true, B: true, C: true, D: false, E: true, F: false }, // D and F: one set for the whole file, checked from Before You Pay
};
const finds = {}, checks = {}, pairs = {};
const add = (bag, frame, key, item) => { const f = bag[frame] = bag[frame] || []; let g = f.find(x => x.key === key); if (!g) f.push(g = { key, items: [] }); g.items.push(item); };
const say = g => `${g.key} (${g.items.length}×): ${[...new Set(g.items)].slice(0, 4).join('; ')}${new Set(g.items).size > 4 ? '; ...' : ''}`;
// ── colour ──
const lin = v => v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
const lum = c => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);   // c in 0..1
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const over = (t, b) => { const a = t[3] + b[3] * (1 - t[3]); if (!a) return [0, 0, 0, 0]; return [0, 1, 2].map(i => (t[i] * t[3] + b[i] * b[3] * (1 - t[3])) / a).concat(a); };
const hex = c => '#' + c.slice(0, 3).map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
const r2 = v => Math.floor(v * 100) / 100;
const VARS = {};
for (const v of await figma.variables.getLocalVariablesAsync()) VARS[v.id] = v;
// a paint's colour, its bound variable resolved for the node that uses it (so the node's own mode counts)
const paintColour = (p, node) => { let c = p.color; const b = p.boundVariables && p.boundVariables.color;
  if (b && VARS[b.id]) { try { const r = VARS[b.id].resolveForConsumer(node); if (r && r.value && typeof r.value === 'object' && 'r' in r.value) c = r.value; } catch (e) {} }
  return [c.r, c.g, c.b, (c.a === undefined ? 1 : c.a) * (p.opacity === undefined ? 1 : p.opacity)]; };
const opac = (n, stop) => { let o = 1; for (let x = n; x && x !== stop && x.type !== 'PAGE'; x = x.parent) o *= (x.opacity === undefined ? 1 : x.opacity); return o; };
const visible = n => { for (let x = n; x && x.type !== 'PAGE'; x = x.parent) if (x.visible === false) return false; return true; };
const kind = n => n && n.type === 'INSTANCE' && n.mainComponent ? (n.mainComponent.parent && n.mainComponent.parent.type === 'COMPONENT_SET' ? n.mainComponent.parent.name : n.mainComponent.name) : (n ? n.name : '');
const PICTURE = /^(Picture|Screenshot|Illustration|Diagram|Chart|Screen|Sketch) · |^Device( · |$)|^Sketch · /;
const inPicture = (n, stop) => { for (let x = n; x && x !== stop; x = x.parent) if (PICTURE.test(x.name) || PICTURE.test(kind(x))) return true; return false; };
const label = n => { const t = n.type === 'TEXT' ? n : (n.findOne ? n.findOne(x => x.type === 'TEXT' && x.visible !== false) : null); const words = t ? `"${t.characters.replace(/\s+/g, ' ').trim().slice(0, 28)}"` : ''; return n.type === 'TEXT' ? `text ${words} in ${n.parent ? (kind(n.parent) || n.parent.name).slice(0, 30) : ''}` : `${kind(n) || n.name}${words ? ' ' + words : ''}`; };
// ── interactive parts: the component names that are links, buttons or controls ──
const INTERACTIVE = /^(V5 (Button|Show more|Link chip|Search field|Question row|Region row|Numbered step|Field|Select|Text area|Choice card|Checkbox row|Upload zone|Audience switch|Footer directory|Back to top|Tool fold|Listing row|Arrow link|Breadcrumb|Nearby card|Town card|Guide row|Case card|Job card|Google sign-in button|Radio|Answer row|Error summary|Date input|Calendar day|Calendar nav|Time slot|Segment|Combobox|Combobox option|Toggle|Skip link|Info button|Copy link)|Logo)$/;
// Rows that only hold controls (V5 Report feedback, V5 Header · Phone audience row) are not targets themselves: their nested
// V5 Button and V5 Audience switch are (Phase 3 F1 session, 23 Dec 2026). Text boxes have no Pressed state.
const NO_PRESSED = /^V5 (Field|Select|Text area|Date input|Combobox)$/;
// The error summary takes focus on submit but is not pressed or hovered: it needs Default and Focus only (Phase 3 F2).
const FOCUS_ONLY = /^V5 Error summary$/;
// Parts whose focus state has another name (Phase 3 F3): the combobox shows its ring when Open; an option is Active while
// focus stays in the text box.
const FOCUS_AS = { 'V5 Combobox': 'Open', 'V5 Combobox option': 'Active' };
// stroke weight, also when it is mixed (a bottom-only border)
const SW = x => typeof x.strokeWeight === 'number' ? x.strokeWeight : Math.max(x.strokeTopWeight || 0, x.strokeBottomWeight || 0, x.strokeLeftWeight || 0, x.strokeRightWeight || 0);
const CONTROL = /^V5 (Toggle|Info button|Copy link|Radio|Date input|Calendar day|Calendar nav|Time slot|Segment|Combobox|Combobox option|Button|Search field|Field|Select|Text area|Choice card|Checkbox row|Question row|Show more|Footer directory|Upload zone|Google sign-in button|Region row|Numbered step|Tool fold)$/;
const FIELD = /^V5 (Field|Select|Text area|Search field|Date input|Combobox)$/;

const page = figma.root.children.find(p => p.name === OPTS.templatesPage);
await figma.setCurrentPageAsync(page);
const frames = page.children.filter(n => n.type === 'FRAME' && OPTS.frame.test(n.name) && [1440, 768, 375].includes(Math.round(n.width))).slice(OPTS.from, OPTS.to);
const detachedSeen = [];
for (const f of frames) {
  const name = f.name.replace(/ \(draft\)$/, '') + ' @' + Math.round(f.width), phone = f.width < 500;
  // paint order: depth first, children in order, hidden layers left out
  const order = []; (function walk(n) { if (n.visible === false) return; order.push(n); if ('children' in n) for (const c of n.children) walk(c); })(f);
  const idx = new Map(order.map((n, i) => [n, i]));
  const clipped = (n, x, y) => { for (let p = n.parent; p && p !== f.parent; p = p.parent) if (p.clipsContent && p.absoluteBoundingBox) { const b = p.absoluteBoundingBox; if (x < b.x || x > b.x + b.width || y < b.y || y > b.y + b.height) return true; } return false; };
  // the colour behind a point, from the layers painted before node i; null with a reason when a picture or gradient is there
  const backdrop = (i, x, y, self) => { let acc = [0, 0, 0, 0];
    for (let j = i - 1; j >= 0; j--) { const n = order[j]; if (n.type === 'TEXT' || (self && n !== self && self.parent && isDesc(n, self))) continue;
      const b = n.absoluteBoundingBox; if (!b || x < b.x || x > b.x + b.width || y < b.y || y > b.y + b.height || clipped(n, x, y)) continue;
      const fills = Array.isArray(n.fills) ? n.fills : []; const o = opac(n, f.parent);
      for (let k = fills.length - 1; k >= 0; k--) { const p = fills[k]; if (p.visible === false || (p.opacity === 0)) continue;
        if (p.type === 'IMAGE' || p.type === 'VIDEO') return { why: 'a photo' }; if (/^GRADIENT/.test(p.type)) return { why: 'a gradient' };
        if (p.type === 'SOLID') { const c = paintColour(p, n); acc = over(acc, c.slice(0, 3).concat(c[3] * o)); if (acc[3] >= 0.999) return { c: acc }; } } }
    return { c: over(acc, [1, 1, 1, 1]) }; };
  const isDesc = (n, anc) => { for (let x = n.parent; x; x = x.parent) if (x === anc) return true; return false; };

  // ── A. text contrast ──
  if (OPTS.parts.A) for (const t of order) { if (t.type !== 'TEXT' || !t.characters.trim() || inPicture(t, f)) continue;
    const b = t.absoluteBoundingBox; if (!b || !b.width) continue; let segs;
    try { segs = t.getStyledTextSegments(['fills', 'fontSize', 'fontWeight']); } catch (e) { continue; }
    const fs0 = segs[0].fontSize, x = b.x + Math.min(b.width / 2, 40), y = b.y + Math.min(b.height / 2, fs0 * 0.7);
    // text clipped out of view (a swipe row's cards off to the side) is not on screen, as in code: skip it
    if (clipped(t, x, y)) continue;
    const bd = backdrop(idx.get(t), x, y);
    if (!bd.c) { add(checks, name, `text over ${bd.why}: check its contrast by eye or put it on a solid plate`, label(t)); continue; }
    const done = new Set();
    for (const s of segs) { if (!s.characters.trim()) continue; const p = (s.fills || []).filter(p => p.visible !== false).slice(-1)[0]; if (!p || p.type !== 'SOLID') continue;
      const c = paintColour(p, t), fg = over(c.slice(0, 3).concat(c[3] * opac(t, f.parent)), bd.c), fs = s.fontSize, wt = s.fontWeight || 400;
      const large = fs >= 24 || (fs >= 18.66 && wt >= 700), need = large ? 3 : 4.5, r = ratio(fg, bd.c), key = hex(fg) + hex(bd.c) + fs + wt; if (done.has(key)) continue; done.add(key);
      if (r < need) { add(finds, name, `text contrast under ${need}:1 (1.4.3${large ? ', large text' : ''})`, `${hex(fg)} on ${hex(bd.c)}, ${r2(r)}:1, ${Math.round(fs)}px ${wt}: ${label(t)}`);
        const pk = `${hex(fg)} on ${hex(bd.c)} ${r2(r)}:1 needs ${need}`; pairs[pk] = (pairs[pk] || 0) + 1; } } }

  // ── B. field edges ──
  if (OPTS.parts.B) for (const n of order) { if (n.type !== 'INSTANCE' || !FIELD.test(kind(n))) continue;
    const box = [n, ...n.findAll(x => x.visible !== false && Array.isArray(x.strokes) && x.strokes.some(s => s.visible !== false) && SW(x) > 0)].filter(x => Array.isArray(x.strokes) && x.strokes.some(s => s.visible !== false) && SW(x) > 0).sort((a, b) => b.width * b.height - a.width * a.height)[0];
    const bb = n.absoluteBoundingBox, out = backdrop(idx.get(n), bb.x + 2, bb.y + bb.height / 2, n); if (!out.c) continue;
    const fillP = box && Array.isArray(box.fills) ? box.fills.filter(p => p.visible !== false && p.type === 'SOLID').slice(-1)[0] : null;
    const fill = fillP ? over(paintColour(fillP, box), out.c) : out.c;
    const sp = box ? box.strokes.filter(s => s.visible !== false && s.type === 'SOLID').slice(-1)[0] : null, edge = sp ? over(paintColour(sp, box), out.c) : fill;
    const best = Math.max(ratio(fill, out.c), sp ? ratio(edge, out.c) : 0, sp ? ratio(edge, fill) : 0);
    if (best < 3) add(finds, name, 'field edge under 3:1: neither its border nor its fill stands out from what is around it (1.4.11)', `${label(n)}: border ${hex(edge)}, fill ${hex(fill)}, around ${hex(out.c)}, best ${r2(best)}:1`); }

  // ── C. targets ──
  if (OPTS.parts.C) {
    const tg = order.filter(n => (n.type === 'INSTANCE' && INTERACTIVE.test(kind(n)) && !inPicture(n, f)) || / \(link\)$/.test(n.name)
      || (n.type === 'TEXT' && n.parent && n.parent.parent && n.parent.parent.name === 'Columns' && /Footer/.test(kind(n.parent.parent.parent)) && n.parent.children.indexOf(n) > 0));
    // a part inside another target of the same kind counts once (a button inside a search field still counts)
    const boxes = tg.map(n => ({ n, b: n.absoluteBoundingBox })).filter(x => x.b && x.b.width && x.b.height);
    const dist = (cx, cy, b) => Math.hypot(Math.max(b.x - cx, 0, cx - (b.x + b.width)), Math.max(b.y - cy, 0, cy - (b.y + b.height)));
    for (const s of boxes) { if (s.b.width >= 24 && s.b.height >= 24) continue; const cx = s.b.x + s.b.width / 2, cy = s.b.y + s.b.height / 2;
      const clash = boxes.find(o => o !== s && !isDesc(o.n, s.n) && !isDesc(s.n, o.n) && ((o.b.width < 24 || o.b.height < 24) ? Math.hypot(cx - (o.b.x + o.b.width / 2), cy - (o.b.y + o.b.height / 2)) < 24 : dist(cx, cy, o.b) < 12));
      if (clash) add(finds, name, 'target under 24 x 24 and too close to another (2.5.8)', `${label(s.n)} ${Math.round(s.b.width)}x${Math.round(s.b.height)}, next to ${label(clash.n).slice(0, 40)}`); }
    if (phone) for (const s of boxes) if (s.n.type === 'INSTANCE' && CONTROL.test(kind(s.n)) && s.b.height < 44) add(checks, name, 'phone control under 44px tall (Apple guidance; main actions should be 44)', `${label(s.n)} ${Math.round(s.b.width)}x${Math.round(s.b.height)}`);
  }

  // ── E. detached instances ──
  if (OPTS.parts.E) for (const n of order) { if (n.type !== 'FRAME') continue;
    if (n.detachedInfo) { add(finds, name, 'detached instance: rebuild it from its component', `${n.name}${n.detachedInfo.type === 'local' ? '' : ' (library)'}`); detachedSeen.push(n.name); }
    else if (/^V5 /.test(n.name) && !inPicture(n, f)) add(checks, name, 'frame named like a component but not an instance: check it is not a detached copy', n.name); }
}

// ── D. focus states on every interactive component ──
const components = [];
if (OPTS.parts.D) {
  const surfaces = ['surface/card', 'surface/desk'].map(nm => Object.values(VARS).find(v => v.name === nm)).filter(Boolean);
  for (const pn of OPTS.componentsPages) { const pg = figma.root.children.find(p => p.name === pn); if (!pg) continue; await figma.setCurrentPageAsync(pg);
    const parts = pg.findAll(n => (n.type === 'COMPONENT_SET' || (n.type === 'COMPONENT' && n.parent.type !== 'COMPONENT_SET')) && INTERACTIVE.test(n.name));
    for (const c of parts) {
      const defs = c.type === 'COMPONENT_SET' ? c.componentPropertyDefinitions : {}, states = Object.entries(defs).filter(([k, d]) => d.type === 'VARIANT' && /^State$/i.test(k)).flatMap(([k, d]) => d.variantOptions);
      const fv = FOCUS_AS[c.name] || 'Focus', has = x => states.includes(x === 'Focus' ? fv : x);
      const missing = ['Focus', 'Hover', 'Pressed'].filter(s => !has(s) && !(s === 'Pressed' && NO_PRESSED.test(c.name)) && !(s !== 'Focus' && FOCUS_ONLY.test(c.name)));
      if (missing.includes('Focus')) { components.push(`${c.name}: no Focus state (2.4.7)${states.length ? `; State has ${states.join(', ')}` : '; no State property'}; also missing ${missing.filter(s => s !== 'Focus').join(', ') || 'nothing else'}`); continue; }
      // a Focus variant: its ring is a stroke or a spread shadow, 2px or more, 3:1 against the page surfaces
      for (const v of c.children.filter(v => new RegExp(`State=${fv}(,|$)`).test(v.name))) {
        // the ring: the first spread shadow in a layer's effects (house focus ring, note 19 s27), else a stroke; a smaller
        // white spread shadow under it is the gap, so the ring's own width is its spread less the gap's
        const spreadOf = x => Array.isArray(x.effects) ? x.effects.filter(e => e.visible !== false && e.type === 'DROP_SHADOW' && e.spread > 0) : [];
        const layers = [v, ...v.findAll(x => true)];
        const ringNode = layers.find(x => spreadOf(x).length) || layers.find(x => Array.isArray(x.strokes) && x.strokes.some(s => s.visible !== false) && SW(x) > 0);
        if (!ringNode) { components.push(`${c.name} (${v.name}): Focus state has no ring (stroke or spread shadow)`); continue; }
        const shs = spreadOf(ringNode), sh = shs[0], st = (ringNode.strokes || []).filter(s => s.visible !== false && s.type === 'SOLID').slice(-1)[0];
        const gap = sh ? Math.max(0, ...shs.slice(1).map(e => e.spread).filter(g => g < sh.spread)) : 0;
        const col = sh ? paintColour({ color: sh.color, boundVariables: sh.boundVariables }, ringNode) : st ? paintColour(st, ringNode) : null, w = sh ? sh.spread - gap : SW(ringNode);
        if (!col) continue; const res = surfaces.map(s => { const sc = s.resolveForConsumer(v).value; const bg = [sc.r, sc.g, sc.b, 1]; return [s.name, ratio(over(col, bg), bg)]; });
        const low = res.filter(([, r]) => r < 3);
        if (low.length) components.push(`${c.name} (${v.name}): focus ring under 3:1 against ${low.map(([n, r]) => `${n} ${r2(r)}:1`).join(', ')} (1.4.11)`);
        else if (w < 2) components.push(`${c.name} (${v.name}): focus ring ${w}px, under the house standard of 2px`);
        else components.push(`${c.name} (${v.name}): Focus state passes (${w}px ring, ${res.map(([n, r]) => `${r2(r)}:1 on ${n}`).join(', ')})`);
      }
      if (missing.length) components.push(`${c.name}: has Focus; also missing ${missing.join(', ')}`);
    }
  }
  await figma.setCurrentPageAsync(page);
}

// ── F. colour-blind simulation of the Brand tokens ──
const cvd = [];
if (OPTS.parts.F) {
  const M = { // Machado, Oliveira and Fernandes 2009, severity 1.0, on linear RGB (values as in the colour-science library)
    protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
    deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
    tritan: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]] };
  const enc = v => { v = Math.min(1, Math.max(0, v)); return v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055; };
  const sim = (c, m) => { const l = c.map(lin); return m.map(row => enc(row[0] * l[0] + row[1] * l[1] + row[2] * l[2])); };
  const lab = c => { const [r, g, b] = c.map(lin); let x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047, y = 0.2126 * r + 0.7152 * g + 0.0722 * b, z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
    const fn = t => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116; x = fn(x); y = fn(y); z = fn(z); return [116 * y - 16, 500 * (x - y), 200 * (y - z)]; };
  const de00 = (c1, c2) => { const [L1, a1, b1] = lab(c1), [L2, a2, b2] = lab(c2), rad = Math.PI / 180;
    const C1 = Math.hypot(a1, b1), C2 = Math.hypot(a2, b2), Cb = (C1 + C2) / 2, G = 0.5 * (1 - Math.sqrt(Math.pow(Cb, 7) / (Math.pow(Cb, 7) + Math.pow(25, 7))));
    const a1p = (1 + G) * a1, a2p = (1 + G) * a2, C1p = Math.hypot(a1p, b1), C2p = Math.hypot(a2p, b2);
    const h = (a, b) => { if (!a && !b) return 0; const v = Math.atan2(b, a) / rad; return v < 0 ? v + 360 : v; }, h1 = h(a1p, b1), h2 = h(a2p, b2);
    const dL = L2 - L1, dC = C2p - C1p; let dh = 0; if (C1p * C2p) { dh = h2 - h1; if (dh > 180) dh -= 360; else if (dh < -180) dh += 360; }
    const dH = 2 * Math.sqrt(C1p * C2p) * Math.sin(dh * rad / 2), Lb = (L1 + L2) / 2, Cbp = (C1p + C2p) / 2;
    let hb = h1 + h2; if (C1p * C2p) { if (Math.abs(h1 - h2) > 180) hb += h1 + h2 < 360 ? 360 : -360; hb /= 2; }
    const T = 1 - 0.17 * Math.cos((hb - 30) * rad) + 0.24 * Math.cos(2 * hb * rad) + 0.32 * Math.cos((3 * hb + 6) * rad) - 0.2 * Math.cos((4 * hb - 63) * rad);
    const dT = 30 * Math.exp(-Math.pow((hb - 275) / 25, 2)), RC = 2 * Math.sqrt(Math.pow(Cbp, 7) / (Math.pow(Cbp, 7) + Math.pow(25, 7)));
    const SL = 1 + 0.015 * Math.pow(Lb - 50, 2) / Math.sqrt(20 + Math.pow(Lb - 50, 2)), SC = 1 + 0.045 * Cbp, SH = 1 + 0.015 * Cbp * T, RT = -Math.sin(2 * dT * rad) * RC;
    return Math.sqrt(Math.pow(dL / SL, 2) + Math.pow(dC / SC, 2) + Math.pow(dH / SH, 2) + RT * (dC / SC) * (dH / SH)); };
  const cols = await figma.variables.getLocalVariableCollectionsAsync(), brand = cols.find(c => c.name === 'Brand'), colour = cols.find(c => c.name === 'Colour');
  const val = (coll, nm, modeId) => { const v = Object.values(VARS).find(x => x.name === nm && x.variableCollectionId === coll.id); if (!v) return null; let x = v.valuesByMode[modeId || coll.defaultModeId];
    for (let k = 0; x && x.type === 'VARIABLE_ALIAS' && k < 5; k++) { const a = VARS[x.id]; x = a ? a.valuesByMode[Object.keys(a.valuesByMode)[0]] : null; } return x && 'r' in x ? [x.r, x.g, x.b] : null; };
  const groups = [];
  // the businesses' brand colours side by side (company cards, group footer); the demo theme is left out
  groups.push(['brand colours of the businesses, side by side', brand.modes.filter(m => !/demo/i.test(m.name)).map(m => [m.name, val(brand, 'brand/base', m.modeId)])]);
  groups.push(['status dots and status words', ['tone/ok/dot', 'tone/attention/dot', 'tone/party/dot', 'tone/neutral/dot', 'tone/info/text', 'tone/problem/text'].map(n => [n, val(colour, n)])]);
  groups.push(['admin label colours', Object.values(VARS).filter(v => /^mark\/[a-z]+\/bar$/.test(v.name)).map(v => [v.name, val(colour, v.name)])]);
  for (const m of brand.modes.filter(m => !/demo/i.test(m.name))) groups.push([`${m.name}: brand words beside body text`, [['brand/base', val(brand, 'brand/base', m.modeId)], ['brand/accent', val(brand, 'brand/accent', m.modeId)], ['text/primary', val(colour, 'text/primary')], ['text/secondary', val(colour, 'text/secondary')]], true]);
  for (const [g, list, textOnly] of groups) { const L = list.filter(x => x[1]);
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const [na, a] = L[i], [nb, b] = L[j];
      if (textOnly && /^text/.test(na) === /^text/.test(nb)) continue; if (hex(a) === hex(b)) continue;
      const normal = de00(a, b); const hard = Object.entries(M).map(([k, m]) => [k, de00(sim(a, m), sim(b, m))]).filter(([, d]) => d < 10);
      if (hard.length) cvd.push(`${g}: ${na} ${hex(a)} and ${nb} ${hex(b)} are hard to tell apart for ${hard.map(([k, d]) => `${k} (distance ${d.toFixed(1)})`).join(', ')}; normal vision ${normal.toFixed(1)}${normal < 10 ? ' (close for everyone)' : ''}`); } }
}

const out = {}; for (const f of new Set([...Object.keys(finds), ...Object.keys(checks)])) out[f] = { finds: (finds[f] || []).map(say), checks: (checks[f] || []).map(say) };
return { checked: frames.length, frames: out, components, cvd, pairs };

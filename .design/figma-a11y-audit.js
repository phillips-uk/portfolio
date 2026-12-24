// figma-a11y-audit.js (v1.10, 23 Dec 2026: a coverage block per frame, so a review's hard-gate count comes from the check; the
// file-wide parts D, F, G and H moved to figma-a11y-file-audit.js so each file stays well under use_figma's 50,000 characters
// (K3 first run); v1.9: part F tests the chart colours; v1.8: part W, the wireframe gate; v1.7: part H; v1.6: part D follows
// the K4 states table, part G; v1.5 to v1.1: Phase 3 parts and ring rules): the accessibility half of the Figma check, page
// parts (Design Brain action plan, Phase 2 step K2; Lewis, 23 Dec 2026: "start Phase 2"). The code twin is scripts/lib/a11y-check.cjs, called by
// scripts/check-v5-system.cjs: same rules, same thresholds, same words, so Figma and code report the same findings.
// READ ONLY: it changes nothing in the file (no writes, no plugin data, no page or selection changes it keeps).
// Claude runs this file's contents with use_figma on the group file (7YVrt8qdoW6C1K0arY6aXI). Site-neutral: copy it
// unchanged to every site repo and change only the OPTS block below (that site's templates page and frame names).
// It is long-running on a full templates page, so OPTS.from and OPTS.to run the draft frames in batches.
//
// What it measures on each draft frame (formulas: VAULT/00_Design Brain/26 Design tools and plugins.md section 5; 08 Accessibility checklist):
//   A. Text contrast (WCAG 1.4.3): every visible text in the draft frames. Its fill (bound variables resolved in the
//      frame's own mode) over the layers beneath it in paint order, opacity composited. Relative luminance from linear
//      sRGB; ratio (L1 + 0.05) / (L2 + 0.05). 4.5:1, or 3:1 for large text (24px, or 18.67px at weight 700 or more). No
//      rounding: 4.49 fails. Text over an image or gradient fill is listed to check by eye, never guessed. Text inside drawn
//      pictures (Picture ·, Screenshot ·, Device, Screen ·, Sketch ·) is part of the picture and skipped, as in code.
//   B. Field edges (1.4.11): V5 Field, Select, Text area and Search field: the border or the fill is 3:1 against what is
//      around it.
//   C. Targets (2.5.8): every interactive instance and link at least 24 x 24, or spaced so a 24px circle on it touches no
//      other target. On 375 frames, controls under 44px tall are listed to check (Apple).
//   W. Wireframe gate (v1.8, 23 Dec 2026, design action plan W2): a frame's mode is read from the Brand variable
//      wireframe/show-placeholder. In any mode, a "WF · " annotation part (marker, note, flow arrow) inside a page frame
//      fails: it belongs on the Notes layer beside the frame. In a business mode, any V5 Picture placeholder or V5 Text
//      placeholder bar that still shows fails, a V5 Picture placeholder used on its own (not inside a picture part) fails,
//      a V5 Text placeholder whose Text still starts with "<" fails, and any visible text still in angle brackets
//      ("<What the page does>") fails. A frame in the Wireframe mode is listed as a check: a wireframe, not a final design.
//   E. Detached instances: frames with detachedInfo, and frames named like a component ("V5 ...") that are not instances.
// File-wide parts (D focus states, F colour-blind tokens, G text in every variant, H component build): figma-a11y-file-audit.js.
// Coverage (v1.10), per frame: visibleNodes (layers walked, hidden ones left out), texts (with words), measured (part A
//   worked out a ratio), inPicture (part of a drawn picture, not measured), clipped (cut out of view), overPhotoOrGradient
//   (listed to check by eye), noBox (no size to measure), targets (part C), unaccounted (texts in none of those; always 0).
//   measured is null when part A is off, and then overPhotoOrGradient and unaccounted stay 0.
// Findings are words, never colours. "finding" fails the rule; "check" means a person looks.
// Returns { checked, frames: { "name @width": { finds, checks, coverage } }, total (coverage summed), pairs }.
const OPTS = {
  templatesPage: '05 Templates · Phillips.',        // the site's draft frames (phillips-uk.com copy, v1.10 24 Dec 2026: only OPTS changed)
  frame: /^PX .*\(draft\)$/,                         // the pattern .design/figma-audit.js uses (PREFIX 'PX')
  from: 0, to: 999,                                  // run the frames in batches if a run times out
  parts: { A: true, B: true, C: true, E: true, W: true },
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
// does a layer paint at this point? Its box, less the hole of a ring (an ellipse with an inner radius, as in chart rings)
const paintsAt = (n, x, y) => { const b = n.absoluteBoundingBox; if (!b || x < b.x || x > b.x + b.width || y < b.y || y > b.y + b.height) return false;
  if (n.type === 'ELLIPSE' && n.arcData) { const d = Math.hypot((x - b.x - b.width / 2) / (b.width / 2), (y - b.y - b.height / 2) / (b.height / 2)); if (d > 1 || d < (n.arcData.innerRadius || 0)) return false; }
  return true; };
const kind = n => n && n.type === 'INSTANCE' && n.mainComponent ? (n.mainComponent.parent && n.mainComponent.parent.type === 'COMPONENT_SET' ? n.mainComponent.parent.name : n.mainComponent.name) : (n ? n.name : '');
const PICTURE = /^(Picture|Screenshot|Illustration|Diagram|Chart|Screen|Sketch) · |^Device( · |$)|^Sketch · /;
const inPicture = (n, stop) => { for (let x = n; x && x !== stop; x = x.parent) if (PICTURE.test(x.name) || PICTURE.test(kind(x))) return true; return false; };
const label = n => { const t = n.type === 'TEXT' ? n : (n.findOne ? n.findOne(x => x.type === 'TEXT' && x.visible !== false) : null); const words = t ? `"${t.characters.replace(/\s+/g, ' ').trim().slice(0, 28)}"` : ''; return n.type === 'TEXT' ? `text ${words} in ${n.parent ? (kind(n.parent) || n.parent.name).slice(0, 30) : ''}` : `${kind(n) || n.name}${words ? ' ' + words : ''}`; };
// ── interactive parts: the component names that are links, buttons or controls ──
const INTERACTIVE = /^(V5 (Button|Show more|Link chip|Search field|Question row|Region row|Numbered step|Field|Select|Text area|Choice card|Checkbox row|Upload zone|Audience switch|Footer directory|Back to top|Tool fold|Listing row|Arrow link|Breadcrumb|Nearby card|Town card|Guide row|Case card|Job card|Google sign-in button|Radio|Answer row|Error summary|Date input|Calendar day|Calendar nav|Time slot|Segment|Combobox|Combobox option|Toggle|Skip link|Info button|Copy link)|Logo)$/;
// Rows that only hold controls (V5 Report feedback, V5 Header · Phone audience row) are not targets themselves: their nested
// V5 Button and V5 Audience switch are (Phase 3 F1 session, 23 Dec 2026).
// stroke weight, also when it is mixed (a bottom-only border)
const SW = x => typeof x.strokeWeight === 'number' ? x.strokeWeight : Math.max(x.strokeTopWeight || 0, x.strokeBottomWeight || 0, x.strokeLeftWeight || 0, x.strokeRightWeight || 0);
const CONTROL = /^V5 (Toggle|Info button|Copy link|Radio|Date input|Calendar day|Calendar nav|Time slot|Segment|Combobox|Combobox option|Button|Search field|Field|Select|Text area|Choice card|Checkbox row|Question row|Show more|Footer directory|Upload zone|Google sign-in button|Region row|Numbered step|Tool fold)$/;
const FIELD = /^V5 (Field|Select|Text area|Search field|Date input|Combobox)$/;

const page = figma.root.children.find(p => p.name === OPTS.templatesPage);
await figma.setCurrentPageAsync(page);
const frames = page.children.filter(n => n.type === 'FRAME' && OPTS.frame.test(n.name) && [1440, 768, 375].includes(Math.round(n.width))).slice(OPTS.from, OPTS.to);
const detachedSeen = [], coverage = {};
for (const f of frames) {
  const name = f.name.replace(/ \(draft\)$/, '') + ' @' + Math.round(f.width), phone = f.width < 500;
  // paint order: depth first, children in order, hidden layers left out
  const order = []; (function walk(n) { if (n.visible === false) return; order.push(n); if ('children' in n) for (const c of n.children) walk(c); })(f);
  const idx = new Map(order.map((n, i) => [n, i]));
  const clipped = (n, x, y) => { for (let p = n.parent; p && p !== f.parent; p = p.parent) if (p.clipsContent && p.absoluteBoundingBox) { const b = p.absoluteBoundingBox; if (x < b.x || x > b.x + b.width || y < b.y || y > b.y + b.height) return true; } return false; };
  // the colour behind a point, from the layers painted before node i; null with a reason when a picture or gradient is there
  const backdrop = (i, x, y, self) => { let acc = [0, 0, 0, 0];
    for (let j = i - 1; j >= 0; j--) { const n = order[j]; if (n.type === 'TEXT' || (self && n !== self && self.parent && isDesc(n, self))) continue;
      if (!paintsAt(n, x, y) || clipped(n, x, y)) continue;
      const fills = Array.isArray(n.fills) ? n.fills : []; const o = opac(n, f.parent);
      for (let k = fills.length - 1; k >= 0; k--) { const p = fills[k]; if (p.visible === false || (p.opacity === 0)) continue;
        if (p.type === 'IMAGE' || p.type === 'VIDEO') return { why: 'a photo' }; if (/^GRADIENT/.test(p.type)) return { why: 'a gradient' };
        if (p.type === 'SOLID') { const c = paintColour(p, n); acc = over(acc, c.slice(0, 3).concat(c[3] * o)); if (acc[3] >= 0.999) return { c: acc }; } } }
    return { c: over(acc, [1, 1, 1, 1]) }; };
  const isDesc = (n, anc) => { for (let x = n.parent; x; x = x.parent) if (x === anc) return true; return false; };

  // ── coverage and A. text contrast ──
  const cov = { visibleNodes: order.length, texts: 0, measured: OPTS.parts.A ? 0 : null, inPicture: 0, clipped: 0, overPhotoOrGradient: 0, noBox: 0, targets: 0, unaccounted: 0 };
  for (const t of order) { if (t.type !== 'TEXT' || !t.characters.trim()) continue; cov.texts++;
    if (inPicture(t, f)) { cov.inPicture++; continue; }
    const b = t.absoluteBoundingBox; if (!b || !b.width) { cov.noBox++; continue; } let segs;
    try { segs = t.getStyledTextSegments(['fills', 'fontSize', 'fontWeight']); } catch (e) { cov.noBox++; continue; }
    const fs0 = segs[0].fontSize, x = b.x + Math.min(b.width / 2, 40), y = b.y + Math.min(b.height / 2, fs0 * 0.7);
    // text clipped out of view (a swipe row's cards off to the side) is not on screen, as in code: skip it
    if (clipped(t, x, y)) { cov.clipped++; continue; }
    if (!OPTS.parts.A) continue;
    const bd = backdrop(idx.get(t), x, y);
    if (!bd.c) { cov.overPhotoOrGradient++; add(checks, name, `text over ${bd.why}: check its contrast by eye or put it on a solid plate`, label(t)); continue; }
    cov.measured++;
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
    const boxes = tg.map(n => ({ n, b: n.absoluteBoundingBox })).filter(x => x.b && x.b.width && x.b.height); cov.targets = boxes.length;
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

  // ── W. wireframe gate ──
  if (OPTS.parts.W) { const sp = Object.values(VARS).find(v => v.name === 'wireframe/show-placeholder');
    let wf = false; if (sp) { try { wf = sp.resolveForConsumer(f).value === true; } catch (e) {} }
    // hidden instance children count here (a placeholder hidden by its mode is still a placeholder); restored below
    const skip = figma.skipInvisibleInstanceChildren; figma.skipInvisibleInstanceChildren = false;
    const all = f.findAll(() => true);
    for (const n of all) if (/^WF · /.test(kind(n)) || (n.type !== 'INSTANCE' && /^WF · /.test(n.name))) { let top = n; for (let x = n.parent; x && x !== f; x = x.parent) if (/^WF · /.test(kind(x)) || /^WF · /.test(x.name)) top = x; if (top === n) add(finds, name, 'wireframe annotation inside the page frame: move it to the Notes layer beside the frame', kind(n) || n.name); }
    if (wf) add(checks, name, 'frame is in the Wireframe mode: a wireframe, not a final design', 'switch the frame to the business\'s Brand mode before it ships');
    else {
      for (const n of order) {
        if (n.type === 'INSTANCE' && kind(n) === 'V5 Picture placeholder') add(finds, name, 'picture placeholder showing in a business mode: put the real picture in', label(n));
        if (n.name === 'Bars' && n.parent && n.parent.type === 'INSTANCE' && kind(n.parent) === 'V5 Text placeholder') add(finds, name, 'text placeholder bars showing in a business mode', label(n.parent));
        if (n.type === 'TEXT' && /^\s*<[^>]+>/.test(n.characters) && !inPicture(n, f)) add(finds, name, 'placeholder text left in a business mode: Copy Desk words go in', `"${n.characters.slice(0, 40)}"`); }
      for (const n of all) if (n.type === 'INSTANCE' && kind(n) === 'V5 Picture placeholder' && !(n.parent && n.parent.type === 'INSTANCE' && /^V5 (Hero photo|Split picture|Panel screenshot|Card screenshot)$/.test(kind(n.parent)))) add(finds, name, 'picture placeholder used on its own in a business mode: it is hidden there and leaves a gap; use the picture part', n.name);
    }
    figma.skipInvisibleInstanceChildren = skip; }
  if (OPTS.parts.A) cov.unaccounted = cov.texts - cov.measured - cov.inPicture - cov.clipped - cov.overPhotoOrGradient - cov.noBox;
  coverage[name] = cov;
}

const out = {}; for (const f of Object.keys(coverage)) out[f] = { finds: (finds[f] || []).map(say), checks: (checks[f] || []).map(say), coverage: coverage[f] };
const total = {}; for (const c of Object.values(coverage)) for (const [k, v] of Object.entries(c)) total[k] = v === null ? null : (total[k] || 0) + v;
return { checked: frames.length, frames: out, total, pairs };

// figma-a11y-audit.js (v1.9, 23 Dec 2026: part F also tests the chart colours, chart/1 to chart/5, in every brand (Phase 5 A2); v1.8: new part W, the wireframe gate (design action plan W2); v1.7: new part H, property links lost in a variant and sets cut off by their frame, from the Phase 3 F6 checks; v1.6: part D follows the K4 states table (every interactive part on every page it names, with the table's own missing states), new part G measures text in every component variant in each Brand mode; v1.5: Phase 3 F4 Toggle, Skip link, Info button and Copy link (the skip link's Hidden is its Default, which part D does not ask for); v1.4: Phase 3 F3 booking and choice parts, with Open and Active as the combobox's focus states; v1.3: text clipped out of view is skipped, from Search Desk; v1.2: V5 Radio, Answer row and Error summary added from Phase 3 F2; v1.1: mixed stroke weights, ring read as first spread shadow less its white gap, control-only rows and Pressed on text boxes left out, from the Phase 3 F1 session): the accessibility half of the Figma check (Design Brain action plan, Phase 2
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
//   D. Focus states (2.4.7, 1.4.11): every interactive part named in the K4 states table (page 03 Components · States table,
//      on every page the table names), plus INTERACTIVE, has a State property with a Focus value where its kind needs one
//      (the table's Kinds line); a Focus variant's ring is at least 3:1 against the page surfaces and (house standard, note 19
//      s27) 2px. The table's own missing states are passed on, less any the part now has.
//   G. Text inside the parts (1.4.3): every variant of every component on the component, dashboard and admin pages, its
//      text against what is painted under it inside the variant, once in each Brand mode. Inactive variants are exempt; a
//      drawn picture part is listed to check by eye. Slow: run it in batches with gFrom and gTo (about 120 sets a call).
//   H. Component build (not a WCAG rule): on the same pages as G, (1) a layer linked to a component property (text,
//      shown, swap) in one variant and present at the same path in another variant without the link: on a page it shows
//      the template's words or icon, not the page's own; (2) a component set that runs past a frame that clips it, so some
//      variants can't be seen. Both are checks, not findings: a variant built differently on purpose (Selected=Yes,
//      Open=Yes, a table's Type=Head) shows up too, so a person looks.
//   W. Wireframe gate (v1.8, 23 Dec 2026, design action plan W2): a frame's mode is read from the Brand variable
//      wireframe/show-placeholder. In any mode, a "WF · " annotation part (marker, note, flow arrow) inside a page frame
//      fails: it belongs on the Notes layer beside the frame. In a business mode, any V5 Picture placeholder or V5 Text
//      placeholder bar that still shows fails, a V5 Picture placeholder used on its own (not inside a picture part) fails,
//      a V5 Text placeholder whose Text still starts with "<" fails, and any visible text still in angle brackets
//      ("<What the page does>") fails. A frame in the Wireframe mode is listed as a check: a wireframe, not a final design.
//   E. Detached instances: frames with detachedInfo, and frames named like a component ("V5 ...") that are not instances.
//   F. Colour-blind simulation of the Brand tokens: Machado, Oliveira and Fernandes (2009) matrices at full severity for
//      protan, deutan and tritan, applied to linear RGB; pairs that are told apart by colour (the businesses' brand colours
//      side by side, status dots, admin label colours, brand words beside body text) and fall under a CIEDE2000 distance
//      of 10 are listed as hard to tell apart.
// Findings are words, never colours. "finding" fails the rule; "check" means a person looks.
// Returns { checked, frames: { "name @width": { finds, checks } }, components, parts (G), build (H), cvd, pairs }.
const OPTS = {
  templatesPage: '05 Templates · Phillips.',       // the site's draft frames (phillips-uk.com copy, v1.9 23 Dec 2026: only OPTS changed)
  frame: /^PX .*\(draft\)$/,                       // the pattern .design/figma-audit.js uses (PREFIX 'PX')
  componentsPages: ['03 Components', '04 Sections'], // where the website's parts live (dashboards and admin: later, own run)
  statesTable: '03 Components · States table',       // K4: its "interactive" rows are the parts part D checks (v1.6)
  from: 0, to: 999,                                  // run the frames in batches if a run times out
  gFrom: 0, gTo: 9999,                               // part G: run the component sets in batches if a run times out
  parts: { A: true, B: true, C: true, D: false, E: true, F: false, G: false, H: false, W: true }, // D, F, G, H: one set for the whole file, checked from Before You Pay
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
const FOCUS_AS = { 'V5 Combobox': 'Open', 'V5 Combobox option': 'Active', 'V5 Dash table row': 'Row focus' };
// Rows whose states live on a Type axis (Type=Hover, Type=Selected, Type=Focus: admin and dashboard table rows) count too.
const STATE_AXIS = /^(State|Type)$/i;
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
      if (!paintsAt(n, x, y) || clipped(n, x, y)) continue;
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
}

// ── D. focus states on every interactive component ──
const components = [];
// The K4 states table: each row "Row · <part>" in a section named "... · interactive" is a part a person uses; its Meta line
// names the page the part lives on and its "Missing list" says which of that kind's states are not drawn yet. Read it so
// part D follows the table (every interactive part, on every page) instead of a hand-kept list. Composite and content-only
// sections are left out. If the page is missing, part D falls back to INTERACTIVE on componentsPages. Inactive variants (disabled,
// not available, locked) and a skip link's Hidden state are exempt from contrast in part G.
// The table's "Kinds" line ("Button: default, hover, focus, ...") says which kinds need a Focus state: composites (states in
// their parts), toasts, save lines, question groups and character counts do not.
const TABLE = new Map(), KINDS = [];
if ((OPTS.parts.D || OPTS.parts.G || OPTS.parts.H) && OPTS.statesTable) { const tp = figma.root.children.find(p => p.name === OPTS.statesTable);
  if (tp) { await figma.setCurrentPageAsync(tp); const pageNames = figma.root.children.map(p => p.name);
    const kt = tp.findOne(t => t.type === 'TEXT' && t.name === 'Kinds');
    if (kt) for (const sen of kt.characters.split(/\.\s+/)) { const m = sen.match(/^([^:]+):\s*(.+)$/); if (m && !/^States each/.test(m[1])) KINDS.push([m[1].toLowerCase(), m[2].toLowerCase()]); }
    for (const sec of tp.findAll(n => n.type === 'FRAME' && /^Section · .* · interactive$/.test(n.name)))
      for (const row of sec.findAll(n => n.type === 'FRAME' && /^Row · /.test(n.name))) {
        const meta = row.findOne(t => t.type === 'TEXT' && t.name === 'Meta'), miss = row.findOne(t => t.type === 'TEXT' && t.name === 'Missing list');
        const bits = meta ? meta.characters.split(' · ') : [], kd = (bits[0] || '').toLowerCase(), k = KINDS.find(([n]) => n.startsWith(kd)) || KINDS.find(([n]) => n.split(/ \(/)[0] === kd.split(/ \(/)[0]);
        TABLE.set(row.name.replace(/^Row · /, ''), { page: bits.find(x => pageNames.includes(x)) || null, missing: miss ? miss.characters.trim() : '',
          // needs a Focus state: its kind's list says focus; a composite never; a kind the line does not name, only if INTERACTIVE does
          focus: /^composite/.test(kd) ? false : k ? /\bfocus\b/.test(k[1]) : null }); } } }
if (OPTS.parts.D) {
  const surfaces = ['surface/card', 'surface/desk'].map(nm => Object.values(VARS).find(v => v.name === nm)).filter(Boolean);
  const isPart = n => INTERACTIVE.test(n.name) || TABLE.has(n.name);
  const dPages = [...new Set([...OPTS.componentsPages, ...[...TABLE.values()].map(t => t.page).filter(Boolean)])], seen = new Set();
  for (const pn of dPages) { const pg = figma.root.children.find(p => p.name === pn); if (!pg) continue; await figma.setCurrentPageAsync(pg);
    const parts = pg.findAll(n => (n.type === 'COMPONENT_SET' || (n.type === 'COMPONENT' && n.parent.type !== 'COMPONENT_SET')) && isPart(n));
    for (const c of parts) { seen.add(c.name);
      const defs = c.type === 'COMPONENT_SET' ? c.componentPropertyDefinitions : {}, states = Object.entries(defs).filter(([k, d]) => d.type === 'VARIANT' && STATE_AXIS.test(k)).flatMap(([k, d]) => d.variantOptions);
      const fv = FOCUS_AS[c.name] || 'Focus', has = x => states.includes(x === 'Focus' ? fv : x), row = TABLE.get(c.name);
      // other states: the table's own list where the part has a row (it knows each kind's states), else Hover and Pressed
      const missing = (row ? [] : ['Hover', 'Pressed'].filter(s => !has(s) && !(s === 'Pressed' && NO_PRESSED.test(c.name)) && !FOCUS_ONLY.test(c.name)));
      const needsFocus = row && row.focus !== null ? row.focus : INTERACTIVE.test(c.name);
      if (!needsFocus && !has('Focus')) { if (row && /^Missing/i.test(row.missing)) components.push(`${c.name}: no Focus state needed for its kind; states table: ${row.missing.replace(/^Missing:?\s*/i, '')}`); continue; }
      if (!has('Focus')) missing.unshift('Focus');
      // the table's missing states, less any the part now has (the table is rebuilt after each Phase 3 group, so it can lag)
      const allOpts = new Set(Object.values(defs).filter(d => d.type === 'VARIANT').flatMap(d => d.variantOptions.map(o => o.toLowerCase())));
      const tm = row && /^Missing/i.test(row.missing) ? row.missing.replace(/^Missing:?\s*/i, '').split(/,\s*/).filter(x => !allOpts.has(x.trim().toLowerCase()) && !(x.trim() === 'focus' && has('Focus'))) : [];
      if (tm.length) missing.push(`states table: ${tm.join(', ')}`);
      if (missing.includes('Focus')) { components.push(`${c.name}: no Focus state (2.4.7)${states.length ? `; State has ${states.join(', ')}` : '; no State property'}; also missing ${missing.filter(s => s !== 'Focus').join(', ') || 'nothing else'}`); continue; }
      // a Focus variant: its ring is a stroke or a spread shadow, 2px or more, 3:1 against the page surfaces
      for (const v of c.children.filter(v => new RegExp(`(^|, )(State|Type)=${fv}(,|$)`).test(v.name))) {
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
  for (const [nm, t] of TABLE) if (!seen.has(nm)) components.push(`${nm}: in the states table but not found as a component on ${t.page || 'any page it names'}: check its name`);
  await figma.setCurrentPageAsync(page);
}

// ── G. text inside the parts, in every Brand mode (v1.6) ──
// Part A measures the draft frames, which show each part in one state and one brand. G walks every variant of every component
// on the component pages, and measures its text against what is painted under it inside the variant, once for each Brand mode
// (demo left out): hover and pressed layers on brand-wash fills only show up here. A layer that pins its own Brand mode keeps
// it. Where the variant is see-through, the text is measured over both page surfaces and the worse counts.
const gfinds = {};
if (OPTS.parts.G) {
  const cols = await figma.variables.getLocalVariableCollectionsAsync(), COLL = {}; for (const c of cols) COLL[c.id] = c;
  const brand = cols.find(c => c.name === 'Brand'), modes = brand ? brand.modes.filter(m => !/demo/i.test(m.name)) : [];
  // a variable's colour with the given modes, aliases followed (into other collections, in their own mode)
  const resolveIn = (id, mm, k = 0) => { const v = VARS[id]; if (!v || k > 8) return null; const coll = COLL[v.variableCollectionId];
    const x = v.valuesByMode[mm[v.variableCollectionId] || (coll && coll.defaultModeId)] ?? v.valuesByMode[Object.keys(v.valuesByMode)[0]];
    if (x && x.type === 'VARIABLE_ALIAS') return resolveIn(x.id, mm, k + 1); return x && typeof x === 'object' && 'r' in x ? x : null; };
  const modesFor = (n, top, modeId) => { const mm = Object.assign({}, n.resolvedVariableModes || {});
    let pinned = false; for (let x = n; x && x !== top.parent; x = x.parent) if (x.explicitVariableModes && brand && x.explicitVariableModes[brand.id] && x !== top) { pinned = true; break; }
    if (brand && !pinned) mm[brand.id] = modeId; return mm; };
  const colourIn = (p, n, top, modeId) => { let c = p.color; const b = p.boundVariables && p.boundVariables.color;
    if (b) { const r = resolveIn(b.id, modesFor(n, top, modeId)); if (r) c = r; }
    return [c.r, c.g, c.b, (c.a === undefined ? 1 : c.a) * (p.opacity === undefined ? 1 : p.opacity)]; };
  const surf = ['surface/card', 'surface/desk'].map(nm => Object.values(VARS).find(v => v.name === nm)).filter(Boolean);
  const gPages = [...new Set([...OPTS.componentsPages, ...[...TABLE.values()].map(t => t.page).filter(Boolean), '08 Dashboard parts', '15 Admin parts'])];
  const sets = [];
  for (const pn of gPages) { const pg = figma.root.children.find(p => p.name === pn); if (!pg) continue; await figma.setCurrentPageAsync(pg);
    for (const c of pg.findAll(n => n.type === 'COMPONENT_SET' || (n.type === 'COMPONENT' && n.parent.type !== 'COMPONENT_SET'))) sets.push(c); }
  for (const c of sets.slice(OPTS.gFrom, OPTS.gTo)) {
    for (const v of c.type === 'COMPONENT_SET' ? c.children : [c]) { if (v.type !== 'COMPONENT') continue;
      // inactive controls are exempt from 1.4.3 (disabled, a day or slot not available, a locked switch); a skip link's Hidden
      // state is off screen until it is focused
      if (/=[^,]*\b(Disabled|Not available|Locked|Hidden)(,|$)/i.test(v.name)) continue;
      const order = []; (function walk(n) { if (n.visible === false) return; order.push(n); if ('children' in n) for (const k of n.children) walk(k); })(v);
      const clippedG = (n, x, y) => { for (let q = n.parent; q && q !== v.parent; q = q.parent) if (q.clipsContent && q.absoluteBoundingBox) { const b = q.absoluteBoundingBox; if (x < b.x || x > b.x + b.width || y < b.y || y > b.y + b.height) return true; } return false; };
      order.forEach((t, i) => { if (t.type !== 'TEXT' || !t.characters.trim() || inPicture(t, v)) return;
        const b = t.absoluteBoundingBox; if (!b || !b.width) return; let segs; try { segs = t.getStyledTextSegments(['fills', 'fontSize', 'fontWeight']); } catch (e) { return; }
        const x = b.x + Math.min(b.width / 2, 40), y = b.y + Math.min(b.height / 2, segs[0].fontSize * 0.7); if (clippedG(t, x, y)) return;
        for (const m of modes.length ? modes : [{ name: 'default', modeId: null }]) {
          let acc = [0, 0, 0, 0], why = null;
          for (let j = i - 1; j >= 0 && acc[3] < 0.999 && !why; j--) { const n = order[j]; if (n.type === 'TEXT') continue;
            if (!paintsAt(n, x, y) || clippedG(n, x, y)) continue;
            const fills = Array.isArray(n.fills) ? n.fills : [], o = opac(n, v.parent);
            for (let k = fills.length - 1; k >= 0 && acc[3] < 0.999; k--) { const p = fills[k]; if (p.visible === false || p.opacity === 0) continue;
              if (p.type === 'IMAGE' || p.type === 'VIDEO' || /^GRADIENT/.test(p.type)) { why = 1; break; }
              if (p.type === 'SOLID') { const cc = colourIn(p, n, v, m.modeId); acc = over(acc, cc.slice(0, 3).concat(cc[3] * o)); } } }
          if (why) continue;
          const bases = acc[3] >= 0.999 ? [acc] : surf.map(sv => { const sc = resolveIn(sv.id, modesFor(v, v, m.modeId)) || { r: 1, g: 1, b: 1 }; return over(acc, [sc.r, sc.g, sc.b, 1]); });
          for (const sg of segs) { if (!sg.characters.trim()) continue; const p = (sg.fills || []).filter(p => p.visible !== false).slice(-1)[0]; if (!p || p.type !== 'SOLID') continue;
            const fc = colourIn(p, t, v, m.modeId), fs = sg.fontSize, wt = sg.fontWeight || 400, large = fs >= 24 || (fs >= 18.66 && wt >= 700), need = large ? 3 : 4.5;
            let worst = null; for (const bg of bases) { const fg = over(fc.slice(0, 3).concat(fc[3] * opac(t, v.parent)), bg), r = ratio(fg, bg); if (!worst || r < worst.r) worst = { r, fg, bg }; }
            // a part that is itself a drawn picture ("V5 Tool picture") is listed to check by eye, as part A treats pictures
            if (worst.r < need) { const key = /picture/i.test(c.name) ? `${c.name}: check by eye, text under ${need}:1 inside a drawn picture` : `${c.name}: text under ${need}:1 in a variant (1.4.3${large ? ', large text' : ''})`;
              const g = gfinds[key] = gfinds[key] || {}; const item = `${hex(worst.fg)} on ${hex(worst.bg)} ${r2(worst.r)}:1, ${Math.round(fs)}px ${wt}, "${t.characters.replace(/\s+/g, ' ').trim().slice(0, 24)}" in ${v.name}`;
              (g[item] = g[item] || new Set()).add(m.name); } } } }); } }
  await figma.setCurrentPageAsync(page);
}
// ── H. component build: property links lost in a variant, sets cut off by their frame (Phase 3 F6, 23 Dec 2026) ──
const build = { links: [], clipped: [] };
if (OPTS.parts.H) {
  const hPages = [...new Set([...OPTS.componentsPages, ...[...TABLE.values()].map(t => t.page).filter(Boolean), '08 Dashboard parts', '15 Admin parts'])];
  const pathOf = (n, root) => { const a = []; for (let x = n; x && x !== root; x = x.parent) a.unshift(x.name); return a.join('/'); };
  for (const pn of hPages) { const pg = figma.root.children.find(p => p.name === pn); if (!pg) continue; await figma.setCurrentPageAsync(pg);
    for (const c of pg.findAll(n => n.type === 'COMPONENT_SET')) {
      const byPath = new Map(), refs = new Set();
      for (const v of c.children) { const m = new Map(); byPath.set(v, m);
        for (const n of v.findAll(() => true)) { const k = pathOf(n, v); if (!m.has(k)) m.set(k, n);
          if (n.componentPropertyReferences) for (const f of Object.keys(n.componentPropertyReferences)) refs.add(k + '|' + f); } }
      let miss = 0; const ex = [];
      for (const v of c.children) for (const r of refs) { const [k, f] = r.split('|'), n = byPath.get(v).get(k);
        if (n && !(n.componentPropertyReferences && n.componentPropertyReferences[f])) { miss++; if (ex.length < 3) ex.push(`${v.name}: ${k} (${f})`); } }
      if (miss) build.links.push(`${pn} · ${c.name}: check, ${miss} layer${miss > 1 ? 's' : ''} not linked to the property the other variants use; e.g. ${ex.join('; ')}`);
      const b = c.absoluteBoundingBox;
      for (let q = c.parent; b && q && q.type !== 'PAGE'; q = q.parent) if (q.clipsContent && q.absoluteBoundingBox) { const a = q.absoluteBoundingBox;
        if (b.x < a.x - 1 || b.y < a.y - 1 || b.x + b.width > a.x + a.width + 1 || b.y + b.height > a.y + a.height + 1) { build.clipped.push(`${pn} · ${c.name}: check, runs past ${q.name}, which clips it`); break; } }
    } }
  await figma.setCurrentPageAsync(page);
}

const parts = Object.entries(gfinds).map(([k, items]) => `${k} (${Object.keys(items).length}×): ${Object.entries(items).slice(0, 4).map(([it, ms]) => `${it} [${[...ms].join(', ')}]`).join('; ')}${Object.keys(items).length > 4 ? '; ...' : ''}`);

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
  // chart colours (Phase 5 A2, 23 Dec 2026): series 1 is the brand colour, so the set is tested once per brand
  for (const m of brand.modes.filter(m => !/demo|wireframe/i.test(m.name))) groups.push([`${m.name}: chart colours, side by side`, [['chart/1 (brand/base)', val(brand, 'brand/base', m.modeId)], ...['chart/2', 'chart/3', 'chart/4', 'chart/5'].map(n => [n, val(colour, n)])]]);
  for (const m of brand.modes.filter(m => !/demo/i.test(m.name))) groups.push([`${m.name}: brand words beside body text`, [['brand/base', val(brand, 'brand/base', m.modeId)], ['brand/accent', val(brand, 'brand/accent', m.modeId)], ['text/primary', val(colour, 'text/primary')], ['text/secondary', val(colour, 'text/secondary')]], true]);
  for (const [g, list, textOnly] of groups) { const L = list.filter(x => x[1]);
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const [na, a] = L[i], [nb, b] = L[j];
      if (textOnly && /^text/.test(na) === /^text/.test(nb)) continue; if (hex(a) === hex(b)) continue;
      const normal = de00(a, b); const hard = Object.entries(M).map(([k, m]) => [k, de00(sim(a, m), sim(b, m))]).filter(([, d]) => d < 10);
      if (hard.length) cvd.push(`${g}: ${na} ${hex(a)} and ${nb} ${hex(b)} are hard to tell apart for ${hard.map(([k, d]) => `${k} (distance ${d.toFixed(1)})`).join(', ')}; normal vision ${normal.toFixed(1)}${normal < 10 ? ' (close for everyone)' : ''}`); } }
}

const out = {}; for (const f of new Set([...Object.keys(finds), ...Object.keys(checks)])) out[f] = { finds: (finds[f] || []).map(say), checks: (checks[f] || []).map(say) };
return { checked: frames.length, frames: out, components, parts, build, cvd, pairs };

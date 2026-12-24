// figma-icon-audit.js (v1.3, 24 Dec 2026: part C skips icon containers such as V5 Icon card and parts over 48 px, a false positive Search Desk found; v1.2, 23 Dec 2026: part C, icon-like parts that are not Icon / <name> instances, since the K3 first run
// found eight hand-drawn "Icon · Job · ..." pictograms this check could not see; v1.1, 23 Dec 2026: page 28 renamed on approval, old kit icons are deprecated and already drawn as Lucide; v1, Design Brain Phase 5 step A1): the Figma half of the icon rule. The code half is
// scripts/check-icons.cjs. Both read the same list, .design/icons.json (paste its "groups" names into LIST below when the
// list changes; the test in scripts/test-check-icons.cjs keeps the JSON itself honest).
// READ ONLY: it changes nothing in the file. Claude runs this file's contents with use_figma on the group file
// (7YVrt8qdoW6C1K0arY6aXI). Site-neutral: copy it unchanged to every site repo; change only OPTS.
// What it checks:
//   A. The icon page: every component set named "Icon / <name>" is on the list; it has a Size property with exactly
//      16, 20, 24 and 32; each size's Glyph has the house stroke (1.5, 1.75, 1.75, 2), round caps and joins, no fill,
//      and its stroke bound to a colour variable (icon/default on the page). A listed icon missing from the page is named.
//   B. The pages in OPTS.pages: every instance of an "Icon / <name>" component is on the list and its stroke colour is
//      a variable (icon/default, icon/muted or a Brand colour), never a hex; a vector named "Glyph" or an "Icon /" frame
//      that is not an instance is a detached icon; an instance of an old kit icon ("V5 Dash icon /", "V5 Admin icon /")
//      is listed to check (deprecated: since 23 Dec 2026 they are drawn as Lucide; swap them as frames are edited).
//   C. The pages in OPTS.pages: any other icon-like part (D3 rule: icons come from the Lucide page): an instance whose
//      layer or component name matches /icon/i, and anything drawn inside an "Icon badge" (instance, vector, group), that
//      is not an Icon / <name> instance. Listed once per component or layer name, with how many, its size and stroke, and
//      an example. The Icon badge itself and the old kit icons (part B) are left out; only the outermost such part counts.
// Findings are words. "finding" fails the rule; "check" means a person looks.
const OPTS = {
  iconPage: '28 Icons · Lucide',
  pages: ['05 Templates · Phillips.'],   // phillips-uk.com copy (24 Dec 2026): only OPTS.pages changed; run one or two at a time
};
const LIST = ['house','menu','x','chevron-down','chevron-up','chevron-left','chevron-right','arrow-left','arrow-right','chevrons-up-down','external-link','ellipsis',
  'search','plus','minus','check','pencil','trash-2','copy','download','share-2','refresh-cw','filter','arrow-up-down',
  'info','circle-help','circle-alert','circle-check','loader','lock','user','users','log-in','log-out','key-round','settings',
  'phone','mail','map-pin','globe','message-square','inbox','calendar','clock','bell','file-text','folder','paperclip','chart-column',
  'pound-sterling','credit-card','receipt-pound-sterling','shopping-bag','tag','briefcase','link','database','package',
  'undo-2','redo-2','kanban','activity','list','eye','keyboard','droplet'];
const STROKE = { 16: 1.5, 20: 1.75, 24: 1.75, 32: 2 };
const known = new Set(LIST), finds = [], checks = [];
const VARS = {}; for (const v of await figma.variables.getLocalVariablesAsync()) VARS[v.id] = v.name;
const strokeVar = n => { const s = Array.isArray(n.strokes) ? n.strokes.find(p => p.visible !== false) : null; const b = s && s.boundVariables && s.boundVariables.color; return s ? (b ? VARS[b.id] || 'a library variable' : null) : undefined; };

// ── A. the icon page ──
const ip = figma.root.children.find(p => p.name === OPTS.iconPage);
if (!ip) finds.push(`icon page "${OPTS.iconPage}" not found`);
else {
  await figma.setCurrentPageAsync(ip);
  const seen = new Set();
  for (const set of ip.findAllWithCriteria({ types: ['COMPONENT_SET', 'COMPONENT'] })) {
    if (set.type === 'COMPONENT' && set.parent && set.parent.type === 'COMPONENT_SET') continue;
    if (!/^Icon \/ /.test(set.name)) continue;
    const name = set.name.slice(7); seen.add(name);
    if (!known.has(name)) { finds.push(`Icon / ${name}: not on the icon list (.design/icons.json); add it there first`); continue; }
    if (set.type !== 'COMPONENT_SET') { finds.push(`Icon / ${name}: one component, not a set with a Size property`); continue; }
    const sizes = set.children.map(c => Number((c.name.match(/Size=(\d+)/) || [])[1])).sort((a, b) => a - b);
    if (sizes.join() !== '16,20,24,32') finds.push(`Icon / ${name}: sizes are ${sizes.join(', ')}, not 16, 20, 24, 32`);
    for (const c of set.children) {
      const s = Number((c.name.match(/Size=(\d+)/) || [])[1]), g = c.children.find(x => x.name === 'Glyph');
      if (!g) { finds.push(`Icon / ${name} ${c.name}: no Glyph layer`); continue; }
      if (Math.round(c.width) !== s || Math.round(c.height) !== s) finds.push(`Icon / ${name} ${c.name}: frame is ${Math.round(c.width)} x ${Math.round(c.height)}`);
      if (STROKE[s] && Math.abs(g.strokeWeight - STROKE[s]) > 0.01) finds.push(`Icon / ${name} ${c.name}: stroke ${g.strokeWeight}, house stroke is ${STROKE[s]}`);
      if (g.strokeCap !== 'ROUND' || g.strokeJoin !== 'ROUND') finds.push(`Icon / ${name} ${c.name}: caps and joins not round`);
      if (Array.isArray(g.fills) && g.fills.some(p => p.visible !== false)) finds.push(`Icon / ${name} ${c.name}: the Glyph has a fill`);
      const sv = strokeVar(g); if (sv !== 'icon/default') finds.push(`Icon / ${name} ${c.name}: stroke ${sv ? 'bound to ' + sv : 'is a hex value'}, should be icon/default`);
    }
  }
  for (const n of LIST) if (!seen.has(n)) finds.push(`Icon / ${n}: on the list but not drawn on the icon page`);
}

// ── B. pages that use icons ──
const KIT = /^V5 (Dash|Admin) icon \/ /;
for (const pn of OPTS.pages) {
  const pg = figma.root.children.find(p => p.name === pn); if (!pg) { finds.push(`page "${pn}" not found`); continue; }
  await figma.setCurrentPageAsync(pg);
  for (const n of pg.findAll(x => x.type === 'INSTANCE' || x.name === 'Glyph' || /^Icon \/ /.test(x.name))) {
    const mc = n.type === 'INSTANCE' ? n.mainComponent : null, owner = mc ? (mc.parent && mc.parent.type === 'COMPONENT_SET' ? mc.parent : mc) : null;
    if (owner && /^Icon \/ /.test(owner.name)) {
      const name = owner.name.slice(7);
      if (!known.has(name)) finds.push(`${pn}: icon "${name}" is not on the icon list`);
      const g = n.findOne(x => x.name === 'Glyph'); const sv = g ? strokeVar(g) : undefined;
      if (g && !sv) finds.push(`${pn}: Icon / ${name} in ${n.parent ? n.parent.name : ''} has a hex stroke; use icon/default, icon/muted or a Brand colour`);
    } else if (owner && KIT.test(owner.name)) checks.push(`${pn}: old kit icon "${owner.name}" in ${n.parent ? n.parent.name : ''}; deprecated since 23 Dec 2026 (drawn as Lucide already); swap for Icon / <name> when this frame is next edited`);
    else if (!mc && n.type !== 'INSTANCE') { let inComp = false; for (let p = n.parent; p; p = p.parent) if (p.type === 'COMPONENT' || p.type === 'INSTANCE') { inComp = true; break; } if (!inComp) finds.push(`${pn}: detached icon "${n.name}" in ${n.parent ? n.parent.name : ''}; use an instance of Icon / <name>`); }
  }
}

// ── C. other icon-like parts (v1.2) ──
const ownerName = n => { const mc = n.type === 'INSTANCE' ? n.mainComponent : null; return mc ? (mc.parent && mc.parent.type === 'COMPONENT_SET' ? mc.parent.name : mc.name) : ''; };
const BADGE = /Icon badge/i, LUCIDE = /^Icon \/ /;
// v1.3 (24 Dec 2026, from Search Desk): a part that holds an icon is not one. "Icon card", "Icon row" and the like are
// containers, and anything over ICON_MAX px on a side is too big to be an icon, so neither is listed (V5 Icon card was).
const CONTAINER = /icon[ -]?(card|row|list|tile|grid|block|button|link|cell|item|panel|section|strip)/i, ICON_MAX = 48;
const iconLike = n => { const o = ownerName(n); return n.type === 'INSTANCE' && !LUCIDE.test(o) && !KIT.test(o) && !BADGE.test(o) && !BADGE.test(n.name) && !CONTAINER.test(o) && !CONTAINER.test(n.name) && Math.max(n.width, n.height) <= ICON_MAX && (/icon/i.test(n.name) || /icon/i.test(o)); };
const others = {};
for (const pn of OPTS.pages) {
  const pg = figma.root.children.find(p => p.name === pn); if (!pg) continue;
  await figma.setCurrentPageAsync(pg);
  const listed = new Set();
  for (const n of pg.findAll(x => ['INSTANCE', 'VECTOR', 'BOOLEAN_OPERATION', 'GROUP'].includes(x.type))) {
    let skip = false, inBadge = false;
    for (let up = n.parent; up && up.type !== 'PAGE'; up = up.parent) { const uo = ownerName(up);
      if (listed.has(up.id) || LUCIDE.test(uo) || KIT.test(uo)) { skip = true; break; }
      if (BADGE.test(up.name) || BADGE.test(uo)) inBadge = true; }
    const o = ownerName(n);
    if (skip || LUCIDE.test(o) || KIT.test(o) || BADGE.test(o) || BADGE.test(n.name) || !(iconLike(n) || inBadge)) continue;
    listed.add(n.id);
    const strokes = [n, ...('findAll' in n ? n.findAll(x => Array.isArray(x.strokes) && x.strokes.some(p => p.visible !== false)) : [])].filter(x => Array.isArray(x.strokes) && x.strokes.some(p => p.visible !== false)).map(x => typeof x.strokeWeight === 'number' ? Math.round(x.strokeWeight * 100) / 100 : 'mixed');
    const key = `${pn}: ${o || n.name}`, g = others[key] = others[key] || { count: 0, sizes: new Set(), strokes: new Set(), example: '' };
    g.count++; g.sizes.add(`${Math.round(n.width)}x${Math.round(n.height)}`); for (const w of strokes) g.strokes.add(w);
    if (!g.example) { let p = n.parent; while (p && p.type !== 'PAGE' && !(p.type === 'FRAME' && p.parent && p.parent.type === 'PAGE')) p = p.parent; g.example = `${n.id}${p && p.type !== 'PAGE' ? ' in ' + p.name : ''}`; }
  }
}
for (const [k, g] of Object.entries(others)) finds.push(`${k}: icon-like part that is not an Icon / <name> instance (${g.count}×, ${[...g.sizes].join(', ')}, stroke ${[...g.strokes].join(', ') || 'none'}; e.g. ${g.example}); swap for Icon / <name> from the Lucide page (D3)`);
return { list: LIST.length, finds, checks: [...new Set(checks)].slice(0, 40), checksTotal: new Set(checks).size, otherIcons: Object.keys(others).length };

// figma-tokens-export.js (v1, 23 Dec 2026, design action plan S1). READ ONLY: changes nothing in the file.
// Claude runs this file's contents with use_figma on the group file (7YVrt8qdoW6C1K0arY6aXI) and saves the result as
// .design/figma-tokens.json, then sets "brandMode" to this site's Brand mode and "exported" to today's date.
// Site-neutral: copy it unchanged to every site repo.
//
// Every variable with WEB code syntax is resolved through its aliases (across collections) in each Brand mode, so a
// Colour variable that aliases a Brand variable (surface/desk and ink/* since S1, chart/1) gets each business's value.
// Primitives and Device carry no code syntax, so they never appear; Device finish (device colours) is left out.
// Numbers are px, except the Motion collection (ms). Output shape v2, read by scripts/figma-tokens.cjs:
//   { figmaFile, version: 2, modes: { "<Brand mode>": { "--css-name": "#HEX" | "24px" | "200ms" | "Manrope" } } }
const cols = await figma.variables.getLocalVariableCollectionsAsync();
const all = await figma.variables.getLocalVariablesAsync();
const byId = Object.fromEntries(all.map(v => [v.id, v]));
const colOf = Object.fromEntries(cols.map(c => [c.id, c]));
const brand = cols.find(c => c.name === 'Brand');
const SKIP = new Set(['Device finish']);
const h2 = x => Math.round(x * 255).toString(16).padStart(2, '0').toUpperCase();
const unit = v => colOf[v.variableCollectionId].name === 'Motion' ? 'ms' : 'px';
const lit = (x, v) => v.resolvedType === 'COLOR' ? '#' + h2(x.r) + h2(x.g) + h2(x.b) + (x.a != null && x.a < 1 ? h2(x.a) : '')
  : v.resolvedType === 'FLOAT' ? x + unit(v) : String(x);
function resolve(v, brandModeId, depth = 0) {
  const c = colOf[v.variableCollectionId];
  const x = v.valuesByMode[c.id === brand.id ? brandModeId : c.defaultModeId];
  if (x && x.type === 'VARIABLE_ALIAS') { const a = byId[x.id]; return a && depth < 8 ? resolve(a, brandModeId, depth + 1) : null; }
  return x == null ? null : lit(x, v);
}
const css = v => (v.codeSyntax.WEB || '').replace(/^var\(|\)$/g, '');
const listed = v => css(v) && !SKIP.has(colOf[v.variableCollectionId].name);
const modes = {};
for (const m of brand.modes) { const o = modes[m.name] = {}; for (const v of all) if (listed(v)) o[css(v)] = resolve(v, m.modeId); }
return { figmaFile: figma.fileKey, version: 2, modes };

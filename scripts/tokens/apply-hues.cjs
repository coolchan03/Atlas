#!/usr/bin/env node
// One-off codemod: replace raw colour literals in src with names from src/design/hues.ts.
// Usage: node scripts/tokens/apply-hues.cjs [--dry]
const fs = require('fs');
const path = require('path');
const { LITERAL, allowed, isComment } = require('./colorLiterals.cjs');
const ROOT = path.resolve(__dirname, '../..');
const hues = fs.readFileSync(path.join(ROOT, 'src/design/hues.ts'), 'utf8');

const byValue = new Map();
const section = (name) => { const from = hues.indexOf(`export const ${name}`); return hues.slice(from, hues.indexOf('} as const', from)); };
const add = (group) => { for (const m of section(group).matchAll(/(\w+): '(#[0-9A-Fa-f]{6,8})'/g)) byValue.set(m[2].toUpperCase(), `${group}.${m[1]}`); };
add('HUE');
add('NIGHT');
add('BRAND_HUES');
byValue.set('#FFFFFF', 'HUE.white');

const norm = (v) => {
  let s = v.replace(/\s+/g, '').toUpperCase();
  if (/^#[0-9A-F]{3}$/.test(s)) s = `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
  return s;
};
const WASHES = { '0,0,0': 'scrim', '255,255,255': 'glaze', '22,163,74': 'greenWash' };
const FIXED_RGBA = { 'RGBA(99,102,241,0.25)': 'HUE.indigo500Soft', 'RGBA(120,0,0,0.45)': 'NIGHT.wash' };
function rgbaExpr(v) {
  if (FIXED_RGBA[v]) return FIXED_RGBA[v];
  const m = v.match(/^RGBA\((\d+,\d+,\d+),([\d.]+)\)$/);
  return m && WASHES[m[1]] ? `${WASHES[m[1]]}(${m[2]})` : null;
}
function expr(value, line) {
  const v = norm(value);
  if (v.startsWith('RGBA')) return rgbaExpr(v);
  if (v === '#FFFFFF' && !/background|bg|fill/i.test(line)) return 'ON_COLOR';
  return byValue.get(v) || null;
}

function walk(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.tsx?$/.test(e.name)) out.push(p);
  }
  return out;
}

const dry = process.argv.includes('--dry');
const missing = new Set();
let changedFiles = 0;
for (const file of walk(path.join(ROOT, 'src'), [])) {
  const rel = path.relative(ROOT, file).split(path.sep).join('/');
  if (allowed(rel)) continue;
  const src = fs.readFileSync(file, 'utf8');
  const used = new Set();
  const out = src.split('\n').map((line) => {
    if (isComment(line)) return line;
    return line.replace(LITERAL, (...m) => {
      const [whole, eq, quote, value, at] = m;
      // A colour written inside a longer string (an example theme file in help text) stays as typed.
      if (!eq && /[:,]$/.test(line.slice(0, at))) return whole;
      const e = expr(value, line);
      if (!e) { missing.add(`${norm(value)} ${rel}`); return whole; }
      used.add(e.split(/[.(]/)[0]);
      // A JSX attribute (double quotes, as this codebase writes them) takes braces; a plain JS assignment keeps its =.
      if (!eq) return e;
      return quote === '"' ? `={${e}}` : `=${e}`;
    });
  }).join('\n');
  if (out === src) continue;
  changedFiles += 1;
  const relImport = path.relative(path.dirname(file), path.join(ROOT, 'src/design/hues')).split(path.sep).join('/');
  const spec = relImport.startsWith('.') ? relImport : `./${relImport}`;
  const importLine = `import { ${[...used].sort().join(', ')} } from '${spec}';`;
  const lines = out.split('\n');
  let last = -1;
  for (let i = 0; i < lines.length; i += 1) if (/^import .* from '.*';$/.test(lines[i]) || /^} from '.*';$/.test(lines[i])) last = i;
  lines.splice(last + 1, 0, importLine);
  if (!dry) fs.writeFileSync(file, lines.join('\n'));
}
console.log(`${changedFiles} files ${dry ? 'would change' : 'changed'}`);
if (missing.size) console.log(`No name for:\n  ${[...missing].join('\n  ')}`);

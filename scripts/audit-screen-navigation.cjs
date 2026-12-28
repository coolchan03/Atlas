// Static screen and route inventory for audit NBUG-16. It checks mappings and flags possible unthemed text for
// manual review. It never proves a screen looks right or works: device evidence stays "pending" until a person records it.
// Run: node scripts/audit-screen-navigation.cjs [--json] [--out <file>]
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const TEXT_STYLE = /(?:fontSize|fontWeight|fontFamily|letterSpacing)\s*:/;
const THEME_USE = /\buseTheme\b|\buseThemedStyles\b|\bcreateThemedStyles\b|\bThemeColors\b|\btheme\.colors\b/;
const THEME_IMPORT = /from\s+['"][^'"]*(?:theme|constants|design\/tokens)[^'"]*['"]/;

function walk(dir, test, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, test, out);
    else if (test(full)) out.push(full);
  }
  return out;
}

function resolveFile(fromFile, spec, _root) {
  if (!spec || !spec.startsWith('.')) return null;
  const base = path.resolve(path.dirname(fromFile), spec);
  const candidates = [base, `${base}.tsx`, `${base}.ts`, `${base}.js`, `${base}.jsx`, path.join(base, 'index.tsx'), path.join(base, 'index.ts')];
  return candidates.find((p) => fs.existsSync(p) && fs.statSync(p).isFile()) || null;
}

function readImports(file) {
  const source = fs.readFileSync(file, 'utf8');
  const out = new Map();
  for (const m of source.matchAll(/import\s*\{([\s\S]*?)\}\s*from\s*['"]([^'"]+)['"]/g)) {
    for (const raw of m[1].split(',')) {
      const part = raw.trim().replace(/^type\s+/, '');
      if (!part) continue;
      const [imported, local] = part.split(/\s+as\s+/).map((x) => x.trim());
      out.set(local || imported, { imported, from: m[2] });
    }
  }
  return out;
}

function resolveExport(file, exported, ctx) {
  if (!file || !fs.existsSync(file) || ctx.seen.has(`${file}:${exported}`)) return null;
  ctx.seen.add(`${file}:${exported}`);
  const source = fs.readFileSync(file, 'utf8');
  for (const m of source.matchAll(/export\s*\{([\s\S]*?)\}\s*from\s*['"]([^'"]+)['"]/g)) {
    for (const raw of m[1].split(',')) {
      const part = raw.trim().replace(/^type\s+/, '');
      const [imported, renamed] = part.split(/\s+as\s+/).map((x) => x.trim());
      if ((renamed || imported) === exported) {
        const next = resolveFile(file, m[2], ctx.root);
        const hit = resolveExport(next, imported, ctx);
        if (hit) return hit;
      }
    }
  }
  const lazy = source.match(new RegExp(`export\\s+const\\s+${exported}\\s*=\\s*lazyScreen\\([\\s\\S]*?(?:require|import)\\(['"]([^'"]+)['"]\\)[\\s\\S]*?m\\.(\\w+)`));
  if (lazy) {
    const target = resolveFile(file, lazy[1], ctx.root);
    const hit = target ? resolveExport(target, lazy[2], ctx) : null;
    if (hit) return hit;
  }
  const local = source.match(new RegExp(`export\\s+(?:const|function|class)\\s+${exported}\\b`));
  if (local) return file;
  for (const m of source.matchAll(/export\s*\{([^}]*)\}\s*;/g)) {
    const items = m[1].split(',').map((x) => x.trim().split(/\s+as\s+/).map((y) => y.trim()));
    const found = items.find((pair) => (pair[1] || pair[0]) === exported);
    if (!found) continue;
    const entry = readImports(file).get(found[0]);
    const target = entry ? resolveFile(file, entry.from, ctx.root) : null;
    const hit = target ? resolveExport(target, entry.imported, ctx) : null;
    if (hit) return hit;
  }
  return /export\s+default\b/.test(source) ? file : null;
}

function resolveProperty(file, prop, ctx) {
  const source = fs.readFileSync(file, 'utf8');
  const m = source.match(new RegExp(`\\b${prop}\\s*:\\s*([^,\\n}]+)`));
  if (!m) return null;
  const expr = m[1].trim();
  const wrapped = expr.match(/^wrap\(\s*([A-Za-z0-9_]+)/);
  const name = wrapped ? wrapped[1] : (expr.match(/^([A-Za-z0-9_]+)/) || [])[1];
  return resolveIdentifier(file, name, ctx);
}

function resolveIdentifier(file, name, ctx) {
  if (!name || !file || ctx.seen.has(`id:${file}:${name}`)) return null;
  ctx.seen.add(`id:${file}:${name}`);
  if (name.includes('.')) {
    const [base, prop] = name.split('.');
    const baseFile = resolveIdentifier(file, base, ctx);
    return baseFile ? resolveProperty(baseFile, prop, ctx) : null;
  }
  const imports = readImports(file);
  const entry = imports.get(name);
  if (entry) {
    const target = resolveFile(file, entry.from, ctx.root);
    return target ? resolveExport(target, entry.imported, ctx) : null;
  }
  const source = fs.readFileSync(file, 'utf8');
  return new RegExp(`(?:export\\s+)?(?:const|function)\\s+${name}\\b`).test(source) ? file : null;
}

function parseNavigatorRoutes(source) {
  const routes = [];
  for (const m of source.matchAll(/<RootStack\.Screen\b([\s\S]*?)\/>/g)) {
    const block = m[1];
    const name = block.match(/\bname="([A-Za-z0-9_]+)"/);
    const comp = block.match(/\bcomponent=\{([^}]+)\}/);
    if (!name) continue;
    routes.push({ name: name[1], component: comp ? comp[1].replace(/\s+as\s+[A-Za-z0-9_.<>]+/g, '').trim() : null, kind: 'stack' });
  }
  return routes;
}

function parseRegisteredRoutes(sources) {
  const routes = [];
  for (const { file, source } of sources) {
    for (const m of source.matchAll(/registerScreen\(\{\s*name:\s*['"]([A-Za-z0-9_]+)['"],\s*component:\s*([A-Za-z0-9_.]+)\s*\}\)/g)) {
      routes.push({ name: m[1], component: m[2], kind: 'registered', file });
    }
  }
  return routes;
}

function sidecarFiles(file) {
  const dir = path.dirname(file);
  const base = path.basename(file).replace(/\.tsx?$/, '');
  const candidates = [`${base}.styles.ts`, `${base}.styles.tsx`].map((x) => path.join(dir, x));
  if (base === 'index') candidates.push(path.join(dir, 'styles.ts'), path.join(dir, 'styles.tsx'));
  return candidates.filter((p) => fs.existsSync(p));
}

function styledTextCandidates(source, sidecars) {
  const combined = [source, ...sidecars.map((p) => fs.readFileSync(p, 'utf8'))].join('\n');
  const uncolored = new Map();
  for (const m of combined.matchAll(/^\s{2,}([A-Za-z_]\w*):\s*\{([^{}]*)\}/gm)) {
    if (TEXT_STYLE.test(m[2]) && !/\bcolor\s*:/.test(m[2])) uncolored.set(m[1], m[2].trim().slice(0, 80));
  }
  const candidates = [];
  for (const m of source.matchAll(/<Text\b([^>]*)>/g)) {
    const attrs = m[1];
    const line = source.slice(0, m.index).split('\n').length;
    const styleNames = [...attrs.matchAll(/styles\.([A-Za-z_]\w*)/g)].map((x) => x[1]);
    if (styleNames.some((name) => uncolored.has(name)) && !/\bcolor\s*[:=]/.test(attrs)) {
      candidates.push({ line, reason: 'text-style-without-color', styles: styleNames.filter((name) => uncolored.has(name)) });
    } else if (!/\bstyle\s*=/.test(attrs) && !attrs.includes('{...') && !/\bshare\b/.test(attrs)) {
      candidates.push({ line, reason: 'text-without-style', styles: [] });
    }
  }
  return candidates;
}

function analyzeScreenFile(file) {
  const source = fs.readFileSync(file, 'utf8');
  const sidecars = sidecarFiles(file);
  const all = [source, ...sidecars.map((p) => fs.readFileSync(p, 'utf8'))].join('\n');
  const usesTheme = THEME_USE.test(all);
  const importsTokens = THEME_IMPORT.test(all);
  const candidates = styledTextCandidates(source, sidecars);
  return {
    themeStatus: usesTheme ? 'theme-hook' : importsTokens ? 'design-tokens' : 'no-direct-theme',
    uncoloredTextStyles: [...all.matchAll(/^\s{2,}([A-Za-z_]\w*):\s*\{([^{}]*)\}/gm)]
      .filter((m) => TEXT_STYLE.test(m[2]) && !/\bcolor\s*:/.test(m[2])).length,
    textReviewCandidates: candidates.length,
    candidateSamples: candidates.slice(0, 5),
    deviceVerification: 'pending',
  };
}

function gitCommit(root) {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch (_err) {
    return 'unknown';
  }
}

function auditProject(rootDir, options = {}) {
  const root = path.resolve(rootDir);
  const navFile = path.join(root, 'src/navigation/AppNavigator.tsx');
  const navSource = fs.readFileSync(navFile, 'utf8');
  const stackRoutes = parseNavigatorRoutes(navSource);
  for (const route of stackRoutes) route.file = resolveIdentifier(navFile, route.component || '', { root, seen: new Set() });
  const registrationFiles = walk(path.join(root, 'src'), (f) => /\.(ts|tsx)$/.test(f) && f !== path.join(root, 'src/navigation/screenRegistry.ts'))
    .map((file) => ({ file, source: fs.readFileSync(file, 'utf8') }))
    .filter((x) => /registerScreen\(/.test(x.source));
  const regRoutes = parseRegisteredRoutes(registrationFiles);
  for (const route of regRoutes) route.file = resolveIdentifier(route.file, route.component || '', { root, seen: new Set() });
  const allRoutes = [...stackRoutes, ...regRoutes].sort((a, b) => a.name.localeCompare(b.name));
  const names = allRoutes.map((r) => r.name);
  const duplicates = names.filter((n, i) => names.indexOf(n) !== i);
  const screenFiles = walk(path.join(root, 'src'), (f) => /Screen\.tsx$/.test(f)).sort();
  const mappedFiles = new Set(allRoutes.map((r) => r.file).filter(Boolean));
  const routes = allRoutes.map((r) => {
    const rel = r.file ? path.relative(root, r.file).replace(/\\/g, '/') : null;
    const staticInfo = r.file && fs.existsSync(r.file) ? analyzeScreenFile(r.file) : { themeStatus: 'unknown', textReviewCandidates: 0, deviceVerification: 'pending' };
    return Object.assign({
      name: r.name, kind: r.kind, component: r.component, file: rel,
      mapping: r.component ? (r.file ? 'resolved' : 'unresolved') : 'missing',
    }, staticInfo);
  });
  const unmappedScreenFiles = screenFiles.filter((f) => !mappedFiles.has(f)).map((f) => Object.assign({
    file: path.relative(root, f).replace(/\\/g, '/'),
  }, analyzeScreenFile(f)));
  const summary = {
    stackRoutes: stackRoutes.length,
    registeredRoutes: regRoutes.length,
    totalRoutes: allRoutes.length,
    missingMappings: routes.filter((r) => r.mapping === 'missing').length,
    unresolvedMappings: routes.filter((r) => r.mapping === 'unresolved').length,
    duplicateRouteNames: [...new Set(duplicates)].length,
    screenFiles: screenFiles.length,
    mappedScreenFiles: screenFiles.filter((f) => mappedFiles.has(f)).length,
    unmappedScreenFiles: unmappedScreenFiles.length,
    themeHookRoutes: routes.filter((r) => r.themeStatus === 'theme-hook').length,
    tokenOnlyRoutes: routes.filter((r) => r.themeStatus === 'design-tokens').length,
    noDirectThemeRoutes: routes.filter((r) => r.themeStatus === 'no-direct-theme').length,
    routesWithTextReviewCandidates: routes.filter((r) => r.textReviewCandidates > 0).length,
    unmappedWithTextReviewCandidates: unmappedScreenFiles.filter((r) => r.textReviewCandidates > 0).length,
    deviceVerified: 0,
  };
  return {
    tool: 'audit-screen-navigation.cjs',
    baselineSha: options.includeGit === false ? 'not-recorded' : gitCommit(root),
    limitations: [
      'Static source inventory only. It does not open screens or prove layout, scrolling, contrast, gestures or actions.',
      'deviceVerification stays pending for every route until a person records real Android, Windows and web evidence.',
      'Text review candidates are heuristics and need manual review; nested Text and style arrays can cause false positives.',
    ],
    summary,
    checks: { missingMappings: routes.filter((r) => r.mapping === 'missing').map((r) => r.name), unresolvedMappings: routes.filter((r) => r.mapping === 'unresolved').map((r) => r.name), duplicateRouteNames: [...new Set(duplicates)], failed: summary.missingMappings > 0 || summary.duplicateRouteNames > 0 },
    routes,
    unmappedScreenFiles,
  };
}

function printSummary(result) {
  const s = result.summary;
  console.log(`Screen and route static audit at ${result.baselineSha}`);
  console.log(`Routes: ${s.totalRoutes} (${s.stackRoutes} stack, ${s.registeredRoutes} registered); missing mappings: ${s.missingMappings}; unresolved: ${s.unresolvedMappings}; duplicate names: ${s.duplicateRouteNames}`);
  console.log(`Screen files: ${s.screenFiles}; mapped: ${s.mappedScreenFiles}; unmapped: ${s.unmappedScreenFiles}`);
  console.log(`Theme hooks: ${s.themeHookRoutes}; design tokens only: ${s.tokenOnlyRoutes}; no direct theme: ${s.noDirectThemeRoutes}`);
  console.log(`Text review candidates: ${s.routesWithTextReviewCandidates} routes; ${s.unmappedWithTextReviewCandidates} unmapped files`);
  console.log(`Device verified: ${s.deviceVerified} (all routes pending real device evidence)`);
  if (result.checks.failed) {
    console.error('Static mapping checks failed. Run with --json for details.');
    process.exitCode = 1;
  }
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const outAt = args.indexOf('--out');
  const result = auditProject(path.resolve(__dirname, '..'));
  if (args.includes('--json')) console.log(JSON.stringify(result, null, 2));
  else printSummary(result);
  if (outAt >= 0 && args[outAt + 1]) {
    fs.writeFileSync(path.resolve(args[outAt + 1]), `${JSON.stringify(result, null, 2)}\n`);
    console.log(`Written to ${args[outAt + 1]}`);
  }
}

module.exports = { auditProject, analyzeScreenFile, parseNavigatorRoutes, parseRegisteredRoutes, styledTextCandidates };

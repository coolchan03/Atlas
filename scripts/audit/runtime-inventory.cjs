#!/usr/bin/env node
'use strict';
/**
 * Runtime screen/action/tool/skill inventory and gap checker (audit A14, sections D-G).
 * It statically extracts routes, JSX handlers, tool ids, handlers, screen/tool declarations, skills, desktop IPC and
 * keyboard shortcuts, then compares them with declared manifests. Nothing here proves an action works: every row
 * starts UNVERIFIED and needs real Android, Windows and web evidence. Run:
 *   node scripts/audit/runtime-inventory.cjs [--json] [--out file] [--csv file] [--check]
 */
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { auditProject } = require('../audit-screen-navigation.cjs');

const ROOT = path.resolve(__dirname, '..', '..');

function gitHead(root) {
  try { return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); }
  catch (_error) { return 'unknown'; }
}
const ACTION_PROPS = /^(onPress|onLongPress|onPressIn|onPressOut|onChangeText|onValueChange|onEndEditing|onSubmitEditing|onKeyPress|onSwipe|onDragEnd|onFocus|onBlur)$/;
const PAN_PROPS = /^(onPanResponderMove|onPanResponderRelease|onPanResponderGrant|onMoveShouldSetPanResponder|onStartShouldSetPanResponder|onResponderMove|onResponderRelease)$/;
const CSV_COLUMNS = [
  'row_id', 'kind', 'route_or_target', 'label', 'expected_user_intent', 'handler', 'state_mutation', 'downstream_tool',
  'host_capability', 'required_permissions', 'expected_result', 'actual_result', 'error_result', 'cancellation',
  'persistence', 'repeat_test', 'evidence', 'windows', 'android', 'web', 'q1_user_expectation', 'q2_source_and_function',
  'q3_dependency_closure', 'timestamp', 'commit', 'model_or_os', 'dependencies', 'before_state', 'after_state', 'logs',
  'screenshots', 'verified_outcome',
];

function walk(dir, test, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '__tests__' || entry.name === '.git') continue;
      walk(full, test, out);
    } else if (test(full)) out.push(full);
  }
  return out;
}

function readText(file) {
  try { return fs.readFileSync(file, 'utf8'); } catch (_error) { return ''; }
}

/** Returns the text of the opening JSX tag that starts at `start` (quote and brace aware). */
function readOpeningTag(source, start) {
  let depth = 0;
  let quote = '';
  for (let i = start + 1; i < source.length; i += 1) {
    const ch = source[i];
    if (quote) {
      if (ch === quote && source[i - 1] !== '\\') quote = '';
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') { quote = ch; continue; }
    if (ch === '{') depth += 1;
    else if (ch === '}') depth = Math.max(0, depth - 1);
    else if (ch === '>' && depth === 0) return source.slice(start, i + 1);
  }
  return source.slice(start, start + 800);
}

function attrValue(attrs, name) {
  const m = attrs.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|\\{\\s*[\`'"]([^\`'"]*)[\`'"]\\s*\\})`));
  return m ? (m[1] || m[2] || m[3] || '').replace(/\s+/g, ' ').trim() : '';
}

function lineOf(source, index) {
  return source.slice(0, index).split('\n').length;
}

function snippet(value, max = 120) {
  return String(value || '').replace(/\s+/g, ' ').trim().slice(0, max);
}

/** Extracts every JSX action handler (press, change, submit, swipe, drag, focus, blur). */
function extractJsxActions(source, file) {
  const actions = [];
  const tagPattern = /<[A-Z][A-Za-z0-9_.]*\b/g;
  let match;
  while ((match = tagPattern.exec(source))) {
    const attrs = readOpeningTag(source, match.index);
    const tagName = (attrs.match(/^<([A-Za-z0-9_.]+)/) || [])[1] || 'Component';
    const label = attrValue(attrs, 'accessibilityLabel') || attrValue(attrs, 'title') || attrValue(attrs, 'placeholder') || attrValue(attrs, 'testID') || tagName;
    const propPattern = /\b(on[A-Z][A-Za-z0-9]*)\s*=\s*/g;
    let prop;
    while ((prop = propPattern.exec(attrs))) {
      if (!ACTION_PROPS.test(prop[1])) continue;
      const tail = attrs.slice(prop.index + prop[0].length, prop.index + prop[0].length + 260);
      const handler = tail.startsWith('{') ? snippet(tail.slice(1, tail.indexOf('}') >= 0 ? tail.indexOf('}') : 220)) : snippet(tail.split(/\s/)[0]);
      const offset = match.index + prop.index;
      actions.push({
        id: `jsx:${file}:${lineOf(source, offset)}:${prop[1]}`,
        file, line: lineOf(source, offset), kind: 'jsx', prop: prop[1], handler: handler || '(inline)',
        label, target: tagName, intent: label, tags: [tagName],
      });
    }
  }
  return actions;
}

/** Extracts PanResponder / responder handlers written as object properties. */
function extractPanActions(source, file) {
  const actions = [];
  const panPattern = /\b(on[A-Za-z0-9]+)\s*:\s*([^\n,}]+)/g;
  let match;
  while ((match = panPattern.exec(source))) {
    if (!PAN_PROPS.test(match[1])) continue;
    actions.push({
      id: `pan:${file}:${lineOf(source, match.index)}:${match[1]}`,
      file, line: lineOf(source, match.index), kind: 'gesture', prop: match[1], handler: snippet(match[2]),
      label: 'Gesture area', target: 'View', intent: 'Swipe or drag gesture', tags: ['PanResponder'],
    });
  }
  return actions;
}

/** Maps each source file to the first route that mounts it (shared components get route "shared"). */
function routeIndex(routes) {
  const byFile = new Map();
  for (const route of routes) {
    if (route.file && !byFile.has(route.file)) byFile.set(route.file, route);
  }
  return byFile;
}

function extractActions(root, routes) {
  const files = walk(path.join(root, 'src'), (file) => /\.(tsx|jsx)$/.test(file) && !/\.(test|spec)\./.test(file)).sort();
  const byFile = routeIndex(routes);
  const all = [];
  for (const file of files) {
    const rel = path.relative(root, file).replace(/\\/g, '/');
    const source = readText(file);
    const route = byFile.get(rel);
    const found = [...extractJsxActions(source, rel), ...extractPanActions(source, rel)];
    for (const item of found) {
      all.push(Object.assign({}, item, {
        route: route ? route.name : 'shared',
        routeFile: route ? rel : null,
        expectedResult: 'UNVERIFIED', actualResult: 'UNVERIFIED', errorResult: 'UNVERIFIED', cancellation: 'UNVERIFIED',
        persistence: 'UNVERIFIED', repeatTest: 'UNVERIFIED', evidence: 'NONE', windows: 'UNVERIFIED', android: 'UNVERIFIED', web: 'UNVERIFIED',
        q1: 'UNVERIFIED', q2: 'UNVERIFIED', q3: 'UNVERIFIED',
      }));
    }
  }
  return all;
}

function declaredScreens(root) {
  const source = readText(path.join(root, 'src/platform/screenManifest.ts'));
  const coreBlock = (source.match(/CORE_SCREENS[^=]*=\s*\[([\s\S]*?)\];/) || [])[1] || '';
  const specialBlock = (source.match(/SPECIAL[^=]*=\s*\{([\s\S]*?)\n\};/) || [])[1] || '';
  const core = [...coreBlock.matchAll(/['"]([A-Za-z0-9_]+)['"]/g)].map((m) => m[1]);
  const special = [...specialBlock.matchAll(/^\s{2}([A-Za-z0-9_]+)\s*:\s*\{/gm)].map((m) => m[1]);
  return { core, special, all: [...new Set([...core, ...special])] };
}

function registryBlock(root) {
  const source = readText(path.join(root, 'src/services/tools/registry.ts'));
  const start = source.indexOf('export const AVAILABLE_TOOLS');
  if (start < 0) return '';
  const end = source.indexOf('\n];', start);
  return end > start ? source.slice(start, end) : source.slice(start);
}

function toolIds(root) {
  const ids = new Set();
  const files = walk(path.join(root, 'src'), (file) => /\.(ts|tsx)$/.test(file) && !/\.(test|spec)\./.test(file));
  for (const file of files) {
    const source = readText(file);
    for (const m of source.matchAll(/\bid:\s*['"]([a-z][a-z0-9_]*)['"]\s*,\s*name:\s*['"][a-z0-9_]+['"](?:\s*,\s*(?:displayName:|hidden:))/g)) ids.add(m[1]);
  }
  // Fallback for a repository with a single registry file only.
  if (!ids.size) for (const m of registryBlock(root).matchAll(/\bid:\s*['"]([a-z0-9_]+)['"]/g)) ids.add(m[1]);
  return [...ids].sort();
}

function toolHandlerIds(root) {
  const source = readText(path.join(root, 'src/services/tools/handlers.ts'));
  const ids = new Set([...source.matchAll(/case\s+['"]([a-z0-9_]+)['"]\s*:/g)].map((m) => m[1]));
  for (const m of source.matchAll(/call\.name\s*===\s*['"]([a-z0-9_]+)['"]/g)) ids.add(m[1]);
  return [...ids].sort();
}

/** Reads declared tool requirements. Missing ids are returned by the caller as fail-open gaps. */
function declaredTools(root) {
  const ids = new Set();
  const manifestSource = readText(path.join(root, 'src/platform/toolManifest.ts'));
  const groupsBlock = (manifestSource.match(/const GROUPS[\s\S]*?=\s*\[([\s\S]*?)\n\];/) || [])[1] || '';
  for (const m of groupsBlock.matchAll(/\[\[([\s\S]*?)\]\s*,\s*entry\(/g)) {
    for (const id of m[1].matchAll(/['"]([a-z][a-z0-9_]*)['"]/g)) ids.add(id[1]);
  }
  // Fallback for a single-table toolAvailability.ts with operations/requirement fields.
  const source = readText(path.join(root, 'src/platform/toolAvailability.ts'));
  for (const m of source.matchAll(/^\s{2,6}([a-z0-9_]+)\s*:\s*\{[^}\n]*(?:operations|requirement|kind|dependency)[^}\n]*\}/gm)) ids.add(m[1]);
  for (const m of source.matchAll(/\b(?:registerToolRequirement|declareTool|toolRequirement)\(\s*['"]([a-z0-9_]+)['"]/g)) ids.add(m[1]);
  return [...ids].sort();
}

function parsePacks(root) {
  const dir = path.join(root, 'src/skills/packs');
  if (!fs.existsSync(dir)) return { packCount: 0, skillCount: 0, scriptSkills: 0, packs: [] };
  const packs = [];
  let skillCount = 0;
  let scriptSkills = 0;
  for (const name of fs.readdirSync(dir).filter((item) => item.endsWith('.json') && item !== 'easel-shared.json').sort()) {
    let raw;
    try { raw = JSON.parse(readText(path.join(dir, name))); } catch (_error) { raw = []; }
    if (!Array.isArray(raw)) continue;
    let withScripts = 0;
    for (const skill of raw) {
      const body = String(skill && skill.body || '');
      const hasScript = /\bscripts\/[\w./-]+\.(?:py|sh|js|mjs|cjs|ts|rb|pl|ps1|bat|cmd)\b/i.test(body);
      if (hasScript) { withScripts += 1; scriptSkills += 1; }
    }
    skillCount += raw.length;
    packs.push({ file: name, count: raw.length, withReferencedScripts: withScripts });
  }
  return { packCount: packs.length, skillCount, scriptSkills, packs };
}

function skillInventory(root) {
  const librarySource = readText(path.join(root, 'src/skills/library.ts'));
  const builtin = [...new Set([...librarySource.matchAll(/\bskill\(\s*['"]([a-z0-9-]+)['"]/g)].map((m) => m[1]))].sort();
  return { builtin, builtinCount: builtin.length, packs: parsePacks(root) };
}

function desktopIpc(root) {
  const handlers = new Set();
  const exposed = new Set();
  const files = walk(path.join(root, 'desktop'), (file) => /\.(cjs|js)$/.test(file) && !/test/.test(file));
  for (const file of files) {
    const source = readText(file);
    if (file.endsWith('extras.cjs')) {
      const blockStart = source.indexOf('const handlers = {');
      if (blockStart >= 0) {
        const end = source.indexOf('\n  };', blockStart);
        const block = end > blockStart ? source.slice(blockStart, end) : source.slice(blockStart);
        for (const m of block.matchAll(/^\s{4}['"]([a-z0-9:_-]+)['"]\s*:/gmi)) handlers.add(m[1]);
      }
    }
    for (const m of source.matchAll(/ipcMain\.handle\(\s*['"]([a-z0-9:_-]+)['"]/gi)) handlers.add(m[1]);
    for (const m of source.matchAll(/\binv\(\s*['"`]([a-z0-9:_-]+)['"`]/gi)) exposed.add(m[1]);
    for (const m of source.matchAll(/ipcRenderer\.(?:invoke|send|sendSync)\(\s*['"]([a-z0-9:_-]+)['"]/gi)) exposed.add(m[1]);
  }
  return { handlers: [...handlers].sort(), exposed: [...exposed].sort() };
}

function keyboardShortcuts(root) {
  const source = readText(path.join(root, 'src/navigation/keyboardShortcuts.ts'));
  const block = (source.match(/export const SHORTCUTS[^=]*=\s*\{([\s\S]*?)\};/) || [])[1] || '';
  return [...block.matchAll(/['"]([^'"]+)['"]\s*:\s*['"]([A-Za-z0-9_]+)['"]/g)].map((m) => ({ combo: m[1], action: m[2] }));
}

function buildInventory(rootDir, options = {}) {
  const root = path.resolve(rootDir);
  const audit = auditProject(root, { includeGit: false });
  const routeRows = audit.routes.map((route) => ({
    route: route.name, file: route.file, component: route.component, mapping: route.mapping,
    q1: 'UNVERIFIED', q2: 'UNVERIFIED', q3: 'UNVERIFIED', windows: 'UNVERIFIED', android: 'UNVERIFIED', web: 'UNVERIFIED',
  }));
  const screens = declaredScreens(root);
  const tools = toolIds(root);
  const handlers = toolHandlerIds(root);
  const requirements = declaredTools(root);
  const skills = skillInventory(root);
  const ipc = desktopIpc(root);
  const actions = extractActions(root, audit.routes);
  const routeNames = routeRows.map((item) => item.route);
  const missingManifest = routeNames.filter((name) => !screens.all.includes(name));
  const unknownManifest = screens.all.filter((name) => !routeNames.includes(name));
  const duplicateRoutes = audit.checks.duplicateRouteNames;
  const undocumentedTools = tools.filter((id) => !requirements.includes(id));
  const missingHandlers = tools.filter((id) => !handlers.includes(id));
  const extraHandlers = handlers.filter((id) => !tools.includes(id));
  const gaps = { missingManifest, unknownManifest, duplicateRoutes, undocumentedTools, missingHandlers, extraHandlers };
  return {
    tool: 'scripts/audit/runtime-inventory.cjs', generatedAt: options.generatedAt || new Date().toISOString(),
    commit: options.commit || 'not-recorded',
    limitations: [
      'Static source extraction only. It does not open screens, press controls, run tools or prove a result.',
      'Every action, screen, tool and skill row starts UNVERIFIED. Real Android, Windows and web runs must add evidence.',
      'Handler text is the source expression (including inline references), not a runtime trace. Shared components have route "shared".',
      'Q3 for unsupported platform features must be recorded as NOT APPLICABLE during real acceptance, not inferred here.',
    ],
    summary: {
      routes: routeRows.length, screensDeclared: screens.all.length, actions: actions.length, tools: tools.length,
      toolHandlers: handlers.length, declaredToolRequirements: requirements.length, builtinSkills: skills.builtinCount,
      packCount: skills.packs.packCount, packSkills: skills.packs.skillCount, packSkillsWithScripts: skills.packs.scriptSkills,
      desktopHandlers: ipc.handlers.length, desktopExposedChannels: ipc.exposed.length, keyboardShortcuts: keyboardShortcuts(root).length,
      gaps: Object.values(gaps).reduce((sum, list) => sum + list.length, 0),
    },
    gaps,
    screens, tools, toolHandlers: handlers, declaredToolRequirements: requirements, skills, ipc,
    keyboardShortcuts: keyboardShortcuts(root), routes: routeRows, actions,
  };
}

function csvCell(value) {
  const text = String(value == null ? '' : value).replace(/\r?\n/g, ' ');
  return /[",]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function inventoryToCsv(inv) {
  const rows = [CSV_COLUMNS];
  const meta = {
    timestamp: inv.generatedAt || 'not-recorded', commit: inv.commit || 'not-recorded', model_or_os: 'UNVERIFIED',
    dependencies: 'UNVERIFIED', before_state: 'UNVERIFIED', after_state: 'UNVERIFIED', logs: 'NONE', screenshots: 'NONE',
    verified_outcome: 'UNVERIFIED',
  };
  const unverified = (kind, target, label) => Object.assign({}, meta, {
    kind, route_or_target: target, label, expected_user_intent: 'UNVERIFIED', handler: 'UNVERIFIED', state_mutation: 'UNVERIFIED',
    downstream_tool: 'UNVERIFIED', host_capability: 'UNVERIFIED', required_permissions: 'UNVERIFIED', expected_result: 'UNVERIFIED',
    actual_result: 'UNVERIFIED', error_result: 'UNVERIFIED', cancellation: 'UNVERIFIED', persistence: 'UNVERIFIED', repeat_test: 'UNVERIFIED',
    evidence: 'NONE', windows: 'UNVERIFIED', android: 'UNVERIFIED', web: 'UNVERIFIED', q1_user_expectation: 'UNVERIFIED',
    q2_source_and_function: 'UNVERIFIED', q3_dependency_closure: 'UNVERIFIED',
  });
  let index = 0;
  const push = (obj) => {
    index += 1;
    const record = Object.assign({}, obj, { row_id: `ROW-${String(index).padStart(5, '0')}` });
    rows.push(CSV_COLUMNS.map((col) => record[col]));
  };
  for (const route of inv.routes) push(unverified('screen', route.route, route.route));
  for (const tool of inv.tools) push(unverified('tool', tool, tool));
  for (const name of inv.skills.builtin) push(unverified('skill', name, name));
  for (const pack of inv.skills.packs.packs) push(unverified('skill-pack', `pack:${pack.file}`, `${pack.count} skills`));
  for (const action of inv.actions) {
    push(Object.assign({}, meta, {
      kind: `action:${action.kind}`, route_or_target: action.route, label: action.label, expected_user_intent: action.intent,
      handler: `${action.file}:${action.line} ${action.prop} ${action.handler}`, state_mutation: 'UNVERIFIED', downstream_tool: 'UNVERIFIED',
      host_capability: 'UNVERIFIED', required_permissions: 'UNVERIFIED', expected_result: 'UNVERIFIED', actual_result: 'UNVERIFIED',
      error_result: 'UNVERIFIED', cancellation: 'UNVERIFIED', persistence: 'UNVERIFIED', repeat_test: 'UNVERIFIED', evidence: 'NONE',
      windows: 'UNVERIFIED', android: 'UNVERIFIED', web: 'UNVERIFIED', q1_user_expectation: 'UNVERIFIED',
      q2_source_and_function: 'UNVERIFIED', q3_dependency_closure: 'UNVERIFIED',
    }));
  }
  for (const channel of inv.ipc.handlers) push(Object.assign({}, unverified('ipc-handler', channel, channel), { host_capability: 'Windows desktop only' }));
  for (const shortcut of inv.keyboardShortcuts) push(unverified('keyboard-shortcut', shortcut.combo, shortcut.action));
  return `${rows.map((row) => row.map(csvCell).join(',')).join('\n')}\n`;
}

function checkInventory(inv) {
  const errors = [];
  const warnings = [];
  if (inv.gaps.missingManifest.length) errors.push(`Routes missing from screen manifest: ${inv.gaps.missingManifest.join(', ')}`);
  if (inv.gaps.duplicateRoutes.length) errors.push(`Duplicate route names: ${inv.gaps.duplicateRoutes.join(', ')}`);
  if (inv.gaps.undocumentedTools.length) errors.push(`Tools without declared dependency requirements: ${inv.gaps.undocumentedTools.join(', ')}`);
  if (inv.gaps.unknownManifest.length) warnings.push(`Manifest screens not in the navigator route list (tabs and aliases): ${inv.gaps.unknownManifest.join(', ')}`);
  if (inv.gaps.missingHandlers.length) warnings.push(`Tools with no direct handler case (may dispatch through a module): ${inv.gaps.missingHandlers.length}`);
  if (inv.gaps.extraHandlers.length) warnings.push(`Handler cases with no registry tool: ${inv.gaps.extraHandlers.join(', ')}`);
  return { ok: errors.length === 0, errors, warnings };
}

function parseArgs(argv) {
  const args = { json: false, check: false, out: '', csv: '', help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--json') args.json = true;
    else if (arg === '--check') args.check = true;
    else if (arg === '--help' || arg === '-h') args.help = true;
    else if (arg === '--out' || arg === '--csv') args[arg.slice(2)] = argv[++i] || '';
    else throw new Error(`Unknown option: ${arg}`);
  }
  return args;
}

function renderSummary(inv, checked) {
  const s = inv.summary;
  const lines = [
    `Runtime inventory at ${inv.commit} (${inv.generatedAt})`,
    `Routes ${s.routes}; actions ${s.actions}; tools ${s.tools} (handlers ${s.toolHandlers}, requirements ${s.declaredToolRequirements}); skills ${s.builtinSkills}+${s.packSkills} pack skills (${s.packSkillsWithScripts} with scripts) across ${s.packCount} packs`,
    `Desktop IPC handlers ${s.desktopHandlers}; exposed channels ${s.desktopExposedChannels}; keyboard shortcuts ${s.keyboardShortcuts}; gaps ${s.gaps}`,
    checked.ok ? 'CHECK PASS: no fail-open manifest or tool dependency gaps found.' : `CHECK FAIL: ${checked.errors.length} gap group(s):`,
    ...checked.errors.map((line) => `- ${line}`),
    ...checked.warnings.map((line) => `WARNING: ${line}`),
    'All acceptance rows are UNVERIFIED until real device/browser runs record evidence.',
  ];
  return lines.join('\n');
}

function main(argv = process.argv.slice(2), io = console) {
  let args;
  try { args = parseArgs(argv); } catch (error) { io.error(error.message); return 2; }
  if (args.help) { io.log('Usage: node scripts/audit/runtime-inventory.cjs [--json] [--out file] [--csv file] [--check]'); return 0; }
  const inv = buildInventory(ROOT, { commit: gitHead(ROOT) });
  const checked = checkInventory(inv);
  if (args.out) {
    fs.mkdirSync(path.dirname(path.resolve(args.out)), { recursive: true });
    fs.writeFileSync(path.resolve(args.out), `${JSON.stringify(inv, null, 2)}\n`);
  }
  if (args.csv) {
    fs.mkdirSync(path.dirname(path.resolve(args.csv)), { recursive: true });
    fs.writeFileSync(path.resolve(args.csv), inventoryToCsv(inv));
  }
  if (args.json) io.log(JSON.stringify(Object.assign({}, inv, { check: checked }), null, 2));
  else io.log(renderSummary(inv, checked));
  return args.check && !checked.ok ? 1 : 0;
}

if (require.main === module) process.exitCode = main();

module.exports = {
  buildInventory, checkInventory, inventoryToCsv, extractJsxActions, extractPanActions, declaredScreens, toolIds,
  toolHandlerIds, declaredTools, parsePacks, skillInventory, desktopIpc, keyboardShortcuts, main, parseArgs, CSV_COLUMNS, gitHead,
};

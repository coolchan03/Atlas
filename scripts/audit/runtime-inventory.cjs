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
const {
    extractJsxActions, extractPanActions, extractActions, declaredScreens, toolIds, toolHandlerIds,
  declaredTools, parsePacks, skillInventory, desktopIpc, keyboardShortcuts, actionImplementation,
  routeImplementation, agentDefaults, widgetInventory, menuInventory, unreachableRoutes, duplicateTestIds,
} = require('./runtime-inventory-scan.cjs');
const { CSV_COLUMNS, inventoryToCsv } = require('./runtime-inventory-csv.cjs');

function buildInventory(rootDir, options = {}) {
  const root = path.resolve(rootDir);
  const audit = auditProject(root, { includeGit: false });
  const runtimeVisited = Array.isArray(options.runtimeVisited) ? new Set(options.runtimeVisited) : null;
  const routeRows = audit.routes.map((route) => ({
    route: route.name, file: route.file, component: route.component, mapping: route.mapping,
    implementation: routeImplementation(route), runtimeReached: runtimeVisited ? (runtimeVisited.has(route.name) ? 'YES' : 'NO') : 'UNVERIFIED',
    q1: 'UNVERIFIED', q2: 'UNVERIFIED', q3: 'UNVERIFIED', windows: 'UNVERIFIED', android: 'UNVERIFIED', web: 'UNVERIFIED',
  }));
  const screens = declaredScreens(root);
  const tools = toolIds(root);
  const handlers = toolHandlerIds(root);
  const requirements = declaredTools(root);
  const skills = skillInventory(root);
  const ipc = desktopIpc(root);
  const shortcuts = keyboardShortcuts(root);
  const actions = extractActions(root, audit.routes).map((action) =>
    Object.assign({}, action, { implementation: actionImplementation(action.handler) }));
  const agents = agentDefaults(root);
  const widgets = widgetInventory(root);
  const menus = menuInventory(root);
  const routeNames = routeRows.map((item) => item.route);
  const missingManifest = routeNames.filter((name) => !screens.all.includes(name));
  const unknownManifest = screens.all.filter((name) => !routeNames.includes(name));
  const duplicateRoutes = audit.checks.duplicateRouteNames;
  const undocumentedTools = tools.filter((id) => !requirements.includes(id));
  const missingHandlers = tools.filter((id) => !handlers.includes(id));
  const extraHandlers = handlers.filter((id) => !tools.includes(id));
  const emptyCallbacks = actions.filter((action) => action.implementation === 'missing').map((action) => action.id);
  const duplicateActionIds = [...new Set(actions.map((action) => action.id).filter((id, index, list) => list.indexOf(id) !== index))];
  const duplicateTestIdList = duplicateTestIds(actions);
  const unreachable = unreachableRoutes(root, audit.routes);
  const missingRouteMappings = audit.checks.missingMappings || [];
  const unresolvedRouteMappings = audit.checks.unresolvedMappings || [];
  const gaps = {
    missingManifest, unknownManifest, duplicateRoutes, undocumentedTools, missingHandlers, extraHandlers,
    missingRouteMappings, unresolvedRouteMappings, emptyCallbacks, duplicateActionIds,
    duplicateTestIds: duplicateTestIdList, unreachableRoutes: unreachable,
  };
  const implementation = { implemented: 0, partial: 0, missing: 0 };
  for (const route of routeRows) implementation[route.implementation] += 1;
  for (const tool of tools) implementation[handlers.includes(tool) ? 'implemented' : 'partial'] += 1;
  for (const action of actions) implementation[action.implementation] += 1;
  implementation.implemented += skills.builtinCount + skills.packs.skillCount + agents.length + ipc.handlers.length + shortcuts.length + widgets.length + menus.length;
  const ledgerRows = routeRows.length + tools.length + skills.builtinCount + skills.packs.packCount + (skills.packs.skills || []).length
    + actions.length + ipc.handlers.length + shortcuts.length + agents.length + widgets.length + menus.length;
  return {
    tool: 'scripts/audit/runtime-inventory.cjs', generatedAt: options.generatedAt || new Date().toISOString(),
    commit: options.commit || 'not-recorded',
    runtimeReach: runtimeVisited
      ? { compared: true, source: options.runtimeSource || 'runtime trace', visited: [...runtimeVisited], notReached: routeRows.filter((route) => route.runtimeReached === 'NO').map((route) => route.route) }
      : { compared: false, source: '', visited: [], notReached: [], note: 'No runtime trace supplied. Every route is untested until a real device, Windows or browser run records it.' },
    limitations: [
      'Static source extraction only. It does not open screens, press controls, run tools or prove a result.',
      'Every action, screen, tool and skill row starts UNVERIFIED. Real Android, Windows and web runs must add evidence.',
      'Implementation (implemented/partial/missing) is a static handler check, separate from verification. It is never a pass.',
      'Handler text is the source expression (including inline references), not a runtime trace. Shared components have route "shared".',
      'Q3 for unsupported platform features must be recorded as NOT APPLICABLE during real acceptance, not inferred here.',
      'Unreachable-route and duplicate-testID flags are text heuristics for review; check the source before changing code.',
    ],
    summary: {
      routes: routeRows.length, screensDeclared: screens.all.length, actions: actions.length, tools: tools.length,
      toolHandlers: handlers.length, declaredToolRequirements: requirements.length, builtinSkills: skills.builtinCount,
      packCount: skills.packs.packCount, packSkills: skills.packs.skillCount, packSkillsWithScripts: skills.packs.scriptSkills,
      packSkillEntries: (skills.packs.skills || []).length, agentDefaults: agents.length, widgets: widgets.length,
      menus: menus.length, desktopHandlers: ipc.handlers.length, desktopExposedChannels: ipc.exposed.length,
      keyboardShortcuts: shortcuts.length, ledgerRows,
      implementation,
      verification: { untested: ledgerRows, passed: 0, failed: 0, blocked: 0 },
      gaps: Object.values(gaps).reduce((sum, list) => sum + (list ? list.length : 0), 0),
    },
    gaps,
    screens, tools, toolHandlers: handlers, declaredToolRequirements: requirements, skills, ipc, agents, widgets, menus,
    keyboardShortcuts: shortcuts, routes: routeRows, actions,
  };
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
  if ((inv.gaps.missingRouteMappings || []).length) errors.push(`Routes with missing screen mapping: ${inv.gaps.missingRouteMappings.join(', ')}`);
  if ((inv.gaps.unresolvedRouteMappings || []).length) warnings.push(`Routes with unresolved screen mapping: ${inv.gaps.unresolvedRouteMappings.join(', ')}`);
  if ((inv.gaps.duplicateActionIds || []).length) errors.push(`Duplicate action IDs: ${inv.gaps.duplicateActionIds.slice(0, 5).join(', ')}`);
  if ((inv.gaps.emptyCallbacks || []).length) warnings.push(`Controls with empty or unresolved handlers: ${inv.gaps.emptyCallbacks.length} (${inv.gaps.emptyCallbacks.slice(0, 3).join(', ')})`);
  if ((inv.gaps.duplicateTestIds || []).length) warnings.push(`Duplicate test IDs in one file: ${inv.gaps.duplicateTestIds.join(', ')}`);
  if ((inv.gaps.unreachableRoutes || []).length) warnings.push(`Routes not named outside the navigator or route types (review): ${inv.gaps.unreachableRoutes.join(', ')}`);
  return { ok: errors.length === 0, errors, warnings };
}

function parseArgs(argv) {
  const args = { json: false, check: false, out: '', csv: '', runtime: '', help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--json') args.json = true;
    else if (arg === '--check') args.check = true;
    else if (arg === '--help' || arg === '-h') args.help = true;
    else if (arg === '--out' || arg === '--csv' || arg === '--runtime') args[arg.slice(2)] = argv[++i] || '';
    else throw new Error(`Unknown option: ${arg}`);
  }
  return args;
}

/** Reads a runtime trace: a JSON array of route names or { visited: [route names] }. */
function readRuntimeVisited(file) {
  if (!file) return null;
  const raw = JSON.parse(fs.readFileSync(path.resolve(file), 'utf8'));
  const visited = Array.isArray(raw) ? raw : (raw && Array.isArray(raw.visited) ? raw.visited : null);
  if (!visited) throw new Error('Runtime trace must be an array of route names or { visited: [...] }');
  return visited.map(String);
}

function renderSummary(inv, checked) {
  const s = inv.summary;
  const impl = s.implementation || { implemented: 0, partial: 0, missing: 0 };
  const verification = s.verification || {};
  const untested = typeof verification.untested === 'number' ? verification.untested : 'n/a';
  const lines = [
    `Runtime inventory at ${inv.commit} (${inv.generatedAt})`,
    `Routes ${s.routes}; actions ${s.actions}; tools ${s.tools} (handlers ${s.toolHandlers}, requirements ${s.declaredToolRequirements}); skills ${s.builtinSkills}+${s.packSkills} pack skills (${s.packSkillsWithScripts} with scripts) across ${s.packCount} packs`,
    `Desktop IPC handlers ${s.desktopHandlers}; exposed channels ${s.desktopExposedChannels}; keyboard shortcuts ${s.keyboardShortcuts}; agents ${s.agentDefaults}; widgets ${s.widgets}; menus ${s.menus}; gaps ${s.gaps}`,
    `Ledger rows ${s.ledgerRows || 'n/a'}: implementation ${impl.implemented} implemented, ${impl.partial} partial, ${impl.missing} missing; verification untested ${untested} (no runtime evidence in this static run).`,
    `Runtime reach: ${inv.runtimeReach && inv.runtimeReach.compared ? `${inv.runtimeReach.visited.length} routes visited from ${inv.runtimeReach.source}; not reached ${inv.runtimeReach.notReached.length}` : 'not compared (no runtime trace supplied)'}.`,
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
  if (args.help) { io.log('Usage: node scripts/audit/runtime-inventory.cjs [--json] [--out file] [--csv file] [--runtime trace.json] [--check]'); return 0; }
  let runtimeVisited = null;
  try { runtimeVisited = readRuntimeVisited(args.runtime); } catch (error) { io.error(error.message); return 2; }
  const inv = buildInventory(ROOT, {
    commit: gitHead(ROOT), runtimeVisited, runtimeSource: args.runtime ? path.basename(args.runtime) : '',
  });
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
  actionImplementation, agentDefaults, widgetInventory, menuInventory, unreachableRoutes, readRuntimeVisited,
};

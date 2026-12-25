#!/usr/bin/env node
'use strict';
/**
 * Visual evidence validator CLI (audit F21/F28).
 *
 *   node scripts/visual-evidence.cjs [--json] [--strict] [--manifest file] [--commit sha]
 *   node scripts/visual-evidence.cjs --template [--out file]
 *
 * Default manifest: docs/release-evidence/visual-evidence.json. Without --strict the report shows pending coverage and
 * exits 0 when the manifest has no structural errors. --strict exits 1 until every route has real passing receipts.
 */
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { auditProject } = require('./audit-screen-navigation.cjs');
const { buildTemplate, validateEvidence, PLATFORMS, VIEWPORTS, THEMES } = require('./lib/visualEvidence.cjs');

const DEFAULT_MANIFEST = 'docs/release-evidence/visual-evidence.json';

function gitHead(root) {
  try { return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); }
  catch (_error) { return ''; }
}

function parseArgs(argv) {
  const args = { json: false, strict: false, template: false, manifest: '', out: '', commit: '', root: '' };
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    if (key === '--json') args.json = true;
    else if (key === '--strict') args.strict = true;
    else if (key === '--template') args.template = true;
    else if (key === '--manifest') args.manifest = argv[++i] || '';
    else if (key === '--out') args.out = argv[++i] || '';
    else if (key === '--commit') args.commit = argv[++i] || '';
    else if (key === '--root') args.root = argv[++i] || '';
  }
  return args;
}

function routesFor(root) {
  const audit = auditProject(root, { includeGit: false });
  return audit.routes.map((route) => route.name);
}

function main(argv = process.argv.slice(2), io = console) {
  const root = path.resolve(__dirname, '..');
  const args = parseArgs(argv);
  const workRoot = args.root ? path.resolve(args.root) : root;
  const routes = routesFor(workRoot);
  const manifestPath = path.resolve(workRoot, args.manifest || DEFAULT_MANIFEST);
  if (args.template) {
    const out = path.resolve(workRoot, args.out || args.manifest || DEFAULT_MANIFEST);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, `${JSON.stringify(buildTemplate(routes, { commit: args.commit || gitHead(workRoot) }), null, 2)}\n`);
    io.log(`Wrote pending visual evidence template for ${routes.length} routes to ${path.relative(workRoot, out)}`);
    return 0;
  }
  if (!fs.existsSync(manifestPath)) {
    io.error(`No visual evidence manifest at ${path.relative(workRoot, manifestPath)}. Create one with: node scripts/visual-evidence.cjs --template`);
    return 1;
  }
  let manifest;
  try { manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')); }
  catch (error) {
    io.error(`Could not read the visual evidence manifest: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
  const expectedCommit = args.commit || manifest.sourceCommit || gitHead(workRoot);
  const result = validateEvidence(manifest, { rootDir: workRoot, expectedRoutes: routes, expectedCommit, strict: args.strict });
  if (args.json) {
    io.log(JSON.stringify(Object.assign({ manifest: path.relative(workRoot, manifestPath) }, result), null, 2));
  } else {
    const s = result.summary;
    io.log(`Visual evidence at ${expectedCommit ? expectedCommit.slice(0, 12) : 'no commit'}: ${s.completeRoutes} of ${s.routes} routes complete; ${s.passingCells} of ${s.requiredCells} required platform/viewport/theme receipts pass; ${s.totalReceipts} receipts recorded.`);
    io.log(`Required per route: ${PLATFORMS.length} platforms x ${VIEWPORTS.length} viewports x ${THEMES.length} themes = ${s.requiredCombinations} combinations. Web screenshots are regression evidence only, never proof for installed Android or Windows.`);
    for (const warning of result.warnings) io.error(`WARNING: ${warning}`);
    for (const error of result.errors.slice(0, 40)) io.error(`ERROR: ${error}`);
    if (result.errors.length > 40) io.error(`ERROR: ${result.errors.length - 40} more errors not shown`);
  }
  return result.ok ? 0 : 1;
}

if (require.main === module) process.exitCode = main();

module.exports = { main, parseArgs, routesFor, DEFAULT_MANIFEST };

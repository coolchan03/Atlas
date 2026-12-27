// Writes docs/ATLAS_ROUTE_MATRIX.md: every routable screen (stack and registered routes) with the acceptance columns
// of the audit. Cells stay "not tested" until a real device check exists. Per-route evidence receipts live in
// docs/release-evidence/visual-evidence.json and are validated by scripts/visual-evidence.cjs.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { auditProject } = require('./audit-screen-navigation.cjs');
const { routeCoverage } = require('./lib/visualEvidence.cjs');

const root = path.resolve(__dirname, '..');
const out = path.join(root, 'docs/ATLAS_ROUTE_MATRIX.md');
const EVIDENCE_FILE = path.join(root, 'docs/release-evidence/visual-evidence.json');
const COLUMNS = ['route', 'reachable', 'controls checked', 'empty', 'error', 'compact portrait', 'compact landscape', 'tablet portrait', 'tablet landscape', 'TalkBack', 'light/dark', 'comments', 'commit', 'reviewer'];
const NOT = 'not tested';

function gitHead() {
  try { return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); }
  catch (_error) { return ''; }
}

function readEvidence(routes) {
  if (!fs.existsSync(EVIDENCE_FILE)) return { manifest: null, coverage: {}, summary: null };
  try {
    const manifest = JSON.parse(fs.readFileSync(EVIDENCE_FILE, 'utf8'));
    const head = gitHead();
    const coverage = routeCoverage(manifest, routes, { expectedCommit: head });
    const receipts = routes.reduce((sum, name) => sum + ((coverage[name] && coverage[name].receipts) || 0), 0);
    const complete = routes.filter((name) => coverage[name] && coverage[name].complete).length;
    return { manifest, coverage, summary: { routes: routes.length, complete, receipts, head } };
  } catch (_error) {
    return { manifest: null, coverage: {}, summary: null };
  }
}

function cellsFromEvidence(route, info, context) {
  if (!info || !info.complete) {
    return [route, ...COLUMNS.slice(1, 11).map(() => NOT), info && info.receipts ? `${info.receipts} receipt(s), evidence incomplete` : '', '', ''];
  }
  const routeEntry = context.manifest.routes[route];
  const receipts = ((routeEntry && routeEntry.receipts) || []).filter((receipt) => receipt.result === 'pass');
  const latest = receipts[receipts.length - 1] || {};
  const commit = String(latest.commit || context.head || '').slice(0, 12);
  return [route, ...COLUMNS.slice(1, 11).map(() => 'pass'), `evidence: ${receipts.length} receipts (${info.passing}/${info.required} required cells)`, commit, String(latest.tester || '')];
}

const audit = auditProject(root, { includeGit: false });
const routes = audit.routes.map((r) => r.name).sort();
const existing = new Map();
if (fs.existsSync(out)) {
  for (const line of fs.readFileSync(out, 'utf8').split('\n')) {
    const cells = line.split('|').slice(1, -1).map((c) => c.trim());
    if (cells.length === COLUMNS.length && !/^-+$/.test(cells[0]) && cells[0] !== 'route') existing.set(cells[0].replace(/~~/g, ''), cells);
  }
}
const evidence = readEvidence(routes);
const rows = routes.map((route) => {
  const kept = existing.get(route);
  if (kept && kept.slice(1, 11).some((cell) => cell !== NOT)) return kept;
  return cellsFromEvidence(route, evidence.coverage[route], { manifest: evidence.manifest, head: (evidence.summary && evidence.summary.head) || '' });
});
const removed = [...existing.keys()].filter((r) => !routes.includes(r)).map((r) => { const c = existing.get(r); return [`~~${r}~~`, ...c.slice(1, 11), 'route removed', c[12], c[13]]; });
const table = [COLUMNS, COLUMNS.map(() => '---'), ...rows, ...removed].map((c) => `| ${c.join(' | ')} |`).join('\n');
const evidenceLine = evidence.summary
  ? `Visual evidence: ${evidence.summary.complete} of ${evidence.summary.routes} routes are complete for commit ${evidence.summary.head ? evidence.summary.head.slice(0, 12) : 'unknown'}; ${evidence.summary.receipts} receipts recorded in \`docs/release-evidence/visual-evidence.json\`. Validate with \`node scripts/visual-evidence.cjs --strict\`. Web screenshots are web regression evidence only and never prove installed Android or Windows.`
  : 'Visual evidence manifest: `docs/release-evidence/visual-evidence.json` (create with `node scripts/visual-evidence.cjs --template`).';
fs.writeFileSync(out, `# Atlas route acceptance matrix\n\nOne row per routable screen (stack and registered routes). Every cell starts as "${NOT}". Fill a row in only after the route was checked on a real device: absence of a bug report is never a pass. A row can also be filled automatically only when the visual evidence manifest has a passing receipt for every required platform, viewport and theme.\nRegenerate with \`node scripts/route-matrix.cjs\`; rows you filled in are kept.\n\n${evidenceLine}\n\n${table}\n`);
console.log(`${routes.length} routes written to docs/ATLAS_ROUTE_MATRIX.md`);

#!/usr/bin/env node
'use strict';
/**
 * License inventory and skill-pack audit (audit F25).
 *
 * Reports:
 * - dependency license counts, missing license fields and copyleft packages from package-lock.json;
 * - each bundled skill pack's declared license, source and LICENSE file (per scripts/security/skill-pack-licenses.cjs);
 * - packs with no upstream license, missing files, mirrored script files or script mentions;
 * - the app's static script-execution boundary for skill packs (src/skills/packs.ts has no exec/eval; skillCapabilities
 *   marks skills that need scripts unavailable and never runs them).
 *
 * Usage:
 *   node scripts/security/license-inventory.cjs [--root .] [--json] [--out file] [--strict]
 * --strict exits 1 on any finding (missing license fields, copyleft review, unlicensed packs, manifest gaps or a
 * missing script-execution block). Without --strict it only reports.
 */
const fs = require('node:fs');
const path = require('node:path');
const MANIFEST = require('./skill-pack-licenses.cjs');

const ROOT = path.join(__dirname, '..', '..');
const SCRIPT_EXT = /\.(?:py|sh|js|mjs|cjs|ts|tsx|rb|pl|ps1|bat|cmd)$/i;
const SCRIPT_MENTION = /\bscripts\/[\w./-]+\.(?:py|sh|js|mjs|cjs|ts|rb|pl|ps1|bat|cmd)\b/gi;
const COPYLEFT = /\b(?:A?GPL|LGPL|MPL|EUPL|SSPL|CDDL|EPL)/i;

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function licenseText(value) {
  if (!value) return '';
  return Array.isArray(value) ? value.join(' OR ') : String(value);
}

function collectDependencyLicenses(rootDir) {
  const lock = readJson(path.join(rootDir, 'package-lock.json'));
  const packages = lock.packages && typeof lock.packages === 'object' ? lock.packages : {};
  const counts = new Map();
  const missing = [];
  const copyleft = [];
  let total = 0;
  for (const [lockPath, entry] of Object.entries(packages)) {
    if (!lockPath) continue;
    total += 1;
    const license = licenseText(entry.license);
    const name = lockPath.slice(lockPath.lastIndexOf('node_modules/') + 'node_modules/'.length);
    if (!license) {
      missing.push({ path: lockPath, name, version: String(entry.version || ''), development: Boolean(entry.dev) });
      continue;
    }
    counts.set(license, (counts.get(license) || 0) + 1);
    if (COPYLEFT.test(license)) copyleft.push({ path: lockPath, name, version: String(entry.version || ''), license });
  }
  const licenses = [...counts.entries()].map(([license, count]) => ({ license, count })).sort((a, b) => b.count - a.count || a.license.localeCompare(b.license));
  return { total, licenses, missing, copyleft };
}

function embeddedScripts(file, packFile) {
  let parsed;
  try { parsed = readJson(file); } catch (_error) { return { embedded: [], parseError: true }; }
  const names = [];
  if (Array.isArray(parsed)) {
    for (const entry of parsed) {
      for (const resource of Array.isArray(entry && entry.resources) ? entry.resources : []) {
        const resourceName = String(resource && (resource.name || resource.path) || '');
        if (SCRIPT_EXT.test(resourceName)) names.push(resourceName);
      }
    }
  } else if (parsed && typeof parsed === 'object') {
    names.push(...Object.keys(parsed).filter((key) => SCRIPT_EXT.test(key)));
  }
  return { embedded: [...new Set(names)].sort().map((name) => ({ pack: packFile, file: name })), parseError: false };
}

function scriptMentions(file) {
  const text = fs.readFileSync(file, 'utf8');
  return [...new Set((text.match(SCRIPT_MENTION) || []).map((name) => name.toLowerCase()))].sort();
}

function auditSkillPacks(rootDir, manifest = MANIFEST) {
  const dir = path.join(rootDir, 'src/skills/packs');
  const present = fs.existsSync(dir) ? fs.readdirSync(dir).filter((name) => name.endsWith('.json')).sort() : [];
  const listed = new Set(manifest.packs.map((pack) => pack.file));
  const embedded = [];
  const packs = manifest.packs.map((pack) => {
    const file = path.join(dir, pack.file);
    const exists = fs.existsSync(file);
    const licenseFileExists = Boolean(pack.licenseFile) && fs.existsSync(path.join(dir, pack.licenseFile));
    let status = 'declared';
    if (!exists) status = 'pack-missing';
    else if (pack.licenseFile && !licenseFileExists) status = 'license-file-missing';
    else if (!pack.licenseFile) status = 'no-license-found';
    const scripts = exists ? embeddedScripts(file, pack.file) : { embedded: [], parseError: false };
    embedded.push(...scripts.embedded);
    const mentions = exists ? scriptMentions(file) : [];
    return {
      file: pack.file,
      title: pack.title,
      source: pack.source,
      license: pack.license,
      licenseFile: pack.licenseFile,
      licenseFileExists,
      exists,
      status,
      bytes: exists ? fs.statSync(file).size : 0,
      embeddedScriptFiles: scripts.embedded.length,
      scriptMentions: mentions.length,
    };
  });
  const execution = auditExecutionBoundary(rootDir);
  return {
    dir: path.relative(rootDir, dir).split(path.sep).join('/'),
    packCount: packs.length,
    packs,
    missingManifestEntries: present.filter((name) => !listed.has(name)),
    missingPackFiles: packs.filter((pack) => !pack.exists).map((pack) => pack.file),
    noLicensePacks: packs.filter((pack) => pack.status === 'no-license-found').map((pack) => pack.file),
    missingLicenseFiles: packs.filter((pack) => pack.status === 'license-file-missing').map((pack) => pack.file),
    embeddedScriptFiles: embedded,
    packsWithEmbeddedScripts: [...new Set(embedded.map((item) => item.pack))],
    packsWithScriptMentions: packs.filter((pack) => pack.scriptMentions > 0).map((pack) => pack.file),
    execution,
  };
}

/** Static check of the app paths that load skill packs and decide whether their scripts can run. */
function auditExecutionBoundary(rootDir) {
  const loaderPath = path.join(rootDir, 'src/skills/packs.ts');
  const capabilityPath = path.join(rootDir, 'src/skills/skillCapabilities.ts');
  const loader = fs.existsSync(loaderPath) ? fs.readFileSync(loaderPath, 'utf8') : '';
  const capabilities = fs.existsSync(capabilityPath) ? fs.readFileSync(capabilityPath, 'utf8') : '';
  const loaderTokens = ['child_process', 'execSync', 'execFile', 'spawn(', 'eval(', 'new Function'].filter((token) => loader.includes(token));
  return {
    loader: 'src/skills/packs.ts',
    loaderExists: Boolean(loader),
    loaderExecutionTokens: loaderTokens,
    scriptCapabilityFile: 'src/skills/skillCapabilities.ts',
    capabilityExists: Boolean(capabilities),
    scriptsBlockedInCapabilities: /does not install or run skill scripts/.test(capabilities),
  };
}

function collectLicenseInventory(options = {}) {
  const rootDir = path.resolve(options.rootDir || ROOT);
  const dependencies = collectDependencyLicenses(rootDir);
  const skillPacks = auditSkillPacks(rootDir, options.manifest || MANIFEST);
  const findings = [];
  if (dependencies.missing.length) findings.push(`${dependencies.missing.length} installed package(s) have no license field in package-lock.json.`);
  if (dependencies.copyleft.length) findings.push(`${dependencies.copyleft.length} package(s) carry a copyleft license; review distribution terms.`);
  for (const file of skillPacks.missingManifestEntries) findings.push(`Skill pack ${file} is not listed in scripts/security/skill-pack-licenses.cjs.`);
  for (const file of skillPacks.missingPackFiles) findings.push(`Skill pack ${file} listed in the manifest is missing from ${skillPacks.dir}.`);
  for (const file of skillPacks.missingLicenseFiles) findings.push(`Skill pack ${file} declares a LICENSE file that is missing.`);
  for (const file of skillPacks.noLicensePacks) findings.push(`Skill pack ${file} has no upstream license file; legal review or removal is open.`);
  if (!skillPacks.execution.loaderExists) findings.push('Skill pack loader src/skills/packs.ts is missing.');
  if (skillPacks.execution.loaderExecutionTokens.length) findings.push(`Skill pack loader contains execution tokens: ${skillPacks.execution.loaderExecutionTokens.join(', ')}.`);
  if (!skillPacks.execution.scriptsBlockedInCapabilities) findings.push('Skill capabilities no longer declare that skill scripts are not run.');
  return {
    generatedAt: options.generatedAt || new Date().toISOString(),
    dependencies,
    skillPacks,
    findings,
    strictFindingCount: findings.length,
  };
}

function renderLicenseInventory(report) {
  const lines = [];
  lines.push(`License inventory (${report.generatedAt})`);
  lines.push('');
  const dependencies = report.dependencies;
  const topLicenses = dependencies.licenses.slice(0, 8).map((item) => `${item.license} (${item.count})`).join(', ');
  const missingNames = dependencies.missing.map((item) => `${item.name}@${item.version}`).join(', ');
  const missingText = dependencies.missing.length ? ` (${missingNames})` : '';
  lines.push(`Dependencies: ${dependencies.total} packages tracked in package-lock.json.`);
  lines.push(`Top licenses: ${topLicenses}.`);
  lines.push(`Missing license fields: ${dependencies.missing.length}${missingText}.`);
  lines.push(`Copyleft licenses flagged for review: ${dependencies.copyleft.length}.`);
  for (const item of dependencies.copyleft) lines.push(`  - ${item.name}@${item.version}: ${item.license} (${item.path})`);
  lines.push('');
  const packs = report.skillPacks;
  lines.push(`Skill packs: ${packs.packCount} per manifest, ${packs.noLicensePacks.length} with no upstream license, ${packs.missingLicenseFiles.length} missing declared license files.`);
  for (const pack of packs.packs) {
    let licenseFileText = 'not found upstream';
    if (pack.licenseFile) licenseFileText = `${pack.licenseFile}${pack.licenseFileExists ? ' present' : ' MISSING'}`;
    lines.push(`  - ${pack.file}: ${pack.license}; LICENSE ${licenseFileText}; source ${pack.source}`);
  }
  const embeddedPacks = packs.packsWithEmbeddedScripts.join(', ') || 'none';
  lines.push(`Embedded script files kept as text: ${packs.embeddedScriptFiles.length} across ${packs.packsWithEmbeddedScripts.length} pack(s) (${embeddedPacks}).`);
  const mentionPacks = packs.packsWithScriptMentions.join(', ') || 'none';
  lines.push(`Packs whose text mentions scripts/: ${packs.packsWithScriptMentions.length} (${mentionPacks}).`);
  const execution = packs.execution;
  const loaderText = execution.loaderExecutionTokens.length ? `execution tokens (${execution.loaderExecutionTokens.join(', ')})` : 'no execution call';
  lines.push(`Execution boundary: loader ${execution.loader} has ${loaderText}; skillCapabilities blocks skill scripts: ${execution.scriptsBlockedInCapabilities ? 'yes' : 'NO'}.`);
  lines.push('');
  lines.push(`Findings (${report.findings.length}):`);
  for (const finding of report.findings) lines.push(`  - ${finding}`);
  lines.push('');
  lines.push(`This inventory is a review record, not a legal clearance. ${report.skillPacks.noLicensePacks.length} pack(s) with no upstream license are called out above.`);
  return lines.join('\n');
}

function parseArgs(argv) {
  const args = { rootDir: ROOT, json: false, out: '', strict: false };
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    if (key === '--root') args.rootDir = path.resolve(argv[++i] || '');
    else if (key === '--json') args.json = true;
    else if (key === '--out') args.out = path.resolve(argv[++i] || '');
    else if (key === '--strict') args.strict = true;
  }
  return args;
}

function main(argv) {
  const args = parseArgs(argv);
  const report = collectLicenseInventory({ rootDir: args.rootDir });
  const text = args.json ? `${JSON.stringify(report, null, 2)}\n` : `${renderLicenseInventory(report)}\n`;
  if (args.out) {
    fs.mkdirSync(path.dirname(args.out), { recursive: true });
    fs.writeFileSync(args.out, text);
    console.error(`Wrote ${path.relative(process.cwd(), args.out)}.`);
  } else {
    process.stdout.write(text);
  }
  if (args.strict && report.strictFindingCount > 0) {
    console.error(`ERROR: strict license inventory found ${report.strictFindingCount} finding(s): ${report.findings.join(' ')}`);
    process.exit(1);
  }
}

if (require.main === module) main(process.argv.slice(2));

module.exports = { auditExecutionBoundary, auditSkillPacks, collectDependencyLicenses, collectLicenseInventory, embeddedScripts, parseArgs, renderLicenseInventory, scriptMentions };

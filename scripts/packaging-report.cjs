#!/usr/bin/env node
'use strict';
/**
 * Packaging hygiene report (audit E09).
 *
 * Reads the build files and size inputs without changing them and prints what ships in a release: Android build
 * settings (R8/minify trial, ABI list, packaging options), desktop builder inputs, the bundled skill packs, lockfile
 * hashes and dependency duplicates. It records sizes and gives facts; it does not run a build and does not claim a
 * built artifact size. Optional budgets fail the command when a size is over them.
 *
 * Usage: node scripts/packaging-report.cjs [--json] [--root <dir>] [--budgets <file>]
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const MB = 1024 * 1024;

/** Default recording budgets. A null limit records the size only, like config/size-budgets.json. */
const DEFAULT_PACKAGING_BUDGETS = {
  skillsPacksMaxMB: 25,
  largestSkillPackMaxMB: 10,
  webDistMaxMB: null,
  desktopResourcesMaxMB: null,
  duplicatePackageNamesMax: null,
};

const objectOr = (value) => (value && typeof value === 'object' ? value : {});
const arrayOr = (value) => (Array.isArray(value) ? value : []);
const numberOr = (value, fallback) => (typeof value === 'number' && Number.isFinite(value) ? value : fallback);
const numberOrNull = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : null);

function firstGroup(pattern, text) {
  const match = pattern.exec(String(text || ''));
  return match ? match[1] : null;
}

const readText = (root, rel) => {
  try { return fs.readFileSync(path.join(root, rel), 'utf8'); } catch (_error) { return null; }
};

const readJson = (root, rel) => {
  const text = readText(root, rel);
  if (text === null) return null;
  try { return JSON.parse(text); } catch (_error) { return null; }
};

const sha256 = (root, rel) => {
  const text = readText(root, rel);
  return text === null ? null : crypto.createHash('sha256').update(text).digest('hex');
};

const exists = (root, rel) => fs.existsSync(path.join(root, rel));

function directorySize(dir) {
  let bytes = 0;
  let files = 0;
  const walk = (current) => {
    let entries;
    try { entries = fs.readdirSync(current, { withFileTypes: true }); } catch (_error) { return; }
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile()) {
        try { bytes += fs.statSync(full).size; files += 1; } catch (_error) { /* file vanished while reading */ }
      }
    }
  };
  walk(dir);
  return { bytes, files };
}

/** Reads the Android release settings this report checks: version, R8/minify, packaging and lean-build flags. */
function parseGradleBuild(text) {
  const source = String(text || '');
  const baseCode = firstGroup(/atlasBaseVersionCode\s*=\s*(\d+)/, source);
  const proguardDefault = firstGroup(/enableProguardInReleaseBuilds\s*=\s*(true|false)/, source);
  const rawAbiFilters = firstGroup(/abiFilters\s+([^\n]+)/, source);
  return {
    versionName: firstGroup(/versionName\s+"([^"]+)"/, source),
    baseVersionCode: baseCode ? Number(baseCode) : null,
    versionCodeUsesBuildOffset: /project\.hasProperty\('atlasBuild'\)/.test(source),
    minifyEnabledDefault: proguardDefault === 'true',
    minifyTrialFlag: /def\s+atlasMinifyTrial\s*=/.test(source),
    minifyEnabledExpression: /minifyEnabled\s+enableProguardInReleaseBuilds\s*\|\|\s*atlasMinifyTrial/.test(source),
    shrinkResourcesTrial: /shrinkResources\s+atlasMinifyTrial/.test(source),
    legacyJniPackaging: /useLegacyPackaging\s*=\s*true/.test(source),
    englishOnlyResources: /localeFilters\s*\+=\s*\['en'\]/.test(source),
    noCompressGguf: /noCompress\s+'gguf'/.test(source),
    leanNpuChipFlag: /atlasQnnChip/.test(source),
    noNpuFlag: /atlasNoNpu/.test(source),
    abiSplits: /splits\s*\{/.test(source),
    abiFilters: rawAbiFilters ? rawAbiFilters.trim() : null,
    excludesBuildMetadata: /META-INF\/\*\.version/.test(source),
  };
}

/** Reads android/gradle.properties values this report checks. */
function parseGradleProperties(text) {
  const values = {};
  for (const line of String(text || '').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const at = trimmed.indexOf('=');
    if (at > 0) values[trimmed.slice(0, at).trim()] = trimmed.slice(at + 1).trim();
  }
  const architectures = (values.reactNativeArchitectures || '').split(',').map((s) => s.trim()).filter(Boolean);
  return {
    architectures,
    newArchEnabled: values.newArchEnabled === 'true',
    hermesEnabled: values.hermesEnabled === 'true',
  };
}

/** Counts dependency names that appear with more than one version in a lockfile (npm lockfile v2/v3 `packages` map). */
function parseLockfile(text) {
  let lock;
  try { lock = JSON.parse(String(text || '')); } catch (_error) { return { ok: false, lockfileVersion: null, packageEntries: 0, duplicates: [] }; }
  const packages = objectOr(lock && lock.packages);
  const versions = new Map();
  let entries = 0;
  for (const key of Object.keys(packages)) {
    const meta = packages[key];
    if (!key || !meta || typeof meta !== 'object' || typeof meta.version !== 'string') continue;
    const marker = key.lastIndexOf('node_modules/');
    if (marker < 0) continue;
    const name = key.slice(marker + 'node_modules/'.length);
    if (!name || name.includes('/node_modules/')) continue;
    entries += 1;
    const set = versions.get(name) || new Set();
    set.add(meta.version);
    versions.set(name, set);
  }
  const duplicates = [...versions.entries()]
    .filter((entry) => entry[1].size > 1)
    .map((entry) => ({ name: entry[0], versions: [...entry[1]].sort() }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return { ok: true, lockfileVersion: lock.lockfileVersion === undefined ? null : lock.lockfileVersion, packageEntries: entries, duplicates };
}

const roundMB = (bytes) => Math.round((bytes / MB) * 100) / 100;

function skillPacks(root) {
  const dir = path.join(root, 'src/skills/packs');
  let entries = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
      .map((entry) => ({ name: entry.name, bytes: fs.statSync(path.join(dir, entry.name)).size }))
      .sort((a, b) => b.bytes - a.bytes || a.name.localeCompare(b.name));
  } catch (_error) { /* no packs */ }
  return { count: entries.length, totalBytes: entries.reduce((sum, entry) => sum + entry.bytes, 0), packs: entries };
}

function releaseApks(root) {
  const dir = path.join(root, 'android/app/build/outputs/apk/release');
  try {
    return fs.readdirSync(dir).filter((name) => name.endsWith('.apk'))
      .map((name) => {
        const bytes = fs.statSync(path.join(dir, name)).size;
        return { name, bytes, mb: roundMB(bytes) };
      });
  } catch (_error) { return []; }
}

function desktopReport(desktopPkg) {
  const build = objectOr(desktopPkg.build);
  const win = objectOr(build.win);
  const nsis = objectOr(build.nsis);
  const portable = objectOr(build.portable);
  const winTargets = arrayOr(win.target);
  return {
    exists: !!desktopPkg.name,
    version: desktopPkg.version || null,
    asar: build.asar === true,
    files: arrayOr(build.files),
    extraResources: arrayOr(build.extraResources).map((r) => `${objectOr(r).from || '?'} -> ${objectOr(r).to || '?'}`),
    winTargets: winTargets.map((t) => (typeof t === 'string' ? t : `${objectOr(t).target || '?'}:${arrayOr(objectOr(t).arch).join('+')}`)),
    artifactNames: { setup: nsis.artifactName || null, portable: portable.artifactName || null, flashDrive: win.artifactName || null },
    oneClick: nsis.oneClick === true,
  };
}

/** Reads everything the report needs from one project folder. Pure reads only; nothing is changed. */
function collectPackagingReport(root) {
  const pkg = readJson(root, 'package.json') || {};
  const desktopPkg = readJson(root, 'desktop/package.json') || {};
  const lock = parseLockfile(readText(root, 'package-lock.json'));
  const gradle = parseGradleBuild(readText(root, 'android/app/build.gradle'));
  const gradleProps = parseGradleProperties(readText(root, 'android/gradle.properties'));
  const packs = skillPacks(root);
  const webDist = directorySize(path.join(root, 'web/dist-desktop'));
  const desktopDist = directorySize(path.join(root, 'desktop/dist'));
  const llama = directorySize(path.join(root, 'desktop/resources/llama'));
  const sd = directorySize(path.join(root, 'desktop/resources/sd'));
  const sizeBudgets = objectOr(readJson(root, 'config/size-budgets.json'));
  const scripts = objectOr(pkg.scripts);
  return {
    project: {
      name: pkg.name || null,
      version: pkg.version || null,
      dependencies: Object.keys(objectOr(pkg.dependencies)).length,
      devDependencies: Object.keys(objectOr(pkg.devDependencies)).length,
      scripts: { knip: !!scripts.knip, depcruise: !!scripts.depcruise },
      pruningConfigs: { knip: exists(root, 'knip.json'), dependencyCruiser: exists(root, '.dependency-cruiser.js') },
    },
    android: Object.assign({}, gradle, {
      exists: exists(root, 'android/app/build.gradle'),
      architectures: gradleProps.architectures,
      newArchEnabled: gradleProps.newArchEnabled,
      hermesEnabled: gradleProps.hermesEnabled,
      builtApks: releaseApks(root),
    }),
    desktop: desktopReport(desktopPkg),
    skillsPacks: packs,
    sizes: {
      webDist: Object.assign({}, webDist, { present: webDist.files > 0, mb: roundMB(webDist.bytes) }),
      desktopDist: Object.assign({}, desktopDist, { present: desktopDist.files > 0, mb: roundMB(desktopDist.bytes) }),
      desktopResources: {
        llama: Object.assign({}, llama, { present: llama.files > 0, mb: roundMB(llama.bytes) }),
        sd: Object.assign({}, sd, { present: sd.files > 0, mb: roundMB(sd.bytes) }),
      },
    },
    dependencies: {
      lockfileVersion: lock.lockfileVersion,
      packageEntries: lock.packageEntries,
      duplicatePackageNames: lock.duplicates.length,
      duplicateExamples: lock.duplicates.slice(0, 8),
    },
    reproducibility: {
      lockfileSha256: sha256(root, 'package-lock.json'),
      desktopLockfileSha256: sha256(root, 'desktop/package-lock.json'),
      apkSizeGate: sizeBudgets.apkMaxMB === undefined ? null : { apkMaxMB: sizeBudgets.apkMaxMB },
    },
  };
}

/** Compares recorded sizes with a budget table. `null` limits are recorded only and never fail. */
function compareBudgets(report, budgets) {
  const limits = budgets || DEFAULT_PACKAGING_BUDGETS;
  const checks = [];
  const add = (item) => {
    const { id, label, actual, limit } = item;
    const hasLimit = typeof limit === 'number';
    const over = hasLimit && actual > limit;
    const unit = id.includes('MB') ? ' MB' : '';
    const message = hasLimit
      ? `${label}: ${actual}${unit} ${over ? `is over the ${limit}${unit} budget` : `is within the ${limit}${unit} budget`}.`
      : `${label}: ${actual}${unit} (recorded only; no budget set).`;
    checks.push({ id, label, actual, limit: hasLimit ? limit : null, ok: !over, message });
  };
  const packs = objectOr(report.skillsPacks);
  const sizes = objectOr(report.sizes);
  const resources = objectOr(sizes.desktopResources);
  const packList = arrayOr(packs.packs);
  add({ id: 'skillsPacksMaxMB', label: 'Skill packs total', actual: roundMB(numberOr(packs.totalBytes, 0)), limit: numberOrNull(limits.skillsPacksMaxMB) });
  add({ id: 'largestSkillPackMaxMB', label: 'Largest skill pack', actual: roundMB(numberOr(packList.length ? objectOr(packList[0]).bytes : 0, 0)), limit: numberOrNull(limits.largestSkillPackMaxMB) });
  add({ id: 'webDistMaxMB', label: 'Web desktop bundle', actual: numberOr(objectOr(sizes.webDist).mb, 0), limit: numberOrNull(limits.webDistMaxMB) });
  const resourcesMB = roundMB(numberOr(objectOr(resources.llama).bytes, 0) + numberOr(objectOr(resources.sd).bytes, 0));
  add({ id: 'desktopResourcesMaxMB', label: 'Desktop bundled model runtimes', actual: resourcesMB, limit: numberOrNull(limits.desktopResourcesMaxMB) });
  add({ id: 'duplicatePackageNamesMax', label: 'Duplicate package names', actual: numberOr(objectOr(report.dependencies).duplicatePackageNames, 0), limit: numberOrNull(limits.duplicatePackageNamesMax) });
  return { ok: checks.every((check) => check.ok), checks };
}

function packFindings(report) {
  const packs = objectOr(report.skillsPacks);
  const packList = arrayOr(packs.packs);
  if (packList.length === 0) return [];
  const largest = objectOr(packList[0]);
  return [
    `${packList.length} skill packs ship as JSON and total ${roundMB(numberOr(packs.totalBytes, 0))} MB. The largest is ${largest.name} at ${roundMB(numberOr(largest.bytes, 0))} MB (instruction text, loaded on demand).`,
    'Review: exclude packs the user does not need from install-time bundles, or check that the release bundler compresses them, before raising the pack budget.',
  ];
}

function androidFindings(report) {
  const android = objectOr(report.android);
  if (!android.exists) return [];
  const findings = [];
  findings.push(android.minifyEnabledDefault
    ? 'R8/Proguard is on by default for release builds.'
    : 'R8/Proguard is off by default for release builds; a trial flag (-PatlasMinify=true) enables minify and resource shrinking. It stays off until a phone test passes (docs/r8-trial.md).');
  const abis = arrayOr(android.architectures);
  findings.push(`${abis.length} ABIs are listed in android/gradle.properties (${abis.join(', ') || 'none'}); every release APK carries all of them unless it is built with -PreactNativeArchitectures.`);
  if (android.leanNpuChipFlag || android.noNpuFlag) findings.push('Lean build flags exist for NPU files (-PatlasQnnChip, -PatlasNoNpu); default builds keep every NPU generation.');
  if (android.legacyJniPackaging) findings.push('JNI libraries use legacy packaging (compressed, extracted on install); the trade-off is install size against libraries that must be real files to run.');
  const apks = arrayOr(android.builtApks);
  if (apks.length) findings.push(`Release APKs found locally: ${apks.map((a) => `${a.name} (${a.mb} MB)`).join(', ')}.`);
  else findings.push('No release APK exists in this checkout, so the built APK size is not measured by this report.');
  const gate = objectOr(objectOr(report.reproducibility).apkSizeGate);
  const noLimit = gate.apkMaxMB === null || gate.apkMaxMB === undefined;
  findings.push(noLimit ? 'The APK size gate records the size only (apkMaxMB is null in config/size-budgets.json).' : 'The APK size gate has a numeric budget.');
  return findings;
}

function desktopFindings(report) {
  const findings = [];
  const desktop = objectOr(report.desktop);
  const sizes = objectOr(report.sizes);
  const dist = objectOr(sizes.desktopDist);
  const resources = objectOr(sizes.desktopResources);
  if (desktop.exists) {
    const targets = arrayOr(desktop.winTargets).join(', ') || 'none';
    const extras = arrayOr(desktop.extraResources).join('; ') || 'none';
    findings.push(`Desktop package: asar is ${desktop.asar ? 'on' : 'off'}; targets ${targets}; extra resources: ${extras}.`);
    findings.push(dist.present ? `A desktop build folder exists (${dist.mb} MB); this is an unpacked folder, not an installer size.` : 'No desktop build folder exists in this checkout, so installer sizes are not measured here.');
    const llama = objectOr(resources.llama);
    const sd = objectOr(resources.sd);
    const runtimeMB = `Bundled runtimes: llama ${numberOr(llama.mb, 0)} MB, sd ${numberOr(sd.mb, 0)} MB.`;
    findings.push(llama.present || sd.present ? runtimeMB : 'Desktop model runtimes (resources/llama, resources/sd) are fetched at build time and are not present in this checkout.');
  }
  const webDist = objectOr(sizes.webDist);
  const webSize = `${numberOr(webDist.mb, 0)} MB in ${numberOr(webDist.files, 0)} files`;
  findings.push(`Web desktop bundle: ${webDist.present ? webSize : 'not built in this checkout'}.`);
  return findings;
}

function dependencyFindings(report) {
  const deps = objectOr(report.dependencies);
  const pruning = objectOr(objectOr(report.project).pruningConfigs);
  const lockVersion = deps.lockfileVersion === null || deps.lockfileVersion === undefined ? '?' : deps.lockfileVersion;
  const knip = pruning.knip ? 'yes' : 'no';
  const depcruise = pruning.dependencyCruiser ? 'yes' : 'no';
  return [
    `${numberOr(deps.duplicatePackageNames, 0)} package name(s) have more than one version in package-lock.json (lockfile v${lockVersion}, ${numberOr(deps.packageEntries, 0)} entries). Pruning tools are configured (knip ${knip}, dependency-cruiser ${depcruise}) but this report does not remove dependencies.`,
    'Reproducibility: lockfile SHA-256 values are recorded in the report; the Android version code uses a fixed base plus an optional build offset. Toolchain versions and fetch scripts for native runtimes are outside this report.',
  ];
}

/** Plain findings from the report. Every statement is tied to a field the report read; no build size is guessed. */
function packagingFindings(report) {
  return [].concat(packFindings(report), androidFindings(report), desktopFindings(report), dependencyFindings(report));
}

function renderPackagingReport(report) {
  const project = objectOr(report.project);
  const android = objectOr(report.android);
  const desktop = objectOr(report.desktop);
  const sizes = objectOr(report.sizes);
  const resources = objectOr(sizes.desktopResources);
  const packs = objectOr(report.skillsPacks);
  const lines = [];
  lines.push(`Packaging report for ${project.name || 'project'} ${project.version || '(no version)'}`);
  lines.push(`Versions: package ${project.version || '?'}, Android ${android.versionName || '?'}, desktop ${desktop.version || '?'}`);
  lines.push('');
  lines.push('Sizes recorded from this checkout:');
  lines.push(`- Skill packs: ${numberOr(packs.count, 0)} files, ${roundMB(numberOr(packs.totalBytes, 0))} MB`);
  lines.push(`- Web desktop bundle: ${objectOr(sizes.webDist).present ? `${numberOr(objectOr(sizes.webDist).mb, 0)} MB` : 'not built here'}`);
  lines.push(`- Desktop build folder: ${objectOr(sizes.desktopDist).present ? `${numberOr(objectOr(sizes.desktopDist).mb, 0)} MB` : 'not built here'}`);
  lines.push(`- Desktop runtimes: llama ${objectOr(resources.llama).present ? `${numberOr(objectOr(resources.llama).mb, 0)} MB` : 'not fetched'}, sd ${objectOr(resources.sd).present ? `${numberOr(objectOr(resources.sd).mb, 0)} MB` : 'not fetched'}`);
  lines.push('');
  lines.push('Findings:');
  for (const finding of packagingFindings(report)) lines.push(`- ${finding}`);
  lines.push('');
  lines.push('Lockfile SHA-256:');
  lines.push(`- package-lock.json: ${objectOr(report.reproducibility).lockfileSha256 || 'missing'}`);
  lines.push(`- desktop/package-lock.json: ${objectOr(report.reproducibility).desktopLockfileSha256 || 'missing'}`);
  return lines.join('\n');
}

function main(argv) {
  const args = { json: false, root: path.join(__dirname, '..'), budgets: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--json') args.json = true;
    else if (argv[i] === '--root') args.root = path.resolve(argv[++i] || '.');
    else if (argv[i] === '--budgets') args.budgets = path.resolve(argv[++i] || '');
  }
  const report = collectPackagingReport(args.root);
  if (args.budgets) {
    const budgets = JSON.parse(fs.readFileSync(args.budgets, 'utf8'));
    const result = compareBudgets(report, budgets);
    if (args.json) process.stdout.write(`${JSON.stringify({ report, budgets: result }, null, 2)}\n`);
    else {
      process.stdout.write(`${renderPackagingReport(report)}\n\n${result.checks.map((c) => `${c.ok ? 'OK' : 'OVER'}: ${c.message}`).join('\n')}\n`);
    }
    if (!result.ok) process.exit(1);
    return;
  }
  if (args.json) process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  else process.stdout.write(`${renderPackagingReport(report)}\n`);
}

if (require.main === module) main(process.argv.slice(2));

module.exports = {
  DEFAULT_PACKAGING_BUDGETS, parseGradleBuild, parseGradleProperties, parseLockfile, directorySize,
  collectPackagingReport, compareBudgets, packagingFindings, renderPackagingReport, roundMB,
};

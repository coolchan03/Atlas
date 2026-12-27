'use strict';
/**
 * Visual evidence receipts for audit F21/F28. A receipt records one real check of one screen on one platform, viewport
 * and theme. Missing coverage stays pending; a "pass" receipt needs every check result plus a screenshot whose SHA-256
 * matches the file on disk. No function here opens a device or takes a screenshot.
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const MANIFEST_SCHEMA = 1;
const PLATFORMS = ['android', 'windows', 'web'];
const VIEWPORTS = ['portrait', 'landscape', 'fold', 'desktop-narrow', 'desktop-wide'];
const THEMES = ['light', 'dark'];
const CHECKS = [
  'scroll', 'horizontal', 'keyboard', 'back', 'close', 'search',
  'loading', 'empty', 'error', 'disabled', 'talkback', 'keyboard-nav',
];
const CHECK_RESULTS = ['pass', 'fail', 'blocked', 'not-applicable'];
const RECEIPT_RESULTS = ['pass', 'fail', 'blocked'];
const HASH_RE = /^[0-9a-f]{64}$/;
const DAY_MS = 86400000;

const sha256File = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

function coverageKey(platform, viewport, theme) {
  return `${platform}|${viewport}|${theme}`;
}

function requiredCombinations(options = {}) {
  const platforms = options.requirePlatforms || PLATFORMS;
  const viewports = options.requireViewports || VIEWPORTS;
  const themes = options.requireThemes || THEMES;
  const out = [];
  for (const platform of platforms) {
    for (const viewport of viewports) {
      for (const theme of themes) out.push(coverageKey(platform, viewport, theme));
    }
  }
  return out;
}

/** An empty, honest starting point: every route exists and nothing has been checked yet. */
function buildTemplate(routes, options = {}) {
  const names = [...new Set(routes)].filter(Boolean).sort();
  const entries = {};
  for (const name of names) entries[name] = { status: 'pending', receipts: [] };
  return {
    schema: MANIFEST_SCHEMA,
    note: 'Per-route visual evidence receipts. Empty receipts mean not checked on a real device. Web screenshots are web regression evidence only and never prove Android or Windows. Validate with node scripts/visual-evidence.cjs.',
    sourceCommit: options.commit || '',
    routes: entries,
  };
}

function validDate(value, now) {
  if (typeof value !== 'string' || !value.trim()) return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && time <= now + DAY_MS;
}

function validateReceiptEnums(where, receipt, ctx) {
  const errors = [];
  if (!PLATFORMS.includes(receipt.platform)) errors.push(`${where}: platform must be one of ${PLATFORMS.join(', ')}`);
  if (!VIEWPORTS.includes(receipt.viewport)) errors.push(`${where}: viewport must be one of ${VIEWPORTS.join(', ')}`);
  if (!THEMES.includes(receipt.theme)) errors.push(`${where}: theme must be light or dark`);
  if (!RECEIPT_RESULTS.includes(receipt.result)) errors.push(`${where}: result must be pass, fail or blocked`);
  if (ctx.requiredPlatforms && !ctx.requiredPlatforms.includes(receipt.platform)) errors.push(`${where}: platform ${receipt.platform} is not in the required platform set`);
  if (ctx.requiredViewports && !ctx.requiredViewports.includes(receipt.viewport)) errors.push(`${where}: viewport ${receipt.viewport} is not in the required viewport set`);
  if (ctx.requiredThemes && !ctx.requiredThemes.includes(receipt.theme)) errors.push(`${where}: theme ${receipt.theme} is not in the required theme set`);
  return errors;
}

function validateReceiptMeta(where, receipt, ctx) {
  const errors = [];
  if (typeof receipt.screenshotId !== 'string' || !receipt.screenshotId.trim()) errors.push(`${where}: screenshotId is required`);
  if (typeof receipt.tester !== 'string' || !receipt.tester.trim()) errors.push(`${where}: tester is required`);
  if (!validDate(receipt.date, ctx.now)) errors.push(`${where}: date must be a valid ISO date that is not in the future`);
  const commit = typeof receipt.commit === 'string' ? receipt.commit : '';
  if (!/^[0-9a-f]{7,40}$/i.test(commit)) {
    errors.push(`${where}: commit SHA is required`);
  } else if (ctx.expectedCommit && !receipt.commit.toLowerCase().startsWith(ctx.expectedCommit.toLowerCase().slice(0, 12))) {
    errors.push(`${where}: commit ${receipt.commit} does not match the expected commit ${ctx.expectedCommit}`);
  }
  return errors;
}

function validateReceiptChecks(where, receipt) {
  const errors = [];
  const checks = receipt.checks;
  if (!checks || typeof checks !== 'object' || Array.isArray(checks)) return [`${where}: checks must list every required check`];
  for (const name of Object.keys(checks)) {
    if (!CHECKS.includes(name)) errors.push(`${where}: unknown check "${name}"`);
    if (!CHECK_RESULTS.includes(checks[name])) errors.push(`${where}: check ${name} has an invalid result`);
  }
  if (receipt.result === 'pass') {
    for (const name of CHECKS) {
      if (checks[name] !== 'pass' && checks[name] !== 'not-applicable') errors.push(`${where}: pass receipt is missing a passing ${name} check`);
    }
  }
  return errors;
}

function validateReceiptScreenshot(where, receipt, ctx) {
  if (receipt.result !== 'pass' && !receipt.screenshotPath) return [];
  const errors = [];
  if (typeof receipt.screenshotPath !== 'string' || !receipt.screenshotPath.trim()) {
    errors.push(`${where}: screenshotPath is required`);
  } else if (!HASH_RE.test(String(receipt.screenshotSha256 || ''))) {
    errors.push(`${where}: screenshotSha256 must be a 64-character SHA-256 hex digest`);
  } else if (ctx.checkFiles) {
    const file = path.resolve(ctx.rootDir, receipt.screenshotPath);
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
      errors.push(`${where}: screenshot file not found: ${receipt.screenshotPath}`);
    } else if (sha256File(file) !== String(receipt.screenshotSha256).toLowerCase()) {
      errors.push(`${where}: screenshot SHA-256 does not match ${receipt.screenshotPath}`);
    }
  }
  return errors;
}

/** Validates one receipt. The first parameter already names the route and receipt number for error messages. */
function checkReceiptStructure(where, receipt, ctx) {
  if (!receipt || typeof receipt !== 'object' || Array.isArray(receipt)) return [`${where}: receipt must be an object`];
  return [].concat(
    validateReceiptEnums(where, receipt, ctx),
    validateReceiptMeta(where, receipt, ctx),
    validateReceiptChecks(where, receipt),
    validateReceiptScreenshot(where, receipt, ctx)
  );
}

/** Counts which routes have a passing receipt for every required platform, viewport and theme. */
function routeCoverage(manifest, expectedRoutes, options = {}) {
  const combos = requiredCombinations(options);
  const byRoute = {};
  const routes = manifest && manifest.routes && typeof manifest.routes === 'object' ? manifest.routes : {};
  for (const route of expectedRoutes) {
    const routeEntry = routes[route];
    const receipts = routeEntry && Array.isArray(routeEntry.receipts) ? routeEntry.receipts : [];
    const passed = new Set();
    for (const receipt of receipts) {
      if (!receipt || receipt.result !== 'pass') continue;
      if (options.expectedCommit && String(receipt.commit || '').toLowerCase().slice(0, 12) !== String(options.expectedCommit).toLowerCase().slice(0, 12)) continue;
      passed.add(coverageKey(receipt.platform, receipt.viewport, receipt.theme));
    }
    const covered = combos.filter((key) => passed.has(key));
    byRoute[route] = { receipts: receipts.length, passing: covered.length, required: combos.length, complete: combos.length > 0 && covered.length === combos.length };
  }
  return byRoute;
}

function validateRouteEntries(map, routeNames, ctx) {
  let totalReceipts = 0;
  const errors = [];
  const expectedSet = new Set(routeNames);
  for (const name of Object.keys(map)) if (!expectedSet.has(name)) errors.push(`Unknown route entry: ${name}`);
  for (const route of routeNames) {
    const entry = map[route];
    if (!entry) { errors.push(`Missing route entry: ${route}`); continue; }
    if (typeof entry !== 'object' || !Array.isArray(entry.receipts)) {
      errors.push(`route ${route}: receipts must be an array`);
      continue;
    }
    entry.receipts.forEach((receipt, index) => {
      totalReceipts += 1;
      errors.push(...checkReceiptStructure(`route ${route} receipt ${index}`, receipt, ctx));
    });
  }
  return { totalReceipts, errors };
}

function coverageErrors(input) {
  const { routeNames, map, pendingRoutes, combosCount } = input;
  const errors = [];
  const missing = routeNames.filter((route) => !map[route]);
  if (missing.length) errors.push(`Missing ${missing.length} route entries: ${missing.slice(0, 12).join(', ')}${missing.length > 12 ? '...' : ''}`);
  if (pendingRoutes.length) {
    errors.push(`Visual evidence incomplete: ${pendingRoutes.length} of ${routeNames.length} routes lack a passing receipt for all ${combosCount} platform/viewport/theme combinations: ${pendingRoutes.slice(0, 12).join(', ')}${pendingRoutes.length > 12 ? '...' : ''}`);
  }
  return errors;
}

/**
 * Validates a manifest. Structural errors always fail. Missing routes or missing coverage only fail with strict=true,
 * so a pending baseline can be committed and shown honestly before real device checks exist.
 */
function validateEvidence(manifest, options = {}) {
  const errors = [];
  const warnings = [];
  const rootDir = path.resolve(options.rootDir || process.cwd());
  const now = options.now instanceof Date ? options.now.getTime() : Number(options.now) || Date.now();
  const expectedRoutes = options.expectedRoutes || [];
  const requiredPlatforms = options.requirePlatforms || PLATFORMS;
  const requiredViewports = options.requireViewports || VIEWPORTS;
  const requiredThemes = options.requireThemes || THEMES;
  const ctx = { now, rootDir, expectedCommit: options.expectedCommit || '', checkFiles: options.checkFiles !== false, requiredPlatforms, requiredViewports, requiredThemes };
  const combos = requiredCombinations({ requirePlatforms: requiredPlatforms, requireViewports: requiredViewports, requireThemes: requiredThemes });
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    return { ok: false, errors: ['manifest must be a JSON object'], warnings, summary: emptySummary(expectedRoutes, options) };
  }
  if (manifest.schema !== MANIFEST_SCHEMA) errors.push(`manifest schema must be ${MANIFEST_SCHEMA}`);
  const map = manifest.routes;
  if (!map || typeof map !== 'object' || Array.isArray(map)) {
    errors.push('manifest routes must be an object keyed by route name');
    return { ok: false, errors, warnings, summary: emptySummary(expectedRoutes, options) };
  }
  const routeNames = expectedRoutes.length ? expectedRoutes : Object.keys(map).sort();
  const entryCheck = validateRouteEntries(map, routeNames, ctx);
  errors.push(...entryCheck.errors);
  const totalReceipts = entryCheck.totalReceipts;
  const coverage = routeCoverage(manifest, routeNames, { expectedCommit: ctx.expectedCommit, requirePlatforms: requiredPlatforms, requireViewports: requiredViewports, requireThemes: requiredThemes });
  const completeRoutes = routeNames.filter((route) => coverage[route] && coverage[route].complete);
  const pendingRoutes = routeNames.filter((route) => !coverage[route] || !coverage[route].complete);
  if (options.strict) errors.push(...coverageErrors({ routeNames, map, pendingRoutes, combosCount: combos.length }));
  else if (pendingRoutes.length) warnings.push(`${pendingRoutes.length} of ${routeNames.length} routes are still pending real-device visual evidence.`);
  const passingCells = Object.keys(coverage).reduce((sum, name) => sum + coverage[name].passing, 0);
  return {
    ok: errors.length === 0, errors, warnings,
    summary: { routes: routeNames.length, completeRoutes: completeRoutes.length, pendingRoutes: pendingRoutes.length, totalReceipts, requiredCombinations: combos.length, passingCells, requiredCells: routeNames.length * combos.length, strict: !!options.strict },
    coverage,
  };
}

function emptySummary(routes, options) {
  return {
    routes: routes.length, completeRoutes: 0, pendingRoutes: routes.length, totalReceipts: 0,
    requiredCombinations: requiredCombinations(options).length, passingCells: 0, requiredCells: 0, strict: !!options.strict,
  };
}

module.exports = {
  MANIFEST_SCHEMA, PLATFORMS, VIEWPORTS, THEMES, CHECKS, CHECK_RESULTS, RECEIPT_RESULTS,
  sha256File, coverageKey, requiredCombinations, buildTemplate, routeCoverage, validateEvidence,
};

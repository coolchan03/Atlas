#!/usr/bin/env node
'use strict';
/**
 * Web screenshot regression check (audit F28). Compares baseline screenshots with new ones and exits 1 on a missing
 * image, a size change or more differing pixels than allowed. Screenshots come from the web build only, so this is a
 * regression aid and not proof for installed Android or Windows.
 *
 *   node scripts/visual-diff.cjs --baseline <dir> --current <dir> [--out report.json] [--threshold 0.002] [--pixel-delta 12] [--json]
 */
const fs = require('node:fs');
const path = require('node:path');
const { comparePngBuffers } = require('./lib/imageDiff.cjs');

function pngFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.png'))
    .map((entry) => entry.name).sort();
}

function parseArgs(argv) {
  const args = { baseline: '', current: '', out: '', threshold: 0.002, pixelDelta: 12, json: false };
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    if (key === '--baseline') args.baseline = argv[++i] || '';
    else if (key === '--current') args.current = argv[++i] || '';
    else if (key === '--out') args.out = argv[++i] || '';
    else if (key === '--threshold') args.threshold = Number(argv[++i]);
    else if (key === '--pixel-delta') args.pixelDelta = Number(argv[++i]);
    else if (key === '--json') args.json = true;
  }
  return args;
}

function compareDirectories(baselineDir, currentDir, options = {}) {
  const thresholdRatio = Number.isFinite(options.threshold) ? options.threshold : 0.002;
  const pixelDelta = Number.isFinite(options.pixelDelta) ? options.pixelDelta : 12;
  const baseline = path.resolve(baselineDir);
  const current = path.resolve(currentDir);
  const errors = [];
  const missing = [];
  const extra = [];
  const results = [];
  if (!fs.existsSync(baseline)) errors.push(`Baseline folder not found: ${baselineDir}`);
  if (!fs.existsSync(current)) errors.push(`Current folder not found: ${currentDir}`);
  if (errors.length) return { ok: false, errors, missing, extra, results, thresholdRatio, pixelDelta };
  const baseFiles = pngFiles(baseline);
  const currentFiles = new Set(pngFiles(current));
  if (!baseFiles.length) errors.push(`Baseline folder has no PNG files: ${baselineDir}`);
  for (const name of baseFiles) {
    if (!currentFiles.has(name)) { missing.push(name); results.push({ name, ok: false, reason: 'missing in current' }); continue; }
    try {
      const comparison = comparePngBuffers(fs.readFileSync(path.join(baseline, name)), fs.readFileSync(path.join(current, name)), { thresholdRatio, pixelDelta });
      results.push(Object.assign({ name }, comparison));
      if (!comparison.ok) errors.push(comparison.sameSize ? `${name}: ${(comparison.diffRatio * 100).toFixed(2)}% of pixels changed (limit ${(thresholdRatio * 100).toFixed(2)}%)` : `${name}: size changed from ${comparison.width}x${comparison.height} to ${comparison.currentWidth}x${comparison.currentHeight}`);
    } catch (error) {
      results.push({ name, ok: false, reason: String(error instanceof Error ? error.message : error) });
      errors.push(`${name}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  for (const name of currentFiles) if (!baseFiles.includes(name)) extra.push(name);
  const failed = results.filter((r) => !r.ok).length;
  return { ok: errors.length === 0 && missing.length === 0, errors, missing, extra, results, failed, compared: results.length, thresholdRatio, pixelDelta };
}

function main(argv = process.argv.slice(2), io = console) {
  const args = parseArgs(argv);
  if (!args.baseline || !args.current) {
    io.error('Usage: node scripts/visual-diff.cjs --baseline <dir> --current <dir> [--out report.json]');
    return 2;
  }
  const report = compareDirectories(args.baseline, args.current, { threshold: args.threshold, pixelDelta: args.pixelDelta });
  if (args.out) {
    fs.writeFileSync(args.out, `${JSON.stringify(report, null, 2)}\n`);
  }
  if (args.json) io.log(JSON.stringify(report, null, 2));
  else {
    io.log('Web screenshot regression check only: this does not prove installed Android or Windows behaviour.');
    io.log(`Compared ${report.compared} screenshots against ${args.baseline}. Limit ${(report.thresholdRatio * 100).toFixed(2)}% of pixels.`);
    for (const error of report.errors) io.error(`FAIL: ${error}`);
    if (report.extra.length) io.log(`New screenshots not in baseline (not failures): ${report.extra.join(', ')}`);
    io.log(report.ok ? 'Result: no screenshot regression over the limit.' : `Result: ${report.failed} screenshot check(s) failed.`);
  }
  return report.ok ? 0 : 1;
}

if (require.main === module) process.exitCode = main();

module.exports = { compareDirectories, pngFiles, parseArgs, main };

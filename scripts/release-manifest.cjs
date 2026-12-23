#!/usr/bin/env node
'use strict';
/**
 * Release manifest CLI (audit H26).
 *
 * Usage:
 *   node scripts/release-manifest.cjs --channel preview [--input manifest.json] [--out docs/release-notes.md] [--json]
 *
 * Without --input it builds a manifest from the current git commit and branch, package.json version and the current
 * time; checks default to "not-run", so a generated file never claims a test passed. Use --input to supply real
 * changelog, known issues, migrations, tested devices, checks and rollback notes. Exits 1 when validation fails.
 */
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { buildReleaseManifest, validateReleaseManifest, formatReleaseNotes } = require('./lib/release-manifest.cjs');

function gitValue(root, args) {
  try { return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch (_error) { return ''; }
}

function packageVersion(root) {
  try { return JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version || ''; } catch (_error) { return ''; }
}

function parseArgs(argv) {
  const args = { channel: 'developer', input: null, out: null, json: false, version: '', commit: '', branch: '', builtAt: '' };
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];
    if (key === '--json') args.json = true;
    else if (key === '--channel') args.channel = argv[++i] || 'developer';
    else if (key === '--input') args.input = path.resolve(argv[++i] || '');
    else if (key === '--out') args.out = path.resolve(argv[++i] || '');
    else if (key === '--version') args.version = argv[++i] || '';
    else if (key === '--commit') args.commit = argv[++i] || '';
    else if (key === '--branch') args.branch = argv[++i] || '';
    else if (key === '--built-at') args.builtAt = argv[++i] || '';
  }
  return args;
}

function main(argv) {
  const root = path.join(__dirname, '..');
  const args = parseArgs(argv);
  let supplied = {};
  if (args.input) {
    try { supplied = JSON.parse(fs.readFileSync(args.input, 'utf8')); } catch (error) {
      console.error(`Could not read the manifest input: ${error instanceof Error ? error.message : String(error)}`);
      process.exit(1);
    }
  }
  const input = Object.assign({}, supplied, {
    version: args.version || supplied.version || packageVersion(root),
    channel: supplied.channel || args.channel,
    commit: args.commit || supplied.commit || gitValue(root, ['rev-parse', 'HEAD']),
    branch: args.branch || supplied.branch || gitValue(root, ['branch', '--show-current']),
    builtAt: args.builtAt || supplied.builtAt || new Date().toISOString(),
  });
  const manifest = buildReleaseManifest(input);
  const validation = validateReleaseManifest(manifest);
  const notes = formatReleaseNotes(manifest);
  if (args.json) process.stdout.write(`${JSON.stringify({ manifest, validation }, null, 2)}\n`);
  else process.stdout.write(`${notes}\n`);
  for (const warning of validation.warnings) console.error(`WARNING: ${warning}`);
  for (const error of validation.errors) console.error(`ERROR: ${error}`);
  if (!validation.ok) process.exit(1);
  if (args.out) {
    fs.writeFileSync(args.out, `${notes}\n`);
    console.error(`Wrote ${path.relative(root, args.out)}`);
  }
}

if (require.main === module) main(process.argv.slice(2));

module.exports = { parseArgs, main };

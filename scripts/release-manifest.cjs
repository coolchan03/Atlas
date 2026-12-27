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
const { inspectArtifact, resolveBuildStamp, formatStampLine } = require('./release/build-stamp.cjs');
const { readSigningFile } = require('./lib/provenance-manifest.cjs');

function gitValue(root, args) {
  try { return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch (_error) { return ''; }
}

function packageVersion(root) {
  try { return JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version || ''; } catch (_error) { return ''; }
}

const VALUE_FLAGS = {
  '--channel': 'channel', '--input': 'input', '--out': 'out', '--version': 'version', '--commit': 'commit',
  '--branch': 'branch', '--built-at': 'builtAt', '--platform': 'platform', '--artifact': 'artifact', '--signing': 'signing',
};
const PATH_FIELDS = new Set(['input', 'out', 'artifact', 'signing']);
const BOOL_FLAGS = { '--json': 'json', '--unsigned': 'unsigned', '--require-stamp': 'requireStamp', '--require-signature': 'requireSignature', '--require-verified': 'requireVerified' };

function parseArgs(argv) {
  const args = {
    channel: 'developer', input: null, out: null, json: false, version: '', commit: '', branch: '', builtAt: '', platform: '',
    artifact: '', signing: '', unsigned: false, requireStamp: false, requireSignature: false, requireVerified: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    const boolField = BOOL_FLAGS[key];
    if (boolField) { args[boolField] = true; continue; }
    const field = VALUE_FLAGS[key];
    if (!field) continue;
    const value = argv[++i] || '';
    if (field === 'channel') args.channel = value || 'developer';
    else if (PATH_FIELDS.has(field)) args[field] = value ? path.resolve(value) : (field === 'input' || field === 'out' ? null : '');
    else args[field] = value;
  }
  return args;
}

/** Attaches the exact artifact hash and source stamp; returns errors for missing or invalid evidence. */
function attachArtifactStamp(manifest, args) {
  const errors = [];
  if (args.requireStamp && !args.artifact) errors.push('--require-stamp needs --artifact <file> with a real built artifact.');
  let signing = null;
  if (args.signing) {
    try { signing = readSigningFile(args.signing); } catch (error) { errors.push(error instanceof Error ? error.message : String(error)); }
  }
  if (args.unsigned && args.signing) errors.push('--unsigned cannot be combined with --signing.');
  if (args.artifact) {
    try {
      const artifact = inspectArtifact(args.artifact);
      const stamp = resolveBuildStamp({
        source: 'build-script', version: manifest.version, build: manifest.build, channel: manifest.channel,
        commit: manifest.commit, branch: manifest.branch, builtAt: manifest.builtAt, platform: args.platform || manifest.platform,
        artifact: { name: artifact.name, bytes: artifact.bytes, sha256: artifact.sha256 },
        signing: signing || undefined, unsigned: args.unsigned && !signing, checks: manifest.checks,
      });
      manifest.artifact = stamp.artifact;
      manifest.sourceStamp = stamp;
      args._stamp = stamp;
    } catch (error) {
      errors.push(`Could not stamp artifact: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  if (args.requireSignature && (!args._stamp || args._stamp.signature.status !== 'verified')) {
    errors.push('--require-signature needs a valid --signing <file> with real signing provenance.');
  }
  if (args.requireVerified && (!args._stamp || args._stamp.provenance !== 'verified')) {
    errors.push('--require-verified needs an artifact stamp with commit, artifact hash, passing checks and signature state.');
  }
  return errors;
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
  const stampErrors = attachArtifactStamp(manifest, args);
  const validation = validateReleaseManifest(manifest);
  validation.errors.push(...stampErrors);
  validation.ok = validation.errors.length === 0;
  const stampLine = args._stamp ? `\n\n${formatStampLine(args._stamp)}` : '';
  const notes = `${formatReleaseNotes(manifest)}${stampLine}`;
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

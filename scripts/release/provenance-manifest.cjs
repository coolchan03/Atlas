#!/usr/bin/env node
'use strict';
/**
 * Build and verify a provenance manifest for one platform artifact set (audit F20).
 *
 * Generate (CI or local):
 *   node scripts/release/provenance-manifest.cjs --platform web --channel developer \
 *     --build 42 --commit <exact 40-char SHA> --branch <ref> --workflow "Build Atlas web (PWA)" \
 *     --run-id 123 --run-url https://github.com/owner/repo/actions/runs/123 \
 *     --artifact-dir web/dist --out provenance-manifest.json [--signing signing.json] [--checks "typecheck=pass"]
 *
 * Verify before upload or publish:
 *   node scripts/release/provenance-manifest.cjs --verify provenance-manifest.json \
 *     --artifacts-dir web/dist --expect-commit <exact 40-char SHA> [--require-all]
 *
 * Artifact files: --artifact-file <path> [more paths...] (or the --artifact alias) hashes files by basename.
 * --artifact-dir <dir> hashes a whole directory tree by relative path. Use one or the other, not both.
 */
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const {
  buildProvenanceManifest, validateProvenanceManifest, verifyProvenanceManifest, readSigningFile, SCHEMA,
} = require('../lib/provenance-manifest.cjs');

const ROOT = path.join(__dirname, '..', '..');

function gitValue(args) {
  try { return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch (_error) { return ''; }
}

function packageVersion() {
  try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version || ''; } catch (_error) { return ''; }
}

function parseChecks(raw) {
  const out = {};
  for (const part of String(raw || '').split(',')) {
    const [name, value] = part.split('=').map((item) => item && item.trim());
    if (name && value) out[name] = value;
  }
  return out;
}

function blankArgs() {
  return {
    platform: '', channel: 'developer', version: '', build: '', commit: '', branch: '', workflow: '',
    runId: '', runUrl: '', files: [], directories: [], out: '', signing: '', signed: null, builtAt: '',
    checks: '', verify: '', artifactsDir: '', expectCommit: '', requireAll: false, root: '',
  };
}

function readValue(argv, index, flag) {
  if (index + 1 >= argv.length) throw new Error(`${flag} needs a value.`);
  return { value: argv[index + 1], next: index + 1 };
}

function readInlineOrNext(argv, index, options) {
  if (options.inline !== null) return { value: options.inline, next: index };
  return readValue(argv, index, options.flag);
}

function readList(argv, index, inline) {
  if (inline !== null) return { values: [inline], next: index };
  const values = [];
  let next = index;
  while (next + 1 < argv.length && !argv[next + 1].startsWith('--')) { next += 1; values.push(argv[next]); }
  if (!values.length) throw new Error(`${argv[index]} needs at least one path.`);
  return { values, next };
}

function parseArgs(argv) {
  const args = blankArgs();
  const single = {
    '--platform': 'platform', '--channel': 'channel', '--version': 'version', '--build': 'build',
    '--commit': 'commit', '--branch': 'branch', '--workflow': 'workflow', '--run-id': 'runId',
    '--run-url': 'runUrl', '--out': 'out', '--signing': 'signing', '--built-at': 'builtAt',
    '--checks': 'checks', '--verify': 'verify', '--artifacts-dir': 'artifactsDir',
    '--expect-commit': 'expectCommit', '--root': 'root',
  };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    const eq = token.indexOf('=');
    const key = eq > 0 ? token.slice(0, eq) : token;
    const inline = eq > 0 ? token.slice(eq + 1) : null;
    if (key === '--artifact' || key === '--artifact-file') {
      const read = readList(argv, i, inline);
      args.files.push(...read.values);
      i = read.next;
    } else if (key === '--artifact-dir') {
      const read = readList(argv, i, inline);
      args.directories.push(...read.values);
      i = read.next;
    } else if (key === '--require-all' || key === '--require-complete') {
      args.requireAll = true;
    } else if (key === '--signed') {
      const read = readInlineOrNext(argv, i, { inline, flag: key });
      if (read.value !== 'true' && read.value !== 'false') throw new Error('--signed must be true or false.');
      args.signed = read.value === 'true';
      i = read.next;
    } else if (single[key]) {
      const read = readInlineOrNext(argv, i, { inline, flag: key });
      args[single[key]] = read.value;
      i = read.next;
    } else if (key.startsWith('--')) {
      throw new Error(`Unknown option: ${key}`);
    }
  }
  return args;
}

function writeFile(file, content) {
  const full = path.resolve(file);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
}

function checkGenerateArgs(args) {
  if (args.files.length && args.directories.length) throw new Error('Use --artifact-file or --artifact-dir, not both.');
  if (args.directories.length > 1) throw new Error('Use one --artifact-dir.');
  if (args.signed === true && !args.signing) throw new Error('--signed true needs --signing <file> with real signing provenance.');
  if (args.signed === false && args.signing) throw new Error('--signed false cannot be combined with --signing.');
}

function defaultIdentity(args) {
  return {
    commit: (args.commit || process.env.GITHUB_SHA || gitValue(['rev-parse', 'HEAD'])).toLowerCase(),
    branch: args.branch || process.env.GITHUB_REF_NAME || gitValue(['branch', '--show-current']),
    workflow: args.workflow || process.env.GITHUB_WORKFLOW || '',
    runId: args.runId || process.env.GITHUB_RUN_ID || '',
  };
}

function buildGenerateInput(args) {
  const identity = defaultIdentity(args);
  const signing = args.signing ? readSigningFile(path.resolve(args.signing)) : null;
  const artifactSource = args.directories.length ? { directory: args.directories[0] } : { files: args.files };
  const assigned = args.signed === true ? { signed: true } : {};
  return Object.assign({
    platform: args.platform,
    channel: args.channel,
    version: args.version || packageVersion(),
    build: args.build,
    commit: identity.commit,
    branch: identity.branch,
    workflow: identity.workflow,
    runId: identity.runId,
    runUrl: args.runUrl,
    builtAt: args.builtAt,
    checks: parseChecks(args.checks),
    signing,
  }, assigned, artifactSource);
}

function runGenerate(args) {
  checkGenerateArgs(args);
  const manifest = buildProvenanceManifest(buildGenerateInput(args), { rootDir: args.root || ROOT });
  const validation = validateProvenanceManifest(manifest);
  if (!validation.ok) throw new Error(validation.errors.join(' '));
  const output = `${JSON.stringify(manifest, null, 2)}\n`;
  if (args.out) writeFile(args.out, output);
  else process.stdout.write(output);
  const where = args.out ? ` written to ${args.out}` : '';
  console.log(`Provenance manifest${where}: ${manifest.platform} ${manifest.version} commit ${manifest.commit.slice(0, 12)} artifacts ${manifest.artifacts.length} signed ${manifest.signed ? 'yes' : 'no'}.`);
  return manifest;
}

function readManifest(file) {
  let raw;
  try { raw = JSON.parse(fs.readFileSync(path.resolve(file), 'utf8')); } catch (error) {
    throw new Error(`Could not read provenance manifest ${file}: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('The provenance manifest must be a JSON object.');
  return raw;
}

function runVerify(args) {
  const manifest = readManifest(args.verify);
  const result = verifyProvenanceManifest(manifest, {
    artifactsDir: args.artifactsDir, expectCommit: args.expectCommit, requireAll: args.requireAll,
  });
  for (const warning of result.warnings) console.error(`WARNING: ${warning}`);
  for (const error of result.errors) console.error(`ERROR: ${error}`);
  if (!result.ok) {
    console.error(`Provenance verification blocked: ${manifest.platform || 'unknown'} ${manifest.version || ''} commit ${String(manifest.commit || 'missing').slice(0, 12)}.`);
    return false;
  }
  console.log(`Provenance verification passed: ${manifest.platform} ${manifest.version} commit ${manifest.commit.slice(0, 12)} artifacts ${manifest.artifacts.length} signed ${manifest.signed ? 'yes' : 'no'}.`);
  return true;
}

function main(argv) {
  let args;
  try { args = parseArgs(argv); } catch (error) {
    console.error(`ERROR: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
  try {
    if (args.verify) {
      if (!runVerify(args)) process.exit(1);
      return;
    }
    if (!args.platform) throw new Error('--platform is required (android, web or windows) unless --verify is used.');
    runGenerate(args);
  } catch (error) {
    console.error(`ERROR: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}

if (require.main === module) main(process.argv.slice(2));

module.exports = { SCHEMA, parseArgs, parseChecks, runGenerate, runVerify, main };

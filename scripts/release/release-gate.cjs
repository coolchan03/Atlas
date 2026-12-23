#!/usr/bin/env node
'use strict';
/**
 * Release provenance gate (audit N16).
 *
 * Builds a release manifest for one platform and one channel from CI values plus an optional evidence file.
 * Stable builds must pass validation (all checks pass, a real device test, tested migrations, rollback notes and
 * changelog). Preview and developer builds are allowed with warnings. Nothing here invents evidence.
 *
 * Usage:
 *   node scripts/release/release-gate.cjs --platform android --channel stable \
 *     --build 42 --commit <sha> --branch <name> \
 *     --checks "typecheck=pass,lint=pass,unitTests=pass,integrationTests=pass" \
 *     --manifest-out release-manifest.json --notes-out release-notes.md \
 *     [--evidence docs/release-evidence/android.json] [--workflow "Build Atlantis APK"] [--run-url URL]
 *
 *   node scripts/release/release-gate.cjs --validate-only release-manifest.json --channel stable
 */
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { CHECK_NAMES, CHECK_STATUS, buildReleaseManifest, validateReleaseManifest, formatReleaseNotes } = require('../lib/release-manifest.cjs');

const ROOT = path.join(__dirname, '..', '..');
const EXAMPLE = 'scripts/release/release-evidence.example.json';

function gitValue(args) {
  try { return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch (_error) { return ''; }
}

function packageVersion() {
  try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version || ''; } catch (_error) { return ''; }
}

function parseArgs(argv) {
  const args = {
    platform: '', channel: 'developer', evidence: '', manifestOut: '', notesOut: '', checks: '', build: '',
    commit: '', branch: '', version: '', workflow: '', runUrl: '', validateOnly: '',
  };
  const map = {
    '--platform': 'platform', '--channel': 'channel', '--evidence': 'evidence', '--manifest-out': 'manifestOut',
    '--notes-out': 'notesOut', '--checks': 'checks', '--build': 'build', '--commit': 'commit', '--branch': 'branch',
    '--version': 'version', '--workflow': 'workflow', '--run-url': 'runUrl', '--validate-only': 'validateOnly',
  };
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];
    const eq = key.indexOf('=');
    const name = eq > 0 ? key.slice(0, eq) : key;
    const field = map[name];
    if (!field) continue;
    const value = eq > 0 ? key.slice(eq + 1) : (argv[++i] || '');
    args[field] = value;
  }
  return args;
}

/** Parses "lint=pass,unitTests=not-run" into a checks object, ignoring unknown names and invalid statuses. */
function parseChecks(raw) {
  const out = {};
  for (const part of String(raw || '').split(',')) {
    const [name, value] = part.split('=').map((item) => item && item.trim());
    if (CHECK_NAMES.includes(name) && CHECK_STATUS.includes(value)) out[name] = value;
  }
  return out;
}

function readEvidence(file) {
  if (!file) return { evidence: {}, error: '' };
  const full = path.resolve(ROOT, file);
  if (!fs.existsSync(full)) {
    return { evidence: {}, error: `Evidence file ${file} is missing. Copy ${EXAMPLE} to ${file} and fill in real results.` };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(full, 'utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('it is not a JSON object');
    return { evidence: parsed, error: '' };
  } catch (error) {
    return { evidence: {}, error: `Evidence file ${file} could not be read: ${error instanceof Error ? error.message : String(error)}.` };
  }
}

const firstValue = (values) => values.find((value) => value !== '' && value !== undefined && value !== null) || '';

function inputFor(args, evidence) {
  const platform = args.platform || 'unknown';
  const evidenceChecks = evidence.checks && typeof evidence.checks === 'object' ? evidence.checks : {};
  const checks = Object.assign({}, evidenceChecks, parseChecks(args.checks));
  return Object.assign({}, evidence, {
    platform,
    version: firstValue([args.version, evidence.version, packageVersion()]),
    channel: firstValue([args.channel, evidence.channel, 'developer']),
    build: firstValue([args.build, evidence.build]),
    commit: firstValue([args.commit, evidence.commit, process.env.GITHUB_SHA, gitValue(['rev-parse', 'HEAD'])]),
    branch: firstValue([args.branch, evidence.branch, process.env.GITHUB_REF_NAME, gitValue(['branch', '--show-current'])]),
    builtAt: firstValue([evidence.builtAt, new Date().toISOString()]),
    workflow: firstValue([args.workflow, evidence.workflow, process.env.GITHUB_WORKFLOW]),
    runUrl: firstValue([args.runUrl, evidence.runUrl]),
    checks,
  });
}

function platformDeviceError(manifest) {
  if (manifest.channel !== 'stable' || manifest.checks.deviceTests !== 'pass' || manifest.testedDevices.length === 0) return '';
  const passing = manifest.testedDevices.filter((device) => device.platform === manifest.platform && device.result === 'pass');
  if (passing.length === 0) return `Stable builds for ${manifest.platform} need at least one passing tested device on ${manifest.platform}.`;
  const incomplete = passing.some((device) => !device.scenario || (!device.logs && device.screenshots.length === 0));
  return incomplete ? `Stable ${manifest.platform} device tests need a scenario and at least one log or screenshot reference.` : '';
}

/** Builds the manifest from CI identity, evidence and CLI checks; returns errors/warnings from validation. */
function generate(args) {
  const platform = args.platform || 'unknown';
  const evidencePath = args.evidence || `docs/release-evidence/${platform}.json`;
  const { evidence, error } = readEvidence(evidencePath);
  const manifest = buildReleaseManifest(inputFor(args, evidence));
  const validation = validateReleaseManifest(manifest);
  const errors = [...validation.errors];
  const warnings = [...validation.warnings];
  if (error) (args.channel === 'stable' ? errors : warnings).push(error);
  const deviceError = platformDeviceError(manifest);
  if (deviceError) errors.push(deviceError);
  return { manifest, validation: { ok: errors.length === 0, errors, warnings }, notes: formatReleaseNotes(manifest) };
}

function writeFile(file, text) {
  if (!file) return;
  const full = path.resolve(ROOT, file);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, text);
}

function validateExisting(file, expectedChannel) {
  const full = path.resolve(ROOT, file);
  try {
    const raw = JSON.parse(fs.readFileSync(full, 'utf8'));
    const parsed = raw && raw.manifest && typeof raw.manifest === 'object' ? raw.manifest : raw;
    const manifest = buildReleaseManifest(parsed);
    const validation = validateReleaseManifest(manifest);
    const errors = [...validation.errors];
    const warnings = [...validation.warnings];
    if (expectedChannel && manifest.channel !== expectedChannel) {
      errors.push(`The manifest channel is "${manifest.channel}", but this publishing path needs "${expectedChannel}".`);
    }
    return { manifest, validation: { ok: errors.length === 0, errors, warnings } };
  } catch (error) {
    return { manifest: null, validation: { ok: false, errors: [`Could not read manifest ${file}: ${error instanceof Error ? error.message : String(error)}`], warnings: [] } };
  }
}

function report(result, quiet) {
  for (const warning of result.validation.warnings) console.error(`WARNING: ${warning}`);
  for (const error of result.validation.errors) console.error(`ERROR: ${error}`);
  if (!quiet) {
    const status = result.validation.ok ? 'passed' : 'blocked';
    console.log(`Release gate ${status}: ${result.manifest ? `${result.manifest.platform || 'unknown'} ${result.manifest.channel} ${result.manifest.version} (${result.manifest.commit.slice(0, 12)})` : 'no manifest'}.`);
  }
}

function main(argv) {
  const args = parseArgs(argv);
  if (args.validateOnly) {
    const result = validateExisting(args.validateOnly, args.channel);
    report(result, false);
    if (!result.validation.ok) process.exit(1);
    return;
  }
  if (!args.platform) {
    console.error('ERROR: --platform is required (android, ios, windows or web).');
    process.exit(1);
  }
  const result = generate(args);
  writeFile(args.manifestOut, `${JSON.stringify({ manifest: result.manifest, validation: result.validation }, null, 2)}\n`);
  writeFile(args.notesOut, `${result.notes}\n`);
  report(result, false);
  if (!result.validation.ok) process.exit(1);
}

if (require.main === module) main(process.argv.slice(2));

module.exports = { parseArgs, parseChecks, generate, validateExisting };

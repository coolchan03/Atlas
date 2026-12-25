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
const { inspectArtifact, resolveBuildStamp, evidenceStaleness, formatStampLine } = require('./build-stamp.cjs');
const { readSigningFile } = require('../lib/provenance-manifest.cjs');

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
    artifact: '', signing: '', unsigned: false, requireStamp: false, requireSignature: false, requireVerified: false,
  };
  const map = {
    '--platform': 'platform', '--channel': 'channel', '--evidence': 'evidence', '--manifest-out': 'manifestOut',
    '--notes-out': 'notesOut', '--checks': 'checks', '--build': 'build', '--commit': 'commit', '--branch': 'branch',
    '--version': 'version', '--workflow': 'workflow', '--run-url': 'runUrl', '--validate-only': 'validateOnly',
    '--artifact': 'artifact', '--signing': 'signing',
  };
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];
    const eq = key.indexOf('=');
    const name = eq > 0 ? key.slice(0, eq) : key;
    if (name === '--unsigned') { args.unsigned = true; continue; }
    if (name === '--require-stamp') { args.requireStamp = true; continue; }
    if (name === '--require-signature') { args.requireSignature = true; continue; }
    if (name === '--require-verified') { args.requireVerified = true; continue; }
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
const textValue = (value) => (typeof value === 'string' ? value.trim() : '');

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

function readGateSigning(args) {
  if (!args.signing) return { signing: null, error: '' };
  try { return { signing: readSigningFile(path.resolve(args.signing)), error: '' }; } catch (error) {
    return { signing: null, error: error instanceof Error ? error.message : String(error) };
  }
}

function attachGateArtifact(input) {
  const { manifest, args, signing } = input;
  try {
    const artifact = inspectArtifact(args.artifact);
    const stamp = resolveBuildStamp({
      source: 'build-script', version: manifest.version, build: manifest.build, channel: manifest.channel,
      commit: manifest.commit, branch: manifest.branch, builtAt: manifest.builtAt, platform: manifest.platform,
      artifact: { name: artifact.name, bytes: artifact.bytes, sha256: artifact.sha256 },
      signing: signing || undefined, unsigned: args.unsigned && !signing, checks: manifest.checks,
    });
    manifest.artifact = stamp.artifact;
    manifest.sourceStamp = stamp;
    return { stamp, errors: [] };
  } catch (error) {
    return { stamp: null, errors: [`Could not stamp artifact: ${error instanceof Error ? error.message : String(error)}`] };
  }
}

/** Attaches the exact artifact hash and source stamp to the manifest; returns fail-closed errors. */
function attachGateStamp(manifest, args) {
  const errors = [];
  const wanted = !!args.requireStamp || !!args.requireSignature || !!args.requireVerified || !!args.artifact || !!args.signing;
  if (args.requireStamp && !args.artifact) errors.push('--require-stamp needs --artifact <file> with a real built artifact.');
  if (!wanted) return errors;
  const { signing, error: signingError } = readGateSigning(args);
  if (signingError) errors.push(signingError);
  if (args.unsigned && args.signing) errors.push('--unsigned cannot be combined with --signing.');
  const attached = args.artifact ? attachGateArtifact({ manifest, args, signing }) : { stamp: null, errors: [] };
  errors.push(...attached.errors);
  const stamp = attached.stamp || null;
  if (args.requireSignature && (!stamp || stamp.signature.status !== 'verified')) {
    errors.push('--require-signature needs a valid --signing <file> with real signing provenance.');
  }
  if (args.requireVerified && (!stamp || stamp.provenance !== 'verified')) {
    errors.push('--require-verified needs an artifact stamp with commit, artifact hash, passing checks and signature state.');
  }
  return errors;
}

/** Builds the manifest from CI identity, evidence and CLI checks; returns errors/warnings from validation. */
function generate(args) {
  const safeArgs = args || {};
  const platform = safeArgs.platform || 'unknown';
  const evidencePath = safeArgs.evidence || `docs/release-evidence/${platform}.json`;
  const { evidence, error } = readEvidence(evidencePath);
  const manifest = buildReleaseManifest(inputFor(safeArgs, evidence));
  const validation = validateReleaseManifest(manifest);
  const errors = [...validation.errors];
  const warnings = [...validation.warnings];
  if (error) (safeArgs.channel === 'stable' ? errors : warnings).push(error);
  errors.push(...evidenceStaleness(evidence, { version: manifest.version, commit: manifest.commit }).errors);
  if (safeArgs.requireStamp || safeArgs.artifact || safeArgs.requireVerified || safeArgs.requireSignature) {
    const bound = !!(textValue(evidence.version) || textValue(evidence.commit) || (evidence.provenance && typeof evidence.provenance === 'object') || (evidence.sourceStamp && typeof evidence.sourceStamp === 'object'));
    if (!bound) errors.push('Release evidence has no version, commit, provenance or source-stamp binding; it cannot prove it belongs to this build.');
  }
  errors.push(...attachGateStamp(manifest, safeArgs));
  const deviceError = platformDeviceError(manifest);
  if (deviceError) errors.push(deviceError);
  const stampLine = manifest.sourceStamp ? `\n\n${formatStampLine(manifest.sourceStamp)}` : '';
  return { manifest, validation: { ok: errors.length === 0, errors, warnings }, notes: `${formatReleaseNotes(manifest)}${stampLine}` };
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
    const m = result.manifest;
    const label = m ? `${m.platform || 'unknown'} ${m.channel} ${m.version} (${m.commit.slice(0, 12)})` : 'no manifest';
    console.log(`Release gate ${status}: ${label}.`);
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

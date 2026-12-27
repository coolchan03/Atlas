#!/usr/bin/env node
'use strict';
/**
 * Source stamp for one exact build artifact (audit AG-020).
 * A stamp binds version, platform, exact 40-character source commit, artifact byte size and SHA-256,
 * explicit signature state and recorded checks. It never invents a pass or a signature: incomplete
 * fields stay unknown and leave the stamp unverified. Generate and verify:
 *   node scripts/release/build-stamp.cjs --source-only --platform android --commit <sha> --branch <ref> \
 *     --build <number> --app-stamp-out src/utils/buildStamp.generated.json   (run before the JS bundle is built)
 *   node scripts/release/build-stamp.cjs --platform android --artifact out/app.apk \
 *     --commit <sha> --branch <ref> --checks "typecheck=pass,lint=pass,unitTests=pass,integrationTests=pass,deviceTests=pass" \
 *     --signing signing.json --require-verified --out build-stamp.json [--app-stamp-out src/utils/buildStamp.generated.json]
 *   node scripts/release/build-stamp.cjs --verify build-stamp.json --artifact out/app.apk --expect-commit <sha>
 *   node scripts/release/build-stamp.cjs --verify-evidence docs/release-evidence/android.json --expect-version 0.0.605 --expect-commit <sha>
 */
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { CHECK_NAMES, CHECK_STATUS, readSigningFile } = require('../lib/provenance-manifest.cjs');

const SCHEMA = 'atlas.build-stamp.v1';
const PLATFORMS = ['android', 'windows', 'web'];
const COMMIT = /^[0-9a-f]{40}$/;
const SHA256 = /^[0-9a-f]{64}$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;
const text = (value) => (typeof value === 'string' ? value.trim() : '');
const isIsoDate = (value) => typeof value === 'string' && ISO_DATE.test(value) && !Number.isNaN(Date.parse(value));
const sha256File = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

function inspectArtifact(file) {
  const full = path.resolve(String(file || ''));
  if (!file || !fs.existsSync(full) || !fs.statSync(full).isFile()) throw new Error(`Artifact file not found: ${file || '(none)'}`);
  return { name: path.basename(full), path: full, bytes: fs.statSync(full).size, sha256: sha256File(full) };
}

function normalizeChecks(raw) {
  const input = raw && typeof raw === 'object' ? raw : {};
  const checks = {};
  for (const name of CHECK_NAMES) {
    const status = text(input[name]);
    checks[name] = CHECK_STATUS.includes(status) ? status : 'not-run';
  }
  return checks;
}

function parseChecks(raw) {
  const out = {};
  for (const part of String(raw || '').split(',')) {
    const [name, value] = part.split('=').map((item) => item && item.trim());
    if (CHECK_NAMES.includes(name) && CHECK_STATUS.includes(value)) out[name] = value;
  }
  return out;
}

/** A passing claim is accepted only when every recorded check is pass; a failing claim always wins. */
function computeGate(checks, claimed) {
  const claim = text(claimed).toLowerCase();
  const values = CHECK_NAMES.map((name) => checks[name]);
  if (values.includes('fail') || claim === 'fail') return 'fail';
  if (claim === 'not-run') return 'not-run';
  return values.every((value) => value === 'pass') ? 'pass' : 'not-run';
}

function normalizeArtifact(raw, warnings) {
  const source = raw.artifact && typeof raw.artifact === 'object' && !Array.isArray(raw.artifact) ? raw.artifact : null;
  const name = text(source ? source.name : raw.artifactName);
  const sha = text(source ? source.sha256 : raw.artifactSha256).toLowerCase();
  const byteInput = source ? source.bytes : raw.artifactBytes;
  const hasBytes = byteInput !== undefined && byteInput !== null && byteInput !== '';
  const bytes = typeof byteInput === 'number' && Number.isInteger(byteInput) ? byteInput : (/^\d+$/.test(text(byteInput)) ? Number(text(byteInput)) : NaN);
  if (!name && !sha && !hasBytes) return null;
  if (!name || !SHA256.test(sha) || !Number.isInteger(bytes) || bytes < 0) {
    warnings.push('Artifact name, byte size or SHA-256 is incomplete or invalid.');
    return null;
  }
  return { name, bytes, sha256: sha };
}

function validSigning(signing) {
  if (!signing || typeof signing !== 'object' || Array.isArray(signing)) return false;
  const cert = text(signing.certificateSha256).toLowerCase();
  return !!text(signing.scheme) && !!text(signing.verifier) && isIsoDate(text(signing.verifiedAt)) && !!text(signing.id) || (!!cert && SHA256.test(cert) && !!text(signing.scheme) && !!text(signing.verifier) && isIsoDate(text(signing.verifiedAt)));
}

function verifiedSignature(signing) {
  const cert = text(signing.certificateSha256).toLowerCase();
  const idPart = cert ? ` (cert ${cert.slice(0, 12)}…)` : ` (id ${text(signing.id)})`;
  const detail = `${text(signing.scheme)} checked by ${text(signing.verifier)}${idPart}`;
  const out = { status: 'verified', detail, scheme: text(signing.scheme), verifier: text(signing.verifier), verifiedAt: text(signing.verifiedAt) };
  if (cert) out.certificateSha256 = cert;
  if (text(signing.id)) out.id = text(signing.id);
  return out;
}

function normalizeSignature(input) {
  if (input.signing !== undefined && input.signing !== null) {
    if (validSigning(input.signing)) return verifiedSignature(input.signing);
    return { status: 'unknown', detail: 'Signing details are incomplete or invalid.' };
  }
  if (input.unsigned === true) return { status: 'unsigned', detail: 'The artifact is explicitly marked unsigned.' };
  const object = input.signature && typeof input.signature === 'object' ? input.signature : null;
  const status = (object ? text(object.status) : text(input.signatureStatus || input.signature)).toLowerCase();
  const detail = text(object ? object.detail : input.signatureDetail) || null;
  if (status === 'verified' && detail) return { status: 'verified', detail };
  if (status === 'verified') return { status: 'unknown', detail: 'A verified signature claim needs the verifier detail.' };
  if (status === 'unsigned') return { status: 'unsigned', detail: detail || 'The artifact is not signed.' };
  return { status: 'unknown', detail: detail || 'Signing state was not recorded.' };
}

function stampSource(raw) {
  const rawSource = text(raw.source);
  return rawSource === 'build-script' || rawSource === 'build-env' ? rawSource : 'unknown';
}

function stampIdentity(raw, warnings) {
  const rawCommit = text(raw.commit).toLowerCase();
  const commit = COMMIT.test(rawCommit) ? rawCommit : null;
  if (!rawCommit) warnings.push('The source commit is not recorded.');
  else if (!commit) warnings.push('The commit is not a 40-character hexadecimal SHA.');
  const rawBuiltAt = text(raw.builtAt);
  const builtAt = isIsoDate(rawBuiltAt) ? rawBuiltAt : null;
  if (!rawBuiltAt) warnings.push('The build time is not recorded.');
  else if (!builtAt) warnings.push('builtAt is not a real ISO date-time with a timezone.');
  const rawPlatform = text(raw.platform).toLowerCase();
  const platform = PLATFORMS.includes(rawPlatform) ? rawPlatform : 'unknown';
  if (platform === 'unknown') warnings.push('The artifact platform is not recorded.');
  return { commit, builtAt, platform };
}

function stampGate(raw, checks, warnings) {
  const gateStatus = computeGate(checks, raw.gateStatus);
  if (text(raw.gateStatus).toLowerCase() === 'pass' && gateStatus !== 'pass') {
    warnings.push('A passing gate claim was ignored because not every check is marked pass.');
  }
  return gateStatus;
}

function stampProvenance(input, warnings) {
  const signedOk = input.signature.status !== 'unknown' && (input.platform !== 'android' || input.signature.status === 'verified');
  const complete = input.source !== 'unknown' && !!input.commit && !!input.artifact && !!input.builtAt && input.platform !== 'unknown' && input.gateStatus === 'pass' && signedOk;
  if (complete) return 'verified';
  const any = !!(input.commit || input.artifact || input.builtAt || input.platform !== 'unknown' || input.branch || input.version || input.signature.status !== 'unknown' || Object.values(input.checks).some((value) => value !== 'not-run'));
  if (any) warnings.push('This stamp is not complete enough to verify provenance.');
  return any ? 'unverified' : 'unknown';
}

/** Normalizes any stamp input (generated file or build environment) without inventing missing evidence. */
function resolveBuildStamp(input = {}) {
  const raw = input && typeof input === 'object' ? input : {};
  const warnings = [];
  const source = stampSource(raw);
  const { commit, builtAt, platform } = stampIdentity(raw, warnings);
  const artifact = normalizeArtifact(raw, warnings);
  if (!artifact) warnings.push('The artifact name, size and SHA-256 are not recorded.');
  const checks = normalizeChecks(raw.checks);
  const gateStatus = stampGate(raw, checks, warnings);
  const signature = normalizeSignature(raw);
  if (signature.status === 'unknown') warnings.push('The signature state is not verified or explicitly unsigned.');
  const version = text(raw.version) || null;
  const branch = text(raw.branch) || null;
  const provenance = stampProvenance({ source, version, branch, commit, artifact, builtAt, platform, gateStatus, signature, checks }, warnings);
  return {
    schema: SCHEMA, source, version, build: raw.build === 0 ? '0' : text(raw.build) || null,
    channel: text(raw.channel).toLowerCase() || null, commit, branch, builtAt, platform, artifact, signature, checks, gateStatus, provenance, warnings,
  };
}

function envChecks(env) {
  const raw = text(env.ATLAS_BUILD_CHECKS);
  if (!raw) return {};
  const out = {};
  for (const part of raw.split(',')) {
    const [name, value] = part.split('=').map((item) => item && item.trim());
    if (name && value) out[name] = value;
  }
  return out;
}

/** Reads a build-time environment overlay. Unknown fields stay empty; nothing is inferred. */
function buildAppStampFromEnv(env = {}) {
  const e = env || {};
  const hasArtifact = !!(text(e.ATLAS_BUILD_ARTIFACT_NAME) || text(e.ATLAS_BUILD_ARTIFACT_SHA256) || text(e.ATLAS_BUILD_ARTIFACT_BYTES));
  return resolveBuildStamp({
    source: 'build-env',
    version: e.ATLAS_BUILD_VERSION, build: e.ATLAS_BUILD_NUMBER, channel: e.ATLAS_BUILD_CHANNEL,
    commit: e.ATLAS_BUILD_COMMIT, branch: e.ATLAS_BUILD_BRANCH, builtAt: e.ATLAS_BUILD_TIME, platform: e.ATLAS_BUILD_PLATFORM,
    artifact: hasArtifact ? { name: e.ATLAS_BUILD_ARTIFACT_NAME, bytes: e.ATLAS_BUILD_ARTIFACT_BYTES, sha256: e.ATLAS_BUILD_ARTIFACT_SHA256 } : null,
    signatureStatus: e.ATLAS_BUILD_SIGNATURE_STATUS, signatureDetail: e.ATLAS_BUILD_SIGNATURE_DETAIL,
    checks: envChecks(e), gateStatus: e.ATLAS_BUILD_GATE_STATUS,
  });
}

function packageVersion(root = path.join(__dirname, '..', '..')) {
  try { return JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version || ''; } catch (_error) { return ''; }
}

/** Builds a verified-input stamp for one artifact file. Missing artifact, commit or signature requirements throw. */
function composeStamp(input = {}) {
  const artifact = inspectArtifact(input.artifact);
  if (input.unsigned === true && input.signing) throw new Error('--unsigned cannot be combined with --signing.');
  const signing = typeof input.signing === 'string' && input.signing ? readSigningFile(path.resolve(input.signing)) : input.signing || null;
  const commit = text(input.commit).toLowerCase();
  if (!COMMIT.test(commit)) throw new Error('A 40-character commit SHA is required to stamp an artifact.');
  const expected = text(input.expectCommit).toLowerCase();
  if (expected && commit !== expected) throw new Error(`Commit ${commit} does not match the expected commit ${expected}.`);
  const stamp = resolveBuildStamp({
    source: 'build-script', version: input.version || packageVersion(), build: input.build, channel: input.channel || 'developer',
    commit, branch: input.branch, builtAt: text(input.builtAt) || new Date().toISOString(), platform: input.platform,
    artifact: { name: artifact.name, bytes: artifact.bytes, sha256: artifact.sha256 },
    signing: signing || undefined, unsigned: input.unsigned === true, checks: normalizeChecks(input.checks), gateStatus: input.gateStatus,
  });
  if (input.requirePass === true && stamp.gateStatus !== 'pass') throw new Error('Every recorded check must pass for this stamp.');
  if (input.requireSignature === true && stamp.signature.status !== 'verified') throw new Error('A verified signing provenance is required for this stamp.');
  if (input.requireVerified === true && stamp.provenance !== 'verified') throw new Error(`Build stamp is not verified: ${stamp.warnings.join(' ')}`);
  return { stamp, artifactPath: artifact.path };
}

/** Builds a source-only stamp for embedding in the app before its JS bundle is built. It never claims an artifact or signature. */
function composeSourceStamp(input = {}) {
  const platform = text(input.platform).toLowerCase();
  if (!PLATFORMS.includes(platform)) throw new Error('--platform is required (android, web or windows).');
  const commit = text(input.commit).toLowerCase();
  if (!COMMIT.test(commit)) throw new Error('A 40-character commit SHA is required to stamp the app source.');
  const expected = text(input.expectCommit).toLowerCase();
  if (expected && commit !== expected) throw new Error(`Commit ${commit} does not match the expected commit ${expected}.`);
  const stamp = resolveBuildStamp({
    source: 'build-script', version: input.version || packageVersion(), build: input.build, channel: input.channel || 'developer',
    commit, branch: input.branch, builtAt: text(input.builtAt) || new Date().toISOString(), platform,
  });
  return { stamp };
}

function checkStampClaims(stamp, normalized, errors) {
  if (stamp.schema !== undefined && stamp.schema !== SCHEMA) errors.push(`The build stamp schema must be ${SCHEMA}.`);
  if (!normalized.commit) errors.push('The stamp has no valid 40-character source commit.');
  if (!normalized.artifact) errors.push('The stamp has no valid artifact hash and size.');
  if (!normalized.builtAt) errors.push('The stamp has no valid build time.');
  if (normalized.platform === 'unknown') errors.push('The stamp has no valid platform.');
  if (stamp.provenance === 'verified' && normalized.provenance !== 'verified') {
    errors.push('The stamp claims verified provenance, but its checks, signature and artifact fields do not support that claim.');
  }
  if (stamp.gateStatus === 'pass' && normalized.gateStatus !== 'pass') {
    errors.push('The stamp claims a passing gate, but not every check is marked pass.');
  }
  if (stamp.signature && stamp.signature.status === 'verified' && normalized.signature.status !== 'verified') {
    errors.push('The stamp claims a verified signature without valid signing details.');
  }
}

function checkArtifactMatch(normalized, options, errors) {
  if (!options.artifactPath) {
    if (options.requireArtifact !== false) errors.push('An artifact file is required to verify a build stamp.');
    return;
  }
  let artifact = null;
  try { artifact = inspectArtifact(options.artifactPath); } catch (error) { errors.push(error.message); }
  if (!artifact || !normalized.artifact) return;
  if (artifact.sha256 !== normalized.artifact.sha256) errors.push(`Artifact SHA-256 mismatch for ${normalized.artifact.name}: stamp has ${normalized.artifact.sha256}, file has ${artifact.sha256}.`);
  if (artifact.bytes !== normalized.artifact.bytes) errors.push(`Artifact size mismatch for ${normalized.artifact.name}: stamp has ${normalized.artifact.bytes}, file has ${artifact.bytes}.`);
}

function checkExpectedIdentity(normalized, options, errors) {
  if (options.expectCommit) {
    const expected = text(options.expectCommit).toLowerCase();
    if (!COMMIT.test(expected)) errors.push('The expected commit must be a 40-character hexadecimal SHA.');
    else if (normalized.commit !== expected) errors.push(`The stamp commit ${normalized.commit || 'missing'} does not match the expected commit ${expected}.`);
  }
  if (options.expectVersion && text(options.expectVersion) !== (normalized.version || '')) {
    errors.push(`The stamp version ${normalized.version || 'missing'} does not match the expected version ${text(options.expectVersion)}.`);
  }
}

function checkStampRequirements(normalized, options, errors) {
  if (options.requireSignature === true && normalized.signature.status !== 'verified') errors.push('A verified signature is required.');
  if (options.requirePass === true && normalized.gateStatus !== 'pass') errors.push('All recorded checks must pass.');
  if (options.requireVerified === true && normalized.provenance !== 'verified') errors.push('Verified provenance is required.');
}

/** Verifies a stamp against the real artifact file and optional expected identity. Fails closed on gaps. */
function verifyBuildStamp(stamp, options = {}) {
  if (!stamp || typeof stamp !== 'object' || Array.isArray(stamp)) {
    return { ok: false, errors: ['The build stamp must be a JSON object.'], warnings: [] };
  }
  const normalized = resolveBuildStamp(stamp);
  const errors = [];
  const warnings = [...normalized.warnings];
  checkStampClaims(stamp, normalized, errors);
  if (normalized.signature.status === 'unknown') errors.push('The signature state is unknown; record a verified signature or mark the artifact explicitly unsigned.');
  if (normalized.provenance !== 'verified') warnings.push(`Provenance is ${normalized.provenance}, not verified.`);
  checkArtifactMatch(normalized, options, errors);
  checkExpectedIdentity(normalized, options, errors);
  checkStampRequirements(normalized, options, errors);
  return { ok: errors.length === 0, errors, warnings, stamp: normalized };
}

function evidenceIdentityErrors(evidence, identity) {
  const errors = [];
  const version = text(identity.version);
  const commit = text(identity.commit).toLowerCase();
  const evVersion = text(evidence.version);
  const evCommit = text(evidence.commit).toLowerCase();
  if (evVersion && version && evVersion !== version) errors.push(`Release evidence is stale: it is for version ${evVersion}, but this build is ${version}.`);
  if (evCommit && commit && evCommit !== commit) errors.push(`Release evidence is stale: it is for commit ${evCommit}, but this build is ${commit}.`);
  return errors;
}

function provenanceStalenessErrors(evidence, identity, errors) {
  const provenance = evidence.provenance && typeof evidence.provenance === 'object' ? evidence.provenance : null;
  if (!provenance) return;
  const version = text(identity.version);
  const commit = text(identity.commit).toLowerCase();
  const pCommit = text(provenance.commit).toLowerCase();
  if (pCommit && commit && pCommit !== commit) errors.push(`Release evidence provenance is stale: commit ${pCommit} does not match ${commit}.`);
  const pVersion = text(provenance.version);
  if (pVersion && version && pVersion !== version) errors.push(`Release evidence provenance is stale: version ${pVersion} does not match ${version}.`);
  if (!Array.isArray(provenance.artifacts) || !identity.artifactSha256) return;
  const wanted = text(identity.artifactSha256).toLowerCase();
  if (!provenance.artifacts.some((entry) => entry && text(entry.sha256).toLowerCase() === wanted)) {
    errors.push('Release evidence provenance is stale: it does not list the current artifact SHA-256.');
  }
}

function stampStalenessErrors(evidence, identity, errors) {
  const stamp = evidence.sourceStamp && typeof evidence.sourceStamp === 'object' ? evidence.sourceStamp : null;
  if (!stamp) return;
  const check = verifyBuildStamp(stamp, {
    artifactPath: identity.artifactPath, expectCommit: text(identity.commit).toLowerCase() || undefined,
    expectVersion: text(identity.version) || undefined, requireArtifact: !!identity.artifactPath,
    requireSignature: false, requirePass: false, requireVerified: false,
  });
  for (const error of check.errors) errors.push(`Release evidence source stamp: ${error}`);
}

/** Finds release evidence that describes another version/commit or contradicts its own provenance/stamp. */
function evidenceStaleness(evidence, identity = {}) {
  if (!evidence || typeof evidence !== 'object' || Array.isArray(evidence)) {
    return { stale: true, errors: ['The release evidence must be a JSON object.'] };
  }
  const errors = evidenceIdentityErrors(evidence, identity);
  provenanceStalenessErrors(evidence, identity, errors);
  stampStalenessErrors(evidence, identity, errors);
  return { stale: errors.length > 0, errors };
}

/** Strict evidence check for publishing: needs a real version/commit binding and never accepts stale evidence. */
function verifyEvidenceFile(evidence, identity = {}) {
  const version = text(identity.version);
  const commit = text(identity.commit).toLowerCase();
  const errors = [];
  if (!version) errors.push('An expected version is required to check release evidence.');
  if (!COMMIT.test(commit)) errors.push('An exact 40-character expected commit is required to check release evidence.');
  const result = evidenceStaleness(evidence, { version, commit });
  errors.push(...result.errors);
  const hasBinding = !!(text(evidence.version) || text(evidence.commit) || (evidence.provenance && typeof evidence.provenance === 'object') || (evidence.sourceStamp && typeof evidence.sourceStamp === 'object'));
  if (!hasBinding) errors.push('Release evidence has no version, commit, provenance or source-stamp binding; it cannot prove it belongs to this build.');
  return { ok: errors.length === 0, errors };
}

function formatStampLine(stamp) {
  const norm = resolveBuildStamp(stamp);
  const commit = norm.commit ? norm.commit.slice(0, 12) : 'not recorded';
  const artifact = norm.artifact ? `${norm.artifact.name} (${norm.artifact.sha256.slice(0, 12)}…)` : 'not stamped';
  return `Source stamp: ${norm.provenance}; commit ${commit}; artifact ${artifact}; signature ${norm.signature.status}; checks ${norm.gateStatus}.`;
}

function blankArgs() {
  return {
    platform: '', version: '', build: '', channel: 'developer', commit: '', branch: '', builtAt: '', workflow: '', runId: '',
    artifact: '', signing: '', unsigned: false, checks: '', gateStatus: '', out: '', appStampOut: '', sourceOnly: false,
    verify: '', verifyEvidence: '', expectCommit: '', expectVersion: '',
    requirePass: false, requireSignature: false, requireVerified: false,
  };
}

const VALUE_FLAGS = {
  '--platform': 'platform', '--version': 'version', '--build': 'build', '--channel': 'channel', '--commit': 'commit',
  '--branch': 'branch', '--built-at': 'builtAt', '--workflow': 'workflow', '--run-id': 'runId', '--artifact': 'artifact',
  '--signing': 'signing', '--checks': 'checks', '--gate-status': 'gateStatus', '--out': 'out', '--app-stamp-out': 'appStampOut',
  '--verify': 'verify', '--verify-evidence': 'verifyEvidence', '--expect-commit': 'expectCommit', '--expect-version': 'expectVersion',
};
const BOOL_FLAGS = { '--unsigned': 'unsigned', '--require-pass': 'requirePass', '--require-signature': 'requireSignature', '--require-verified': 'requireVerified', '--source-only': 'sourceOnly' };

function parseArgs(argv) {
  const args = blankArgs();
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    const eq = token.indexOf('=');
    const key = eq > 0 ? token.slice(0, eq) : token;
    const inline = eq > 0 ? token.slice(eq + 1) : null;
    if (VALUE_FLAGS[key]) {
      const value = inline !== null ? inline : argv[i + 1];
      if (value === undefined || (inline === null && String(value).startsWith('--'))) throw new Error(`${key} needs a value.`);
      args[VALUE_FLAGS[key]] = value;
      if (inline === null) i += 1;
    } else if (BOOL_FLAGS[key]) args[BOOL_FLAGS[key]] = true;
    else if (key.startsWith('--')) throw new Error(`Unknown option: ${key}`);
  }
  return args;
}

function writeJson(file, value) {
  const full = path.resolve(file);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, `${JSON.stringify(value, null, 2)}\n`);
  return full;
}

function runGenerateSourceStamp(args) {
  if (args.artifact) throw new Error('--source-only cannot be combined with --artifact.');
  if (args.signing || args.unsigned) throw new Error('--source-only cannot be combined with --signing or --unsigned.');
  if (args.requirePass || args.requireSignature || args.requireVerified) {
    throw new Error('--source-only cannot be combined with verification requirements.');
  }
  const env = process.env;
  const commit = args.commit || env.ATLAS_BUILD_COMMIT || env.GITHUB_SHA || '';
  const { stamp } = composeSourceStamp({
    platform: args.platform, version: args.version || env.ATLAS_BUILD_VERSION || packageVersion(), build: args.build,
    channel: args.channel, commit, branch: args.branch || env.ATLAS_BUILD_BRANCH || env.GITHUB_REF_NAME || '',
    builtAt: args.builtAt, expectCommit: args.expectCommit,
  });
  if (args.out) writeJson(args.out, stamp);
  if (args.appStampOut) writeJson(args.appStampOut, stamp);
  if (!args.out && !args.appStampOut) process.stdout.write(`${JSON.stringify(stamp, null, 2)}\n`);
  else console.log(`App source stamp: ${stamp.platform} ${stamp.version || 'version unknown'} commit ${stamp.commit.slice(0, 12)} provenance ${stamp.provenance}.`);
  return stamp;
}

function runGenerate(args) {
  if (!args.platform) throw new Error('--platform is required (android, web or windows).');
  if (!args.artifact) throw new Error('--artifact is required to stamp one exact artifact file.');
  const env = process.env;
  const commit = args.commit || env.ATLAS_BUILD_COMMIT || env.GITHUB_SHA || '';
  const checks = normalizeChecks(Object.assign(parseChecks(env.ATLAS_BUILD_CHECKS), parseChecks(args.checks)));
  const { stamp } = composeStamp({
    platform: args.platform, version: args.version || env.ATLAS_BUILD_VERSION || packageVersion(), build: args.build,
    channel: args.channel, commit, branch: args.branch || env.ATLAS_BUILD_BRANCH || env.GITHUB_REF_NAME || '',
    builtAt: args.builtAt, workflow: args.workflow, runId: args.runId, artifact: args.artifact, signing: args.signing || null,
    unsigned: args.unsigned, checks, gateStatus: args.gateStatus || env.ATLAS_BUILD_GATE_STATUS || '',
    expectCommit: args.expectCommit, requirePass: args.requirePass, requireSignature: args.requireSignature, requireVerified: args.requireVerified,
  });
  if (args.out) writeJson(args.out, stamp);
  if (args.appStampOut) writeJson(args.appStampOut, stamp);
  if (!args.out && !args.appStampOut) process.stdout.write(`${JSON.stringify(stamp, null, 2)}\n`);
  else console.log(`Build stamp: ${stamp.platform} ${stamp.version || 'version unknown'} commit ${stamp.commit.slice(0, 12)} artifact ${stamp.artifact ? stamp.artifact.sha256.slice(0, 12) : 'not stamped'} provenance ${stamp.provenance}.`);
  return stamp;
}

function readJson(file, label) {
  let raw;
  try { raw = JSON.parse(fs.readFileSync(path.resolve(file), 'utf8')); } catch (error) {
    throw new Error(`Could not read ${label} ${file}: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error(`The ${label} must be a JSON object.`);
  return raw;
}

function runVerify(args) {
  const stamp = readJson(args.verify, 'build stamp');
  const result = verifyBuildStamp(stamp, {
    artifactPath: args.artifact || '', expectCommit: args.expectCommit, expectVersion: args.expectVersion,
    requireSignature: args.requireSignature, requirePass: args.requirePass, requireVerified: args.requireVerified, requireArtifact: true,
  });
  for (const warning of result.warnings) console.error(`WARNING: ${warning}`);
  for (const error of result.errors) console.error(`ERROR: ${error}`);
  if (!result.ok) return false;
  console.log(`Build stamp verified: ${result.stamp.platform} ${result.stamp.version || ''} commit ${result.stamp.commit.slice(0, 12)} artifact ${result.stamp.artifact.name}.`);
  return true;
}

function runVerifyEvidence(args) {
  const evidence = readJson(args.verifyEvidence, 'release evidence');
  const result = verifyEvidenceFile(evidence, { version: args.expectVersion || packageVersion(), commit: args.expectCommit });
  for (const error of result.errors) console.error(`ERROR: ${error}`);
  if (!result.ok) return false;
  console.log(`Release evidence verified for version ${args.expectVersion || packageVersion()} commit ${String(args.expectCommit).slice(0, 12)}.`);
  return true;
}

function main(argv) {
  let args;
  try { args = parseArgs(argv); } catch (error) { console.error(`ERROR: ${error instanceof Error ? error.message : String(error)}`); process.exit(1); }
  try {
    if (args.verify && !runVerify(args)) process.exit(1);
    else if (args.verifyEvidence && !runVerifyEvidence(args)) process.exit(1);
    else if (!args.verify && !args.verifyEvidence) {
      if (args.sourceOnly) runGenerateSourceStamp(args);
      else runGenerate(args);
    }
  } catch (error) {
    console.error(`ERROR: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}

if (require.main === module) main(process.argv.slice(2));

module.exports = {
  SCHEMA, PLATFORMS, parseArgs, parseChecks, normalizeChecks, inspectArtifact, resolveBuildStamp, buildAppStampFromEnv,
  composeStamp, composeSourceStamp, verifyBuildStamp, evidenceStaleness, verifyEvidenceFile, formatStampLine, runGenerate, runGenerateSourceStamp, runVerify, main,
};

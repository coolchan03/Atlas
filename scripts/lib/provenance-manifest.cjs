'use strict';
/**
 * Build provenance manifests (audit F20).
 *
 * A provenance manifest binds one built platform artifact set to the exact source commit, CI run, artifact byte
 * sizes and SHA-256 checksums, the checked-in route list and tool capability matrix, and the signing state. It never
 * invents a pass, a commit or a signature: signing is true only when a signing provenance record is supplied, and
 * every check defaults to "not-run".
 */
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const SCHEMA = 'atlas.provenance.v1';
const PLATFORMS = ['android', 'web', 'windows'];
const CHANNELS = ['stable', 'preview', 'developer'];
const CHECK_NAMES = ['typecheck', 'lint', 'unitTests', 'integrationTests', 'deviceTests'];
const CHECK_STATUS = ['pass', 'fail', 'not-run'];
const COMMIT = /^[0-9a-f]{40}$/;
const VERSION = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/;
const SHA256 = /^[0-9a-f]{64}$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

const text = (value) => (typeof value === 'string' ? value.trim() : '');
const strings = (list) => (Array.isArray(list) ? list.map(text).filter(Boolean) : []);

function isIsoDate(value) {
  return typeof value === 'string' && ISO_DATE.test(value) && !Number.isNaN(Date.parse(value));
}

function sha256File(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function walkFiles(base, current, out) {
  const entries = fs.readdirSync(current, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const full = path.join(current, entry.name);
    if (entry.isDirectory()) walkFiles(base, full, out);
    else if (entry.isFile()) out.push(full);
  }
}

function artifactEntry(name, file) {
  const stat = fs.statSync(file);
  if (!stat.isFile()) throw new Error(`Artifact is not a file: ${file}`);
  return { name, bytes: stat.size, sha256: sha256File(file) };
}

/** Hashes one directory tree (names relative, POSIX separators, sorted) or a list of files (basenames, sorted). */
function collectArtifacts(source) {
  if (!source || typeof source !== 'object') throw new Error('Artifacts are required.');
  const files = Array.isArray(source.files) ? source.files.map((file) => path.resolve(String(file))) : [];
  const directory = source.directory ? path.resolve(String(source.directory)) : '';
  if (files.length && directory) throw new Error('Use either files or a directory for the artifacts, not both.');
  if (!files.length && !directory) throw new Error('At least one artifact file or an artifact directory is required.');
  if (directory) {
    if (!fs.existsSync(directory) || !fs.statSync(directory).isDirectory()) throw new Error(`Artifact directory not found: ${directory}`);
    const found = [];
    walkFiles(directory, directory, found);
    if (!found.length) throw new Error(`Artifact directory is empty: ${directory}`);
    const artifacts = found.map((file) => artifactEntry(path.relative(directory, file).split(path.sep).join('/'), file));
    return { scope: 'directory', artifacts: artifacts.sort((a, b) => a.name.localeCompare(b.name)) };
  }
  const seen = new Set();
  const artifacts = files.map((file) => {
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) throw new Error(`Artifact file not found: ${file}`);
    const name = path.basename(file);
    if (seen.has(name)) throw new Error(`Two artifact files share the name ${name}.`);
    seen.add(name);
    return artifactEntry(name, file);
  });
  return { scope: 'files', artifacts: artifacts.sort((a, b) => a.name.localeCompare(b.name)) };
}

/** Loads the checked-in TypeScript capability modules without a build step so the matrix cannot drift. */
function loadTsModule(file, cache = new Map()) {
  const full = path.resolve(file);
  if (cache.has(full)) return cache.get(full).exports;
  const module = { exports: {} };
  cache.set(full, module);
  const ts = require('typescript');
  const source = fs.readFileSync(full, 'utf8');
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    fileName: full,
  }).outputText;
  const localRequire = (spec) => {
    if (!spec.startsWith('.')) return require(spec);
    const base = path.resolve(path.dirname(full), spec);
    const target = fs.existsSync(base) && fs.statSync(base).isFile() ? base : `${base}.ts`;
    return loadTsModule(target, cache);
  };
  const wrapper = vm.runInThisContext(`(function (require, module, exports) {${code}\n})`, { filename: full });
  wrapper(localRequire, module, module.exports);
  return module.exports;
}

/** Route inventory, platform operation states and tool availability, read from src/platform. */
function buildCapabilityMatrix(rootDir) {
  const root = path.resolve(rootDir || path.join(__dirname, '..', '..'));
  const capabilities = loadTsModule(path.join(root, 'src/platform/capabilities.ts'));
  const screens = loadTsModule(path.join(root, 'src/platform/screenManifest.ts'));
  const tools = loadTsModule(path.join(root, 'src/platform/toolAvailability.ts'));
  const targets = [...capabilities.BUILD_TARGETS].sort();
  const operations = {};
  for (const id of [...capabilities.OPERATION_IDS].sort()) {
    operations[id] = Object.fromEntries(targets.map((target) => [target, capabilities.CAPABILITY_MATRIX[id][target].status]));
  }
  const routes = Object.entries(screens.SCREEN_MANIFEST)
    .map(([name, requirement]) => Object.assign(
      { name, operations: [...(requirement.operations || [])].sort(), optional: [...(requirement.optional || [])].sort() },
      requirement.note ? { note: requirement.note } : {}
    ))
    .sort((a, b) => a.name.localeCompare(b.name));
  const toolList = Object.keys(tools.TOOL_REQUIREMENTS)
    .map((id) => ({
      id,
      operations: [...tools.TOOL_REQUIREMENTS[id].operations].sort(),
      availability: Object.fromEntries(targets.map((target) => [target, tools.toolAvailableOnTarget(id, target)])),
    }))
    .sort((a, b) => a.id.localeCompare(b.id));
  return { targets, operations, routes, tools: toolList };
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

function normalizeSigning(signing) {
  if (signing === null || signing === undefined) return null;
  if (typeof signing !== 'object' || Array.isArray(signing)) return { invalid: true };
  const out = {
    scheme: text(signing.scheme),
    verifier: text(signing.verifier),
    verifiedAt: text(signing.verifiedAt),
  };
  const cert = text(signing.certificateSha256).toLowerCase();
  if (cert) out.certificateSha256 = cert;
  const id = text(signing.id);
  if (id) out.id = id;
  return out;
}

function signingErrors(signing) {
  const errors = [];
  if (!signing || typeof signing !== 'object' || Array.isArray(signing)) return ['Signing provenance must be an object.'];
  if (!signing.scheme) errors.push('Signing provenance needs a scheme (for example android-apk-signature).');
  if (!signing.verifier) errors.push('Signing provenance needs the verifier that checked the signature.');
  if (!isIsoDate(signing.verifiedAt)) errors.push('Signing provenance needs a real ISO verifiedAt date-time.');
  if (!signing.certificateSha256 && !signing.id) errors.push('Signing provenance needs a certificate SHA-256 or a signing id.');
  if (signing.certificateSha256 && !SHA256.test(signing.certificateSha256)) errors.push('Signing certificate SHA-256 must be 64 lowercase hex characters.');
  return errors;
}

/** Builds a provenance manifest. Required identity fields and real artifact files are enforced here. */
function buildProvenanceManifest(input, options = {}) {
  if (!input || typeof input !== 'object') throw new TypeError('A provenance manifest input must be an object.');
  const platform = text(input.platform).toLowerCase();
  if (!PLATFORMS.includes(platform)) throw new Error(`Platform must be one of: ${PLATFORMS.join(', ')}.`);
  const channel = text(input.channel || 'developer').toLowerCase();
  if (!CHANNELS.includes(channel)) throw new Error(`Channel must be one of: ${CHANNELS.join(', ')}.`);
  const version = text(input.version);
  if (!VERSION.test(version)) throw new Error('Version must look like 0.0.605 or 0.0.605-beta.1.');
  const commit = text(input.commit).toLowerCase();
  if (!COMMIT.test(commit)) throw new Error('Commit must be the exact 40-character lowercase hexadecimal source SHA.');
  const branch = text(input.branch);
  if (!branch) throw new Error('The branch name is required.');
  const workflow = text(input.workflow);
  if (!workflow) throw new Error('The workflow name is required.');
  const builtAt = text(input.builtAt) || new Date().toISOString();
  if (!isIsoDate(builtAt)) throw new Error('builtAt must be an ISO date-time with a timezone (for example 2026-12-25T10:00:00.000Z).');
  const signing = normalizeSigning(input.signing);
  if (input.signed === true && signing === null) throw new Error('signed: true requires signing provenance.');
  if (input.signed === false && signing !== null) throw new Error('signed: false cannot be combined with signing provenance.');
  const collected = collectArtifacts({ files: input.files, directory: input.directory });
  const capabilityMatrix = input.capabilityMatrix || buildCapabilityMatrix(options.rootDir);
  return {
    schema: SCHEMA,
    platform,
    channel,
    version,
    build: text(input.build) || null,
    commit,
    branch,
    workflow,
    runId: text(input.runId),
    runUrl: text(input.runUrl),
    builtAt,
    artifactScope: collected.scope,
    artifacts: collected.artifacts,
    signed: signing !== null,
    signing,
    checks: normalizeChecks(input.checks),
    capabilityMatrix,
    blockers: strings(input.blockers),
  };
}

function safeArtifactName(name) {
  if (typeof name !== 'string' || !name || name.length > 400) return false;
  if (name.includes('\\') || path.posix.isAbsolute(name)) return false;
  return !name.split('/').some((part) => part === '' || part === '.' || part === '..');
}

function validateArtifacts(manifest, errors) {
  if (!Array.isArray(manifest.artifacts) || manifest.artifacts.length === 0) {
    errors.push('The provenance manifest must list at least one artifact.');
    return;
  }
  const seen = new Set();
  for (const [index, artifact] of manifest.artifacts.entries()) {
    const where = `Artifact ${index + 1}`;
    if (!artifact || typeof artifact !== 'object') { errors.push(`${where}: must be an object.`); continue; }
    if (!safeArtifactName(artifact.name)) errors.push(`${where}: name must be a safe relative path.`);
    else if (seen.has(artifact.name)) errors.push(`${where}: duplicate artifact name ${artifact.name}.`);
    else seen.add(artifact.name);
    if (!Number.isInteger(artifact.bytes) || artifact.bytes < 0) errors.push(`${where}: bytes must be a non-negative whole number.`);
    if (typeof artifact.sha256 !== 'string' || !SHA256.test(artifact.sha256)) errors.push(`${where}: sha256 must be 64 lowercase hex characters.`);
  }
}

function validateMatrix(matrix, errors) {
  if (!matrix || typeof matrix !== 'object') { errors.push('The capabilityMatrix is required.'); return; }
  if (!Array.isArray(matrix.targets) || matrix.targets.length === 0) errors.push('capabilityMatrix.targets must list the build targets.');
  if (!Array.isArray(matrix.routes) || matrix.routes.length === 0) errors.push('capabilityMatrix.routes must list the declared routes.');
  else if (matrix.routes.some((route) => !route || !text(route.name) || !Array.isArray(route.operations))) errors.push('Every capabilityMatrix route needs a name and an operations list.');
  if (!Array.isArray(matrix.tools) || matrix.tools.length === 0) errors.push('capabilityMatrix.tools must list the platform-dependent tools.');
  else if (matrix.tools.some((tool) => !tool || !text(tool.id) || !Array.isArray(tool.operations) || !tool.availability)) errors.push('Every capabilityMatrix tool needs an id, operations and per-target availability.');
  if (!matrix.operations || typeof matrix.operations !== 'object') errors.push('capabilityMatrix.operations must list each operation.');
  else {
    for (const [id, states] of Object.entries(matrix.operations)) {
      if (!states || typeof states !== 'object' || (matrix.targets || []).some((target) => !['available', 'needs-setup', 'unavailable'].includes(states[target]))) {
        errors.push(`capabilityMatrix operation ${id} needs available, needs-setup or unavailable for every target.`);
      }
    }
  }
}

function validateIdentityFields(m, errors) {
  if (m.schema !== SCHEMA) errors.push(`The schema must be ${SCHEMA}.`);
  if (!PLATFORMS.includes(m.platform)) errors.push(`platform must be one of: ${PLATFORMS.join(', ')}.`);
  if (!CHANNELS.includes(m.channel)) errors.push(`channel must be one of: ${CHANNELS.join(', ')}.`);
  if (typeof m.version !== 'string' || !VERSION.test(m.version)) errors.push('version must look like 0.0.605.');
  if (typeof m.commit !== 'string' || !COMMIT.test(m.commit)) errors.push('commit must be the exact 40-character lowercase source SHA.');
  if (!text(m.branch)) errors.push('branch is required.');
  if (!text(m.workflow)) errors.push('workflow is required.');
  if (!isIsoDate(m.builtAt)) errors.push('builtAt must be a real ISO date-time with a timezone.');
  if (m.artifactScope !== 'files' && m.artifactScope !== 'directory') errors.push('artifactScope must be files or directory.');
  if (m.build !== null && m.build !== undefined && typeof m.build !== 'string') errors.push('build must be a string or null.');
  if (typeof m.runId !== 'string') errors.push('runId must be a string.');
  if (typeof m.runUrl !== 'string') errors.push('runUrl must be a string.');
}

function validateChecksField(m, errors) {
  if (!m.checks || typeof m.checks !== 'object') { errors.push('checks must list the recorded check states.'); return; }
  for (const [name, status] of Object.entries(m.checks)) {
    if (!CHECK_NAMES.includes(name) || !CHECK_STATUS.includes(status)) errors.push(`Check ${name} must be pass, fail or not-run.`);
  }
  for (const name of CHECK_NAMES) if (!m.checks[name]) errors.push(`Check ${name} is required (use not-run when it did not run).`);
}

function validateSigningField(m, errors) {
  if (typeof m.signed !== 'boolean') { errors.push('signed must be explicitly true or false.'); return; }
  if (m.signed) {
    if (!m.signing) { errors.push('signed is true, but no signing provenance is recorded.'); return; }
    errors.push(...signingErrors(m.signing));
    return;
  }
  if (m.signing) errors.push('signed is false, but signing provenance is present.');
}

/** Structural and honesty checks for a provenance manifest (does not read artifact files). */
function validateProvenanceManifest(manifest) {
  const errors = [];
  const warnings = [];
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) return { ok: false, errors: ['The provenance manifest must be a JSON object.'], warnings };
  validateIdentityFields(manifest, errors);
  validateChecksField(manifest, errors);
  validateArtifacts(manifest, errors);
  validateMatrix(manifest.capabilityMatrix, errors);
  validateSigningField(manifest, errors);
  if (!Array.isArray(manifest.blockers) || manifest.blockers.some((item) => typeof item !== 'string')) errors.push('blockers must be a list of plain strings.');
  return { ok: errors.length === 0, errors, warnings };
}

function verifyCommitField(manifest, expectCommit, errors) {
  if (expectCommit === undefined || expectCommit === null || expectCommit === '') return;
  const expected = text(expectCommit).toLowerCase();
  if (!COMMIT.test(expected)) errors.push('--expect-commit must be the exact 40-character hexadecimal source SHA.');
  else if (manifest.commit !== expected) errors.push(`The manifest commit ${manifest.commit || 'missing'} does not match the expected commit ${expected}.`);
}

function verifyArtifactFile(root, artifact, errors) {
  const full = path.resolve(root, artifact.name);
  if (!full.startsWith(`${root}${path.sep}`) && full !== root) { errors.push(`Artifact ${artifact.name} escapes the artifacts directory.`); return; }
  if (!fs.existsSync(full) || !fs.statSync(full).isFile()) { errors.push(`Artifact is missing: ${artifact.name}`); return; }
  const bytes = fs.statSync(full).size;
  if (bytes !== artifact.bytes) errors.push(`Artifact size changed for ${artifact.name}: expected ${artifact.bytes} bytes, found ${bytes}.`);
  const hash = sha256File(full);
  if (hash !== artifact.sha256) errors.push(`Artifact SHA-256 mismatch for ${artifact.name}: expected ${artifact.sha256}, found ${hash}.`);
}

function compareArtifactFiles(manifest, root, errors) {
  const listed = new Set();
  for (const artifact of Array.isArray(manifest.artifacts) ? manifest.artifacts : []) {
    if (!artifact || !safeArtifactName(artifact.name)) continue;
    listed.add(artifact.name);
    verifyArtifactFile(root, artifact, errors);
  }
  return listed;
}

function verifyArtifactDirectory(manifest, options, errors) {
  const dir = text(options.artifactsDir);
  if (!dir) { errors.push('The artifacts directory is required to verify checksums.'); return; }
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) { errors.push(`Artifacts directory not found: ${dir}`); return; }
  const root = path.resolve(dir);
  const listed = compareArtifactFiles(manifest, root, errors);
  if (options.requireAll !== true) return;
  const found = [];
  walkFiles(root, root, found);
  for (const file of found) {
    const name = path.relative(root, file).split(path.sep).join('/');
    if (!listed.has(name)) errors.push(`Artifact directory has an unlisted file: ${name}`);
  }
}

/** Verifies the manifest structure, the expected commit and every artifact's byte size and SHA-256. */
function verifyProvenanceManifest(manifest, options = {}) {
  const validation = validateProvenanceManifest(manifest);
  const errors = [...validation.errors];
  const warnings = [...validation.warnings];
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) return { ok: false, errors, warnings };
  verifyCommitField(manifest, options.expectCommit, errors);
  verifyArtifactDirectory(manifest, options, errors);
  return { ok: errors.length === 0, errors, warnings };
}

/** Reads and validates a signing provenance JSON file. */
function readSigningFile(file) {
  let parsed;
  try { parsed = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (error) {
    throw new Error(`Could not read signing provenance ${file}: ${error instanceof Error ? error.message : String(error)}`);
  }
  const normalization = normalizeSigning(parsed);
  const errors = signingErrors(normalization);
  if (errors.length) throw new Error(errors.join(' '));
  return normalization;
}

module.exports = {
  SCHEMA, PLATFORMS, CHANNELS, CHECK_NAMES, CHECK_STATUS,
  sha256File, collectArtifacts, buildCapabilityMatrix, loadTsModule,
  normalizeChecks, validateProvenanceManifest, verifyProvenanceManifest, buildProvenanceManifest, readSigningFile,
};

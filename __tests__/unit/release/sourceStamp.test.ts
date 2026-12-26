/** Audit AG-020: source stamps bind one exact artifact and reject stale or incomplete release evidence. */
import { spawnSync } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';

const root = path.join(__dirname, '../../..');
const stampCli = path.join(root, 'scripts/release/build-stamp.cjs');
const manifestCli = path.join(root, 'scripts/release-manifest.cjs');
const {
  resolveBuildStamp, verifyBuildStamp, evidenceStaleness, verifyEvidenceFile, formatStampLine, buildAppStampFromEnv,
} = require('../../../scripts/release/build-stamp.cjs');
const { parseArgs, generate } = require('../../../scripts/release/release-gate.cjs');
const { formatProvenanceLabel } = require('../../../desktop/lib/versionLabel.cjs');

const COMMIT = '546b344f4c355b6e191ee55cd163d6b9d126bb91';
const OTHER = '054b834d4ce35b87c6a31588eb09d33da8ed0bc8';
const SHA = 'a'.repeat(64);
const BUILT_AT = '2026-12-25T10:00:00.000Z';
const sha = (data: string | Buffer) => crypto.createHash('sha256').update(data).digest('hex');
const checks = { typecheck: 'pass', lint: 'pass', unitTests: 'pass', integrationTests: 'pass', deviceTests: 'pass' };

const tempDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-stamp-'));
function writeFile(dir: string, name: string, content: string): string {
  const full = path.join(dir, name);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
  return full;
}
function signingFile(dir: string): string {
  return writeFile(dir, 'signing.json', JSON.stringify({
    scheme: 'android-apk-signature', verifier: 'apksigner verify --print-certs',
    certificateSha256: 'b'.repeat(64), verifiedAt: '2026-12-25T10:01:00.000Z',
  }));
}
const run = (cli: string, args: string[]) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', env: { ...process.env, GITHUB_SHA: '', ATLAS_BUILD_COMMIT: '' } });

describe('build stamp generator and verifier (AG-020)', () => {
  it('stamps the exact artifact hash, commit, signature and checks and verifies against the artifact file', () => {
    const dir = tempDir();
    const apk = writeFile(dir, 'Atlantis-42.apk', 'apk-bytes');
    const signing = signingFile(dir);
    const stampPath = path.join(dir, 'build-stamp.json');
    const args = ['--platform', 'android', '--version', '0.0.605', '--build', '42', '--commit', COMMIT, '--branch', 'fix/audit-nbug-updates', '--built-at', BUILT_AT, '--artifact', apk, '--signing', signing, '--checks', 'typecheck=pass,lint=pass,unitTests=pass,integrationTests=pass,deviceTests=pass'];
    const generated = run(stampCli, [...args, '--out', stampPath]);
    expect(generated.status).toBe(0);
    const stamp = JSON.parse(fs.readFileSync(stampPath, 'utf8'));
    expect(stamp.schema).toBe('atlas.build-stamp.v1');
    expect(stamp.source).toBe('build-script');
    expect(stamp.commit).toBe(COMMIT);
    expect(stamp.provenance).toBe('verified');
    expect(stamp.gateStatus).toBe('pass');
    expect(stamp.signature.status).toBe('verified');
    expect(stamp.artifact).toEqual({ name: 'Atlantis-42.apk', bytes: 9, sha256: sha('apk-bytes') });
    expect(formatStampLine(stamp)).toContain('Source stamp: verified');

    const verified = run(stampCli, ['--verify', stampPath, '--artifact', apk, '--expect-commit', COMMIT, '--expect-version', '0.0.605', '--require-verified', '--require-pass', '--require-signature']);
    expect(verified.status).toBe(0);
    expect(verified.stdout).toContain('Build stamp verified');
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('fails closed on missing artifacts, bad checks, required signatures, mutated artifacts and forged claims', () => {
    const dir = tempDir();
    const apk = writeFile(dir, 'Atlantis-42.apk', 'apk-bytes');
    const signing = signingFile(dir);
    const base = ['--platform', 'android', '--version', '0.0.605', '--commit', COMMIT, '--branch', 'main', '--built-at', BUILT_AT];
    expect(run(stampCli, [...base, '--artifact', path.join(dir, 'missing.apk')]).stderr).toContain('Artifact file not found');
    expect(run(stampCli, [...base, '--artifact', path.join(dir, 'missing.apk')]).status).toBe(1);
    const noArtifact = run(stampCli, base);
    expect(noArtifact.status).toBe(1);
    expect(noArtifact.stderr).toContain('--artifact is required');

    const noSignature = run(stampCli, [...base, '--artifact', apk, '--checks', 'typecheck=pass,lint=pass,unitTests=pass,integrationTests=pass,deviceTests=pass', '--require-signature']);
    expect(noSignature.status).toBe(1);
    expect(noSignature.stderr).toContain('verified signing provenance is required');

    const failedCheck = run(stampCli, [...base, '--artifact', apk, '--signing', signing, '--checks', 'typecheck=pass,lint=fail', '--require-pass']);
    expect(failedCheck.status).toBe(1);
    expect(failedCheck.stderr).toContain('Every recorded check must pass');

    const stampPath = path.join(dir, 'ok.json');
    const ok = run(stampCli, [...base, '--artifact', apk, '--signing', signing, '--checks', 'typecheck=pass,lint=pass,unitTests=pass,integrationTests=pass,deviceTests=pass', '--out', stampPath]);
    expect(ok.status).toBe(0);
    writeFile(dir, 'Atlantis-42.apk', 'changed-bytes');
    const mutated = run(stampCli, ['--verify', stampPath, '--artifact', apk, '--expect-commit', COMMIT]);
    expect(mutated.status).toBe(1);
    expect(mutated.stderr).toContain('SHA-256 mismatch');
    expect(run(stampCli, ['--verify', stampPath, '--artifact', apk, '--expect-commit', OTHER]).stderr).toContain('does not match the expected commit');
    expect(run(stampCli, ['--verify', stampPath]).stderr).toContain('An artifact file is required');

    writeFile(dir, 'Atlantis-42.apk', 'apk-bytes');
    const stamp = JSON.parse(fs.readFileSync(stampPath, 'utf8'));
    const forged = { ...stamp, checks: { ...stamp.checks, unitTests: 'not-run' } };
    const forgedResult = verifyBuildStamp(forged, { artifactPath: apk, expectCommit: COMMIT });
    expect(forgedResult.ok).toBe(false);
    expect(forgedResult.errors.join(' ')).toContain('claims a passing gate');
    const forgedSignature = { ...stamp, signature: { status: 'verified' } };
    expect(verifyBuildStamp(forgedSignature, { artifactPath: apk }).errors.join(' ')).toContain('claims a verified signature');
    const claimed = { ...stamp, provenance: 'verified', checks: { ...stamp.checks, lint: 'fail' }, gateStatus: 'pass' };
    expect(verifyBuildStamp(claimed, { artifactPath: apk }).ok).toBe(false);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('rejects stale release evidence and accepts evidence bound to the same version, commit and artifact', () => {
    const dir = tempDir();
    const apk = writeFile(dir, 'Atlantis-42.apk', 'apk-bytes');
    const stamp = resolveBuildStamp({
      source: 'build-script', version: '0.0.605', platform: 'android', commit: COMMIT, branch: 'main', builtAt: BUILT_AT,
      artifact: { name: 'Atlantis-42.apk', bytes: 9, sha256: sha('apk-bytes') }, checks,
      signing: { scheme: 'android-apk-signature', verifier: 'apksigner', certificateSha256: 'b'.repeat(64), verifiedAt: BUILT_AT },
    });
    const fresh = {
      version: '0.0.605', commit: COMMIT, builtAt: BUILT_AT, checks, sourceStamp: stamp,
      provenance: { version: '0.0.605', commit: COMMIT, artifacts: [{ name: 'Atlantis-42.apk', sha256: sha('apk-bytes') }] },
    };
    expect(evidenceStaleness(fresh, { version: '0.0.605', commit: COMMIT, artifactSha256: sha('apk-bytes') })).toEqual({ stale: false, errors: [] });
    expect(verifyEvidenceFile(fresh, { version: '0.0.605', commit: COMMIT }).ok).toBe(true);

    const staleVersion = { ...fresh, version: '0.0.604' };
    expect(evidenceStaleness(staleVersion, { version: '0.0.605', commit: COMMIT }).errors.join(' ')).toMatch(/stale.*0\.0\.604/);
    const staleCommit = { ...fresh, commit: OTHER };
    expect(evidenceStaleness(staleCommit, { version: '0.0.605', commit: COMMIT }).errors.join(' ')).toMatch(/stale.*commit/);
    const staleProv = { ...fresh, provenance: { ...fresh.provenance, commit: OTHER } };
    expect(evidenceStaleness(staleProv, { version: '0.0.605', commit: COMMIT }).errors.join(' ')).toContain('provenance is stale');
    const staleArtifact = { ...fresh, provenance: { ...fresh.provenance, artifacts: [{ name: 'Atlantis-42.apk', sha256: 'c'.repeat(64) }] } };
    expect(evidenceStaleness(staleArtifact, { version: '0.0.605', commit: COMMIT, artifactSha256: sha('apk-bytes') }).errors.join(' ')).toContain('does not list the current artifact');

    const evidencePath = writeFile(dir, 'evidence.json', JSON.stringify(staleVersion));
    const staleCli = run(stampCli, ['--verify-evidence', evidencePath, '--expect-version', '0.0.605', '--expect-commit', COMMIT]);
    expect(staleCli.status).toBe(1);
    expect(staleCli.stderr).toContain('stale');
    const unbound = writeFile(dir, 'unbound.json', JSON.stringify({ checks }));
    expect(verifyEvidenceFile(JSON.parse(fs.readFileSync(unbound, 'utf8')), { version: '0.0.605', commit: COMMIT }).errors.join(' ')).toContain('no version, commit, provenance or source-stamp binding');
    const freshPath = writeFile(dir, 'fresh.json', JSON.stringify(fresh));
    expect(run(stampCli, ['--verify-evidence', freshPath, '--expect-version', '0.0.605', '--expect-commit', COMMIT]).status).toBe(0);
    const badStamp = { ...fresh, sourceStamp: { ...stamp, artifact: { name: 'Atlantis-42.apk', bytes: 9, sha256: 'd'.repeat(64) } } };
    expect(evidenceStaleness(badStamp, { version: '0.0.605', commit: COMMIT, artifactPath: apk }).errors.join(' ')).toContain('SHA-256 mismatch');
    expect(run(stampCli, ['--verify-evidence', freshPath, '--expect-version', '0.0.600', '--expect-commit', COMMIT]).status).toBe(1);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('writes a source-only app stamp before the build and never claims an artifact or verified state', () => {
    const dir = tempDir();
    const appStamp = path.join(dir, 'src/utils/buildStamp.generated.json');
    const generated = run(stampCli, [
      '--source-only', '--platform', 'android', '--version', '0.0.605', '--build', '42', '--commit', COMMIT,
      '--branch', 'fix/audit-nbug-updates', '--built-at', BUILT_AT, '--app-stamp-out', appStamp,
    ]);
    expect(generated.status).toBe(0);
    expect(generated.stdout).toContain('App source stamp: android 0.0.605 commit 546b344f4c35 provenance unverified.');
    const stamp = JSON.parse(fs.readFileSync(appStamp, 'utf8'));
    expect(stamp).toMatchObject({
      schema: 'atlas.build-stamp.v1', source: 'build-script', version: '0.0.605', build: '42', channel: 'developer',
      commit: COMMIT, branch: 'fix/audit-nbug-updates', builtAt: BUILT_AT, platform: 'android', artifact: null, provenance: 'unverified',
    });
    expect(stamp.signature.status).toBe('unknown');
    expect(stamp.warnings.join(' ')).toContain('not complete enough to verify provenance');
    const verified = run(stampCli, ['--verify', appStamp, '--expect-commit', COMMIT]);
    expect(verified.status).toBe(1);
    expect(verified.stderr).toContain('An artifact file is required');
    const withArtifact = run(stampCli, [
      '--source-only', '--platform', 'android', '--commit', COMMIT, '--artifact', path.join(dir, 'app.apk'), '--app-stamp-out', appStamp,
    ]);
    expect(withArtifact.status).toBe(1);
    expect(withArtifact.stderr).toContain('--source-only cannot be combined with --artifact');
    const badCommit = run(stampCli, ['--source-only', '--platform', 'android', '--commit', 'abc', '--app-stamp-out', appStamp]);
    expect(badCommit.status).toBe(1);
    expect(badCommit.stderr).toContain('40-character commit SHA is required');
    expect(run(stampCli, ['--source-only', '--platform', 'android', '--commit', COMMIT, '--expect-commit', OTHER, '--app-stamp-out', appStamp]).stderr)
      .toContain('does not match the expected commit');
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('reads the same ATLAS_BUILD_* environment fields used by the app stamp', () => {
    const fromEnv = buildAppStampFromEnv({
      ATLAS_BUILD_VERSION: '0.0.605', ATLAS_BUILD_COMMIT: COMMIT, ATLAS_BUILD_BRANCH: 'main', ATLAS_BUILD_TIME: BUILT_AT,
      ATLAS_BUILD_PLATFORM: 'windows', ATLAS_BUILD_ARTIFACT_NAME: 'Atlantis-Setup.exe', ATLAS_BUILD_ARTIFACT_BYTES: '120',
      ATLAS_BUILD_ARTIFACT_SHA256: SHA, ATLAS_BUILD_SIGNATURE_STATUS: 'unsigned', ATLAS_BUILD_SIGNATURE_DETAIL: 'unsigned installer',
      ATLAS_BUILD_CHECKS: 'typecheck=pass,lint=pass,unitTests=pass,integrationTests=pass,deviceTests=pass',
    });
    expect(fromEnv.source).toBe('build-env');
    expect(fromEnv.provenance).toBe('verified');
    expect(fromEnv.artifact).toEqual({ name: 'Atlantis-Setup.exe', bytes: 120, sha256: SHA });
    expect(buildAppStampFromEnv({}).provenance).toBe('unknown');
  });
});

describe('release manifest and gate artifact stamps (AG-020)', () => {
  const completeEvidence = (over: Record<string, unknown> = {}) => ({
    version: '0.0.605', commit: COMMIT, changelog: ['Source-stamped builds.'],
    knownIssues: ['Windows screen control still needs a hardware check.'],
    migrations: [{ id: 'm1', description: 'No stored data change.', tested: true }],
    testedDevices: [{
      platform: 'android', device: 'Pixel 8', os: 'Android 15', model: 'qwen-7b', result: 'pass', notes: 'Smoke',
      scenario: 'Clean install and run one tool.', logs: 'ci/android-smoke.log', screenshots: ['ci/home.png'],
    }],
    checks: { ...checks }, rollback: { artifacts: ['Atlantis-0.0.604.apk'], notes: 'Reinstall the previous build.' },
    ...over,
  });
  const baseArgs = {
    platform: 'android', channel: 'stable', evidence: '', manifestOut: '', notesOut: '', checks: '',
    build: '42', commit: COMMIT, branch: 'main', version: '0.0.605', workflow: 'Build Atlantis APK',
    runUrl: 'https://github.com/coolchan03/Atlas/actions/runs/1', validateOnly: '',
    artifact: '', signing: '', unsigned: false, requireStamp: false, requireSignature: false, requireVerified: false,
  };

  it('stamps an artifact in release-manifest and exits non-zero when stamp evidence is missing', () => {
    const dir = tempDir();
    const apk = writeFile(dir, 'Atlantis-42.apk', 'apk-bytes');
    const signing = signingFile(dir);
    const input = writeFile(dir, 'input.json', JSON.stringify({
      version: '0.0.605', channel: 'developer', platform: 'android', commit: COMMIT, branch: 'main', builtAt: BUILT_AT,
      checks, changelog: ['Stamp the artifact.'], testedDevices: [{ platform: 'android', device: 'Pixel 8', result: 'pass', notes: 'Smoke' }],
    }));
    const stamped = run(manifestCli, ['--channel', 'developer', '--input', input, '--artifact', apk, '--signing', signing, '--platform', 'android', '--json']);
    expect(stamped.status).toBe(0);
    const parsed = JSON.parse(stamped.stdout);
    expect(parsed.manifest.sourceStamp.provenance).toBe('verified');
    expect(parsed.manifest.artifact).toMatchObject({ name: 'Atlantis-42.apk', bytes: 9, sha256: sha('apk-bytes') });
    expect(parsed.manifest.sourceStamp.signature.status).toBe('verified');

    const missing = run(manifestCli, ['--channel', 'developer', '--input', input, '--artifact', path.join(dir, 'missing.apk'), '--json']);
    expect(missing.status).toBe(1);
    expect(missing.stderr).toContain('Artifact file not found');
    const required = run(manifestCli, ['--channel', 'developer', '--input', input, '--require-stamp', '--json']);
    expect(required.status).toBe(1);
    expect(required.stderr).toContain('--require-stamp needs --artifact');
    const requiredSignature = run(manifestCli, ['--channel', 'developer', '--input', input, '--artifact', apk, '--unsigned', '--require-signature', '--json']);
    expect(requiredSignature.status).toBe(1);
    expect(requiredSignature.stderr).toContain('--require-signature needs');
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('rejects stale evidence in the release gate and attaches a complete artifact stamp', () => {
    const dir = tempDir();
    const apk = writeFile(dir, 'Atlantis-42.apk', 'apk-bytes');
    const signing = signingFile(dir);
    const evidence = writeFile(dir, 'evidence.json', JSON.stringify(completeEvidence()));
    const args = { ...baseArgs, evidence, artifact: apk, signing, requireStamp: true, requireSignature: true, requireVerified: true };
    const result = generate(args);
    expect(result.validation.errors).toEqual([]);
    expect(result.validation.ok).toBe(true);
    expect(result.manifest.sourceStamp.provenance).toBe('verified');
    expect(result.manifest.artifact.sha256).toBe(sha('apk-bytes'));
    expect(result.notes).toContain('Source stamp: verified');

    const unbound = writeFile(dir, 'unbound-evidence.json', JSON.stringify({ changelog: ['No binding.'], checks }));
    const unboundResult = generate({ ...baseArgs, channel: 'developer', evidence: unbound, artifact: apk, signing });
    expect(unboundResult.validation.ok).toBe(false);
    expect(unboundResult.validation.errors.join(' ')).toContain('no version, commit, provenance or source-stamp binding');

    const stale = generate({ ...baseArgs, evidence: writeFile(dir, 'stale.json', JSON.stringify(completeEvidence({ version: '0.0.604' }))) });
    expect(stale.validation.ok).toBe(false);
    expect(stale.validation.errors.join(' ')).toContain('stale');
    const staleCommit = generate({ ...baseArgs, evidence: writeFile(dir, 'stale-commit.json', JSON.stringify(completeEvidence({ commit: OTHER }))) });
    expect(staleCommit.validation.ok).toBe(false);
    expect(staleCommit.validation.errors.join(' ')).toContain('stale');

    const noArtifact = generate({ ...baseArgs, evidence, requireStamp: true });
    expect(noArtifact.validation.ok).toBe(false);
    expect(noArtifact.validation.errors.join(' ')).toContain('--require-stamp needs --artifact');
    const badArtifact = generate({ ...baseArgs, evidence, artifact: path.join(dir, 'missing.apk') });
    expect(badArtifact.validation.ok).toBe(false);
    expect(badArtifact.validation.errors.join(' ')).toContain('Artifact file not found');
    const unsignedRequired = generate({ ...baseArgs, evidence, artifact: apk, unsigned: true, requireSignature: true });
    expect(unsignedRequired.validation.ok).toBe(false);
    expect(unsignedRequired.validation.errors.join(' ')).toContain('--require-signature needs');
    expect(parseArgs(['--artifact', apk, '--signing', signing, '--require-verified', '--unsigned'])).toMatchObject({ artifact: apk, signing, requireVerified: true, unsigned: true });
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('formats honest desktop provenance labels without trusting a bare verified claim', () => {
    expect(formatProvenanceLabel(null)).toContain('Provenance: unknown');
    expect(formatProvenanceLabel({})).toContain('Provenance: unknown');
    const full = {
      provenance: 'verified', platform: 'windows', commit: COMMIT, gateStatus: 'pass',
      artifact: { name: 'Atlantis-Setup.exe', sha256: SHA }, signature: { status: 'unsigned' },
    };
    expect(formatProvenanceLabel(full)).toContain('Provenance: verified; commit 546b344f4c35');
    expect(formatProvenanceLabel({ ...full, artifact: null })).toContain('Provenance: unverified');
    expect(formatProvenanceLabel({ ...full, commit: 'abc' })).toContain('Provenance: unverified');
    expect(formatProvenanceLabel({ ...full, platform: 'android', signature: { status: 'unsigned' } })).toContain('Provenance: unverified');
  });
});

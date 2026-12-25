/** Audit F20: provenance manifests bind artifacts, checksums, source SHA, routes and tool capabilities honestly. */
import { spawnSync } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';

const root = path.join(__dirname, '../../..');
const cli = path.join(root, 'scripts/release/provenance-manifest.cjs');
const {
  SCHEMA, buildCapabilityMatrix, buildProvenanceManifest, validateProvenanceManifest, verifyProvenanceManifest, normalizeChecks,
} = require('../../../scripts/lib/provenance-manifest.cjs');

const COMMIT = '546b344f4c355b6e191ee55cd163d6b9d126bb91';
const OTHER = '054b834d4ce35b87c6a31588eb09d33da8ed0bc8';
const BUILT_AT = '2026-12-25T10:00:00.000Z';
const sha = (data: string | Buffer) => crypto.createHash('sha256').update(data).digest('hex');

function tempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeArtifact(dir: string, name: string, content: string): string {
  const full = path.join(dir, name);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
  return full;
}

function baseInput(files: string[]) {
  return {
    platform: 'windows', channel: 'developer', version: '0.0.605', build: '42', commit: COMMIT,
    branch: 'fix/audit-nbug-updates', workflow: 'Build Atlantis for Windows', runId: '123',
    runUrl: 'https://github.com/coolchan03/Atlas/actions/runs/123', builtAt: BUILT_AT, files,
  };
}

const validSigning = () => ({
  scheme: 'android-apk-signature', verifier: 'apksigner verify --print-certs',
  certificateSha256: 'a'.repeat(64), verifiedAt: '2026-12-25T10:01:00.000Z',
});

describe('provenance manifest generation (F20)', () => {
  it('binds exact source SHA, artifact checksums, sorted names and the checked-in capability matrix', () => {
    const dir = tempDir('atlas-provenance-');
    const setup = writeArtifact(dir, 'Atlantis-Setup.exe', 'setup-bytes');
    const latest = writeArtifact(dir, 'latest.yml', 'version: 0.0.605\n');
    const manifest = buildProvenanceManifest(baseInput([setup, latest]), { rootDir: root });
    expect(manifest.schema).toBe(SCHEMA);
    expect(manifest.commit).toBe(COMMIT);
    expect(manifest.signed).toBe(false);
    expect(manifest.signing).toBeNull();
    expect(manifest.artifactScope).toBe('files');
    expect(manifest.artifacts).toEqual([
      { name: 'Atlantis-Setup.exe', bytes: 11, sha256: sha('setup-bytes') },
      { name: 'latest.yml', bytes: 17, sha256: sha('version: 0.0.605\n') },
    ]);
    expect(manifest.checks).toEqual({ typecheck: 'not-run', lint: 'not-run', unitTests: 'not-run', integrationTests: 'not-run', deviceTests: 'not-run' });
    expect(manifest.capabilityMatrix.targets).toEqual(['android', 'web', 'windows']);
    expect(manifest.capabilityMatrix.routes.length).toBeGreaterThanOrEqual(150);
    expect(manifest.capabilityMatrix.routes).toContainEqual({ name: 'Database', operations: ['database'], optional: [] });
    expect(manifest.capabilityMatrix.tools).toContainEqual({
      id: 'run_shell', operations: ['shell'], availability: { android: false, web: false, windows: true },
    });
    expect(manifest.capabilityMatrix.operations.database).toEqual({ android: 'unavailable', web: 'unavailable', windows: 'available' });
    expect(Object.keys(manifest.capabilityMatrix.operations)).toHaveLength(29);
    expect(validateProvenanceManifest(manifest)).toEqual({ ok: true, errors: [], warnings: [] });
    const again = buildProvenanceManifest(baseInput([latest, setup]), { rootDir: root });
    expect(JSON.stringify(again)).toBe(JSON.stringify(manifest));
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('hashes a whole directory tree with relative names and refuses bad sources', () => {
    const dir = tempDir('atlas-provenance-dir-');
    writeArtifact(dir, 'index.html', '<html></html>');
    writeArtifact(dir, 'assets/app.js', 'console.log(1);');
    const manifest = buildProvenanceManifest({ ...baseInput([]), platform: 'web', files: [], directory: dir }, { rootDir: root });
    expect(manifest.artifactScope).toBe('directory');
    expect(manifest.artifacts.map((a: { name: string }) => a.name)).toEqual(['assets/app.js', 'index.html']);
    expect(manifest.artifacts[0]).toMatchObject({ bytes: 15, sha256: sha('console.log(1);') });
    const extra = writeArtifact(dir, 'extra.bin', 'extra');
    expect(() => buildProvenanceManifest({ ...baseInput([extra]), directory: dir }, { rootDir: root })).toThrow('not both');
    expect(() => buildProvenanceManifest(baseInput([]), { rootDir: root })).toThrow('At least one artifact');
    expect(() => buildProvenanceManifest({ ...baseInput([]), directory: path.join(dir, 'missing') }, { rootDir: root })).toThrow('not found');
    const empty = tempDir('atlas-provenance-empty-');
    expect(() => buildProvenanceManifest({ ...baseInput([]), directory: empty }, { rootDir: root })).toThrow('empty');
    const one = writeArtifact(empty, 'a.bin', 'a');
    const two = writeArtifact(empty, 'nested/a.bin', 'a');
    expect(() => buildProvenanceManifest(baseInput([one, two]), { rootDir: root })).toThrow('share the name');
    expect(() => buildProvenanceManifest({ ...baseInput([one]), platform: 'ios' }, { rootDir: root })).toThrow('Platform must be');
    expect(() => buildProvenanceManifest({ ...baseInput([one]), commit: '546b344f' }, { rootDir: root })).toThrow('40-character');
    expect(() => buildProvenanceManifest({ ...baseInput([one]), version: 'v0.0.605' }, { rootDir: root })).toThrow('Version must');
    expect(() => buildProvenanceManifest({ ...baseInput([one]), branch: '' }, { rootDir: root })).toThrow('branch');
    expect(() => buildProvenanceManifest({ ...baseInput([one]), workflow: '' }, { rootDir: root })).toThrow('workflow');
    expect(() => buildProvenanceManifest({ ...baseInput([one]), builtAt: 'today' }, { rootDir: root })).toThrow('ISO date-time');
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(empty, { recursive: true, force: true });
  });

  it('records signing only with real signing provenance and never invents checks', () => {
    const dir = tempDir('atlas-provenance-sign-');
    const apk = writeArtifact(dir, 'Atlantis-42.apk', 'signed-apk-bytes');
    const signed = buildProvenanceManifest({ ...baseInput([apk]), platform: 'android', signing: validSigning(), checks: { typecheck: 'pass', lint: 'maybe' } }, { rootDir: root });
    expect(signed.signed).toBe(true);
    expect(signed.signing).toEqual(validSigning());
    expect(signed.checks).toEqual({ typecheck: 'pass', lint: 'not-run', unitTests: 'not-run', integrationTests: 'not-run', deviceTests: 'not-run' });
    expect(validateProvenanceManifest(signed).ok).toBe(true);
    expect(() => buildProvenanceManifest({ ...baseInput([apk]), signed: true }, { rootDir: root })).toThrow('requires signing provenance');
    expect(() => buildProvenanceManifest({ ...baseInput([apk]), signed: false, signing: validSigning() }, { rootDir: root })).toThrow('cannot be combined');
    const unsignedClaim = { ...signed, signed: true, signing: null };
    expect(validateProvenanceManifest(unsignedClaim).errors.join(' ')).toContain('no signing provenance');
    const emptySigning = { ...signed, signing: {} };
    expect(validateProvenanceManifest(emptySigning).errors.join(' ')).toContain('scheme');
    expect(validateProvenanceManifest(emptySigning).errors.join(' ')).toContain('certificate SHA-256');
    const falseWithSigning = { ...signed, signed: false };
    expect(validateProvenanceManifest(falseWithSigning).errors.join(' ')).toContain('signed is false');
    expect(normalizeChecks({ deviceTests: 'fail' })).toEqual({ typecheck: 'not-run', lint: 'not-run', unitTests: 'not-run', integrationTests: 'not-run', deviceTests: 'fail' });
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe('provenance manifest verification (F20)', () => {
  it('passes matching artifacts and rejects changed, missing or mismatched artifacts and commits', () => {
    const dir = tempDir('atlas-provenance-verify-');
    const exe = writeArtifact(dir, 'Atlantis-Setup.exe', 'setup-bytes');
    const manifest = buildProvenanceManifest(baseInput([exe]), { rootDir: root });
    expect(verifyProvenanceManifest(manifest, { artifactsDir: dir, expectCommit: COMMIT })).toEqual({ ok: true, errors: [], warnings: [] });
    const wrongCommit = verifyProvenanceManifest(manifest, { artifactsDir: dir, expectCommit: OTHER });
    expect(wrongCommit.ok).toBe(false);
    expect(wrongCommit.errors.join(' ')).toContain('does not match the expected commit');
    expect(verifyProvenanceManifest(manifest, { artifactsDir: dir, expectCommit: 'abc' }).errors.join(' ')).toContain('40-character');
    expect(verifyProvenanceManifest(manifest, {}).errors.join(' ')).toContain('artifacts directory is required');
    expect(verifyProvenanceManifest(manifest, { artifactsDir: path.join(dir, 'nope') }).errors.join(' ')).toContain('not found');
    writeArtifact(dir, 'Atlantis-Setup.exe', 'bigger-changed-bytes');
    const changed = verifyProvenanceManifest(manifest, { artifactsDir: dir, expectCommit: COMMIT });
    expect(changed.ok).toBe(false);
    expect(changed.errors.join(' ')).toContain('size changed');
    expect(changed.errors.join(' ')).toContain('SHA-256 mismatch');
    fs.unlinkSync(exe);
    expect(verifyProvenanceManifest(manifest, { artifactsDir: dir }).errors.join(' ')).toContain('missing');
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('verifies directory artifacts, catches unlisted files only when asked, and rejects unsafe or malformed manifests', () => {
    const dir = tempDir('atlas-provenance-tree-');
    writeArtifact(dir, 'index.html', '<html></html>');
    writeArtifact(dir, 'assets/app.js', 'app');
    const manifest = buildProvenanceManifest({ ...baseInput([]), platform: 'web', files: [], directory: dir }, { rootDir: root });
    expect(verifyProvenanceManifest(manifest, { artifactsDir: dir, expectCommit: COMMIT }).ok).toBe(true);
    writeArtifact(dir, 'extra.txt', 'extra');
    expect(verifyProvenanceManifest(manifest, { artifactsDir: dir }).ok).toBe(true);
    expect(verifyProvenanceManifest(manifest, { artifactsDir: dir, requireAll: true }).errors.join(' ')).toContain('unlisted file');
    writeArtifact(dir, 'assets/app.js', 'tampered');
    expect(verifyProvenanceManifest(manifest, { artifactsDir: dir }).ok).toBe(false);
    const traversal = { ...manifest, artifacts: [{ name: '../escape.txt', bytes: 1, sha256: 'a'.repeat(64) }] };
    expect(verifyProvenanceManifest(traversal, { artifactsDir: dir }).errors.join(' ')).toContain('safe relative path');
    expect(verifyProvenanceManifest(null, { artifactsDir: dir }).ok).toBe(false);
    expect(verifyProvenanceManifest({}, { artifactsDir: dir }).errors.join(' ')).toContain('schema');
    const badChecks = { ...manifest, checks: { ...manifest.checks, lint: 'looks fine' } };
    expect(validateProvenanceManifest(badChecks).errors.join(' ')).toContain('pass, fail or not-run');
    const badMatrix = { ...manifest, capabilityMatrix: { ...manifest.capabilityMatrix, routes: [] } };
    expect(validateProvenanceManifest(badMatrix).errors.join(' ')).toContain('must list the declared routes');
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe('provenance manifest CLI and workflow wiring (F20)', () => {
  it('writes, verifies and rejects manifests from the command line', () => {
    const dir = tempDir('atlas-provenance-cli-');
    const outDir = path.join(dir, 'out');
    const apk = writeArtifact(outDir, 'Atlantis-42.apk', 'apk-bytes');
    const signing = writeArtifact(dir, 'signing.json', JSON.stringify(validSigning()));
    const manifestPath = path.join(dir, 'provenance-manifest.json');
    const common = ['--platform', 'android', '--version', '0.0.605', '--commit', COMMIT, '--branch', 'fix/audit-nbug-updates', '--workflow', 'Build Atlantis APK', '--run-id', '123', '--built-at', BUILT_AT];
    const generated = spawnSync(process.execPath, [cli, ...common, '--artifact-file', apk, '--signing', signing, '--out', manifestPath], { encoding: 'utf8' });
    expect(generated.status).toBe(0);
    const saved = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    expect(saved.platform).toBe('android');
    expect(saved.signed).toBe(true);
    expect(saved.artifacts[0]).toMatchObject({ name: 'Atlantis-42.apk', bytes: 9, sha256: sha('apk-bytes') });
    const verified = spawnSync(process.execPath, [cli, '--verify', manifestPath, '--artifacts-dir', outDir, '--expect-commit', COMMIT], { encoding: 'utf8' });
    expect(verified.status).toBe(0);
    expect(verified.stdout).toContain('Provenance verification passed');
    const wrongCommit = spawnSync(process.execPath, [cli, '--verify', manifestPath, '--artifacts-dir', outDir, '--expect-commit', OTHER], { encoding: 'utf8' });
    expect(wrongCommit.status).toBe(1);
    expect(wrongCommit.stderr).toContain('does not match the expected commit');
    writeArtifact(outDir, 'Atlantis-42.apk', 'changed-apk');
    const mutated = spawnSync(process.execPath, [cli, '--verify', manifestPath, '--artifacts-dir', outDir], { encoding: 'utf8' });
    expect(mutated.status).toBe(1);
    expect(mutated.stderr).toContain('SHA-256 mismatch');
    const unsignedClaim = spawnSync(process.execPath, [cli, ...common, '--artifact-file', apk, '--signed', 'true', '--out', path.join(dir, 'bad.json')], { encoding: 'utf8' });
    expect(unsignedClaim.status).toBe(1);
    expect(unsignedClaim.stderr).toContain('needs --signing');
    const malformed = writeArtifact(dir, 'broken.json', '{not json');
    const badVerify = spawnSync(process.execPath, [cli, '--verify', malformed, '--artifacts-dir', outDir], { encoding: 'utf8' });
    expect(badVerify.status).toBe(1);
    expect(badVerify.stderr).toContain('Could not read provenance manifest');
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('keeps the checked-in capability matrix complete and sorted', () => {
    const matrix = buildCapabilityMatrix(root);
    const names = matrix.routes.map((route: { name: string }) => route.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    expect(new Set(names).size).toBe(names.length);
    for (const screen of ['Chat', 'ModelHub', 'Statistics', 'WidgetStudio', 'Database', 'Telegram']) expect(names).toContain(screen);
    expect(matrix.routes.find((route: { name: string }) => route.name === 'Telegram')?.operations).toEqual(['telegram-bridge']);
    expect(matrix.tools.map((tool: { id: string }) => tool.id)).toEqual([...matrix.tools.map((tool: { id: string }) => tool.id)].sort((a, b) => a.localeCompare(b)));
    for (const target of matrix.targets) {
      for (const states of Object.values(matrix.operations) as Array<Record<string, string>>) {
        expect(['available', 'needs-setup', 'unavailable']).toContain(states[target]);
      }
    }
  });

  it('wires provenance generation and verification into the web, Windows and Android release workflows', () => {
    const read = (name: string) => fs.readFileSync(path.join(root, '.github/workflows', name), 'utf8');
    const web = read('atlas-web.yml');
    expect(web).toContain('--artifact-dir web/dist');
    expect(web).toContain('--expect-commit "$GITHUB_SHA"');
    expect(web).toContain('--expect-commit "${{ github.sha }}"');
    expect(web).toContain('provenance-manifest.json');
    const windows = read('atlas-windows.yml');
    expect(windows).toContain('--platform windows');
    expect(windows).toContain('--artifacts-dir desktop/dist');
    expect(windows).toContain('provenance-manifest.json');
    expect(windows).not.toContain('--signing signing-provenance.json');
    const apk = read('atlas-apk.yml');
    expect(apk).toContain('--platform android');
    expect(apk).toContain('--signing signing-provenance.json');
    expect(apk).toContain('atlas-provenance-android');
    expect(apk).toContain('--expect-commit "$GITHUB_SHA"');
    const official = read('atlas-official-publish.yml');
    expect(official).toContain('atlas-provenance-android');
    expect(official).toContain('--verify provenance/provenance-manifest.json');
    expect(official).toContain('"Generate and verify build provenance manifest"');
  });
});

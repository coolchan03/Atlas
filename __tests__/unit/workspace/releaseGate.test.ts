import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

const gatePath = path.join(__dirname, '../../../scripts/release/release-gate.cjs');
const examplePath = path.join(__dirname, '../../../scripts/release/release-evidence.example.json');
const { parseChecks, generate, validateExisting } = require('../../../scripts/release/release-gate.cjs');

const completeEvidence = (over: Record<string, unknown> = {}) => ({
  version: '0.0.602',
  channel: 'stable',
  changelog: ['Durable jobs resume after a restart.'],
  knownIssues: ['Windows screen control needs a hardware check.'],
  migrations: [{ id: 'agent-store-v2', description: 'Archived agents keep old chats intact.', tested: true }],
  testedDevices: [{
    platform: 'android', device: 'Pixel 8', os: 'Android 15', model: 'qwen-7b', result: 'pass', notes: 'Chat and tool call',
    scenario: 'Clean install, load model and run one tool.', logs: 'ci/android-smoke.log', screenshots: ['ci/android-home.png'],
  }],
  checks: { typecheck: 'pass', lint: 'pass', unitTests: 'pass', integrationTests: 'pass', deviceTests: 'pass' },
  rollback: { artifacts: ['Atlantis-0.0.601.apk'], notes: 'Reinstall the previous build.' },
  ...over,
});

const baseArgs = {
  platform: 'android', channel: 'stable', evidence: '', manifestOut: '', notesOut: '', checks: '',
  build: '42', commit: '22a3363d14f399c0eb2c1c28fc3c5b09acc43f7e', branch: 'main', version: '0.0.602',
  workflow: 'Build Atlantis APK', runUrl: 'https://github.com/coolchan03/Atlas/actions/runs/1', validateOnly: '',
};

describe('release provenance gate (N16)', () => {
  it('parses only known check names and statuses', () => {
    expect(parseChecks('lint=pass,unitTests=not-run,deviceTests=maybe,nope=pass')).toEqual({ lint: 'pass', unitTests: 'not-run' });
    expect(parseChecks('')).toEqual({});
  });

  it('accepts the shipped evidence example as a complete stable manifest', () => {
    const result = generate({ ...baseArgs, evidence: path.relative(path.join(__dirname, '../../..'), examplePath), checks: 'typecheck=pass,lint=pass,unitTests=pass,integrationTests=pass' });
    expect(result.validation).toEqual({ ok: true, errors: [], warnings: [] });
    expect(result.manifest.platform).toBe('android');
    expect(result.manifest.workflow).toBe('Build Atlantis APK');
    expect(result.manifest.runUrl).toContain('/actions/runs/1');
    expect(result.notes).toContain('Platform: android; workflow: Build Atlantis APK');
    expect(result.notes).toContain('### Smoke matrix');
    expect(result.notes).toContain('logs: Link or path to the saved run log.');
  });

  it('blocks a stable build without its evidence file and checks', () => {
    const result = generate({ ...baseArgs, evidence: '/tmp/atlantis-missing-evidence-file.json', checks: 'typecheck=pass' });
    expect(result.validation.ok).toBe(false);
    expect(result.validation.errors.join(' ')).toContain('Evidence file');
    expect(result.validation.errors.join(' ')).toContain('at least one tested device');
    expect(result.validation.errors.join(' ')).toContain('rollback notes');
    expect(result.validation.errors.join(' ')).toContain('Check "lint" must be pass');
  });

  it('allows developer and preview builds with warnings when evidence is missing', () => {
    for (const channel of ['developer', 'preview']) {
      const result = generate({ ...baseArgs, channel, evidence: '/tmp/atlantis-missing-evidence-file.json' });
      expect(result.validation.ok).toBe(true);
      expect(result.validation.warnings.length).toBeGreaterThan(0);
    }
  });

  it('requires a passing tested device for the manifest platform and blocks failed checks', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atlantis-gate-'));
    const file = path.join(dir, 'evidence.json');
    fs.writeFileSync(file, JSON.stringify(completeEvidence({ testedDevices: [{ platform: 'windows', device: 'PC', result: 'pass' }] })));
    const wrongPlatform = generate({ ...baseArgs, evidence: file });
    expect(wrongPlatform.validation.ok).toBe(false);
    expect(wrongPlatform.validation.errors.join(' ')).toContain('passing tested device on android');

    fs.writeFileSync(file, JSON.stringify(completeEvidence({ testedDevices: [{ platform: 'android', device: 'Pixel 8', result: 'pass' }] })));
    const noSmoke = generate({ ...baseArgs, evidence: file });
    expect(noSmoke.validation.ok).toBe(false);
    expect(noSmoke.validation.errors.join(' ')).toContain('need a scenario and at least one log or screenshot');

    fs.writeFileSync(file, JSON.stringify(completeEvidence({ testedDevices: [{ platform: 'android', device: 'Pixel 8', result: 'fail' }] })));
    const failedDevice = generate({ ...baseArgs, evidence: file });
    expect(failedDevice.validation.ok).toBe(false);

    fs.writeFileSync(file, JSON.stringify(completeEvidence()));
    const failedCheck = generate({ ...baseArgs, evidence: file, checks: 'lint=fail' });
    expect(failedCheck.validation.ok).toBe(false);
    expect(failedCheck.validation.errors.join(' ')).toContain('Check "lint" must be pass');

    const passing = generate({ ...baseArgs, evidence: file, checks: 'typecheck=pass,lint=pass,unitTests=pass,integrationTests=pass' });
    expect(passing.validation.ok).toBe(true);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('validates an existing manifest and rejects a channel mismatch', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atlantis-manifest-'));
    const file = path.join(dir, 'release-manifest.json');
    fs.writeFileSync(file, JSON.stringify(completeEvidence({ platform: 'android', branch: 'main', commit: '22a3363d14f399c0eb2c1c28fc3c5b09acc43f7e', builtAt: '2026-12-23T10:00:00.000Z' })));
    expect(validateExisting(file, 'stable').validation.ok).toBe(true);
    expect(validateExisting(file, 'preview').validation.ok).toBe(false);
    expect(validateExisting(file, 'stable').validation.ok).toBe(true);
    fs.writeFileSync(file, JSON.stringify(completeEvidence({ checks: { typecheck: 'pass', lint: 'pass', unitTests: 'fail', integrationTests: 'pass', deviceTests: 'pass' } })));
    expect(validateExisting(file, 'stable').validation.ok).toBe(false);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('writes manifest and notes from the command line and exits non-zero when blocked', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atlantis-gate-cli-'));
    const evidence = path.join(dir, 'evidence.json');
    fs.writeFileSync(evidence, JSON.stringify(completeEvidence()));
    const manifestOut = path.join(dir, 'release-manifest.json');
    const notesOut = path.join(dir, 'release-notes.md');
    const ok = spawnSync(process.execPath, [
      gatePath, '--platform', 'android', '--channel', 'stable', '--evidence', evidence,
      '--build', '42', '--commit', baseArgs.commit, '--branch', 'main', '--version', '0.0.602',
      '--checks', 'typecheck=pass,lint=pass,unitTests=pass,integrationTests=pass',
      '--manifest-out', manifestOut, '--notes-out', notesOut,
    ], { encoding: 'utf8' });
    expect(ok.status).toBe(0);
    const saved = JSON.parse(fs.readFileSync(manifestOut, 'utf8'));
    expect(saved.validation.ok).toBe(true);
    expect(saved.manifest.channel).toBe('stable');
    expect(fs.readFileSync(notesOut, 'utf8')).toContain('## 0.0.602 (build 42) - Stable');

    const blocked = spawnSync(process.execPath, [
      gatePath, '--platform', 'android', '--channel', 'stable', '--evidence', path.join(dir, 'missing.json'),
    ], { encoding: 'utf8' });
    expect(blocked.status).toBe(1);
    expect(blocked.stderr).toContain('ERROR:');

    const validate = spawnSync(process.execPath, [gatePath, '--validate-only', manifestOut, '--channel', 'stable'], { encoding: 'utf8' });
    expect(validate.status).toBe(0);
    const mismatch = spawnSync(process.execPath, [gatePath, '--validate-only', manifestOut, '--channel', 'preview'], { encoding: 'utf8' });
    expect(mismatch.status).toBe(1);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

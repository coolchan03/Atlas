import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

const {
  CHANNELS, buildReleaseManifest, validateReleaseManifest, formatReleaseNotes,
} = require('../../../scripts/lib/release-manifest.cjs');

const script = path.join(__dirname, '../../../scripts/release-manifest.cjs');

const base = (over: Record<string, unknown> = {}) => ({
  version: '0.0.602', build: 42, channel: 'stable', commit: '22a3363d14f399c0eb2c1c28fc3c5b09acc43f7e',
  branch: 'freebuff/0e20c949530b4fcfbef92472', builtAt: '2026-12-23T10:00:00.000Z',
  changelog: ['Durable jobs resume after a restart.', 'Skills say when they are instructions only.'],
  knownIssues: ['Windows screen control still needs a hardware check.'],
  migrations: [{ id: 'agent-store-v2', description: 'Archived agents keep old chats intact.', tested: true }],
  testedDevices: [{ platform: 'android', device: 'Pixel 8', os: 'Android 15', model: 'qwen-7b', result: 'pass', notes: 'Chat and tool call' }],
  checks: { typecheck: 'pass', lint: 'pass', unitTests: 'pass', integrationTests: 'pass', deviceTests: 'pass' },
  rollback: { artifacts: ['Atlantis-0.0.602-Setup.exe', 'Atlantis-0.0.601.apk'], notes: 'Reinstall the previous build; no data migration is removed.' },
  ...over,
});

describe('release channels and manifest validation (H26)', () => {
  it('defines stable, preview and developer channels', () => {
    expect(Object.keys(CHANNELS)).toEqual(['stable', 'preview', 'developer']);
    expect(CHANNELS.stable.requiresTestedDevices).toBe(true);
    expect(CHANNELS.preview.requiresTestedDevices).toBe(false);
    expect(CHANNELS.developer.requiresRollback).toBe(false);
    expect(CHANNELS.stable.label).toBe('Stable');
  });

  it('accepts a complete stable manifest with passing checks, a device test, tested migrations and rollback notes', () => {
    const manifest = buildReleaseManifest(base());
    expect(manifest).toMatchObject({ version: '0.0.602', build: '42', channel: 'stable', commit: '22a3363d14f399c0eb2c1c28fc3c5b09acc43f7e' });
    expect(manifest.migrations[0]).toEqual({ id: 'agent-store-v2', description: 'Archived agents keep old chats intact.', tested: true });
    expect(manifest.testedDevices[0]).toMatchObject({ platform: 'android', device: 'Pixel 8', result: 'pass' });
    expect(validateReleaseManifest(manifest)).toEqual({ ok: true, errors: [], warnings: [] });
  });

  it('refuses a stable manifest with missing or contradictory evidence', () => {
    const noDevices = validateReleaseManifest(buildReleaseManifest(base({ testedDevices: [] })));
    expect(noDevices.ok).toBe(false);
    expect(noDevices.errors.join(' ')).toContain('at least one tested device');

    const failedDevice = validateReleaseManifest(buildReleaseManifest(base({
      testedDevices: [{ platform: 'android', device: 'Pixel 8', result: 'fail' }],
    })));
    expect(failedDevice.ok).toBe(false);
    expect(failedDevice.errors.join(' ')).toContain('Device tests are marked pass, but a tested device entry has result "fail"');
    expect(failedDevice.errors.join(' ')).toContain('cannot include a tested device with result "fail"');

    const claimedPass = validateReleaseManifest(buildReleaseManifest(base({
      testedDevices: [{ platform: 'android', device: 'Pixel 8', result: 'not-run' }],
    })));
    expect(claimedPass.errors.join(' ')).toContain('no tested device entry with result "pass"');

    const untestedMigration = validateReleaseManifest(buildReleaseManifest(base({
      migrations: [{ id: 'm1', description: 'Changes stored chats.', tested: false }],
    })));
    expect(untestedMigration.ok).toBe(false);
    expect(untestedMigration.errors.join(' ')).toContain('Every migration must be marked tested');

    const failedCheck = validateReleaseManifest(buildReleaseManifest(base({
      checks: { typecheck: 'pass', lint: 'pass', unitTests: 'not-run', integrationTests: 'pass', deviceTests: 'pass' },
    })));
    expect(failedCheck.ok).toBe(false);
    expect(failedCheck.errors.join(' ')).toContain('Check "unitTests" must be pass');

    const noRollback = validateReleaseManifest(buildReleaseManifest(base({ rollback: { artifacts: [], notes: '' } })));
    expect(noRollback.ok).toBe(false);
    expect(noRollback.errors.join(' ')).toContain('rollback notes');

    const noChanges = validateReleaseManifest(buildReleaseManifest(base({ changelog: [] })));
    expect(noChanges.ok).toBe(false);
    expect(noChanges.errors.join(' ')).toContain('changelog is empty');
  });

  it('requires honest identity fields on every channel', () => {
    const badVersion = validateReleaseManifest(buildReleaseManifest(base({ version: 'v0.0.602' })));
    expect(badVersion.errors).toContain('The version must look like 0.0.601 or 0.0.601-beta.1.');
    const badChannel = validateReleaseManifest(buildReleaseManifest(base({ channel: 'nightly' })));
    expect(badChannel.errors.join(' ')).toContain('Unknown channel "nightly"');
    const badCommit = validateReleaseManifest(buildReleaseManifest(base({ commit: 'main' })));
    expect(badCommit.errors.join(' ')).toContain('hexadecimal commit id');
    const badDate = validateReleaseManifest(buildReleaseManifest(base({ builtAt: 'today' })));
    expect(badDate.errors.join(' ')).toContain('builtAt must be a real ISO date');
    const noBranch = validateReleaseManifest(buildReleaseManifest(base({ branch: '' })));
    expect(noBranch.errors).toContain('The branch name is required.');
    const badDevice = validateReleaseManifest(buildReleaseManifest(base({
      testedDevices: [{ platform: 'toaster', device: '', result: 'maybe' }],
    })));
    expect(badDevice.errors.join(' ')).toContain('platform must be android, ios, windows or web');
    expect(badDevice.errors.join(' ')).toContain('a device or browser name is required');
    expect(badDevice.errors.join(' ')).toContain('result must be pass, fail or not-run');
  });

  it('allows preview and developer builds with warnings instead of false claims', () => {
    const preview = buildReleaseManifest({
      version: '0.0.602-rc.1', channel: 'preview', commit: '22a3363d1', branch: 'release/602',
      builtAt: '2026-12-23', changelog: ['Candidate build'], checks: { unitTests: 'pass' },
    });
    const previewCheck = validateReleaseManifest(preview);
    expect(previewCheck.ok).toBe(true);
    expect(previewCheck.warnings.join(' ')).toContain('No tested devices are recorded');
    expect(previewCheck.warnings.join(' ')).toContain('No rollback notes are recorded');
    expect(previewCheck.warnings.join(' ')).toContain('Check "typecheck" was not run');
    expect(preview.warnings).toBeUndefined();

    const developer = validateReleaseManifest(buildReleaseManifest({
      version: '0.0.602', channel: 'developer', commit: 'abcdef1', branch: 'feature/x', builtAt: '2026-12-23',
    }));
    expect(developer.ok).toBe(true);
    expect(developer.warnings.length).toBeGreaterThan(2);
  });

  it('normalises lists without inventing entries', () => {
    const manifest = buildReleaseManifest({
      ...base(), channel: 'developer', changelog: [' One ', 'One', 7, 'Two'], knownIssues: 'not a list',
      checks: { unitTests: 'maybe', lint: 'pass' }, migrations: [{ id: ' ', description: 'x', tested: 'yes' }, null],
      testedDevices: [{ platform: 'ANDROID', device: ' Phone ', result: 'PASS' }], rollback: null,
    });
    expect(manifest.changelog).toEqual(['One', 'Two']);
    expect(manifest.knownIssues).toEqual([]);
    expect(manifest.checks).toEqual({ typecheck: 'not-run', lint: 'pass', unitTests: 'not-run', integrationTests: 'not-run', deviceTests: 'not-run' });
    expect(manifest.migrations).toHaveLength(1);
    expect(manifest.migrations[0].tested).toBe(false);
    expect(manifest.testedDevices[0]).toMatchObject({ platform: 'android', device: 'Phone', result: 'pass' });
    expect(manifest.rollback).toEqual({ artifacts: [], notes: '' });
    expect(() => buildReleaseManifest(null)).toThrow('must be an object');
  });
});

describe('release notes and CLI (H26)', () => {
  it('formats notes that show only recorded results', () => {
    const notes = formatReleaseNotes(buildReleaseManifest(base()));
    expect(notes).toContain('## 0.0.602 (build 42) - Stable');
    expect(notes).toContain('Source: freebuff/0e20c949530b4fcfbef92472 at 22a3363d14f3');
    expect(notes).toContain('- Durable jobs resume after a restart.');
    expect(notes).toContain('- Windows screen control still needs a hardware check.');
    expect(notes).toContain('- agent-store-v2: Archived agents keep old chats intact. (tested: yes)');
    expect(notes).toContain('| android | Pixel 8 | Android 15 | qwen-7b | pass | Chat and tool call |');
    expect(notes).toContain('- deviceTests: pass');
    expect(notes).toContain('Rollback artifacts: Atlantis-0.0.602-Setup.exe, Atlantis-0.0.601.apk');
    expect(notes).toContain('Reinstall the previous build');

    const empty = formatReleaseNotes(buildReleaseManifest({
      version: '0.0.602', channel: 'developer', commit: 'abcdef1', branch: 'dev', builtAt: '2026-12-23',
    }));
    expect(empty).toContain('No changelog entries were recorded.');
    expect(empty).toContain('No device tests recorded.');
    expect(empty).toContain('- unitTests: not run');
    expect(empty).not.toContain('| pass');
  });

  it('runs from the command line and exits non-zero when a stable manifest is not valid', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atlantis-release-'));
    const devInput = path.join(dir, 'dev.json');
    const stableInput = path.join(dir, 'stable.json');
    fs.writeFileSync(devInput, JSON.stringify({
      version: '0.0.602', channel: 'developer', builtAt: '2026-12-23', changelog: ['Test entry'],
      commit: 'abcdef1234567', branch: 'feature/test',
    }));
    fs.writeFileSync(stableInput, JSON.stringify({
      version: '0.0.602', channel: 'stable', builtAt: '2026-12-23', changelog: ['Test entry'],
      commit: 'abcdef1234567', branch: 'main', checks: { typecheck: 'pass' },
    }));
    const out = execFileSync(process.execPath, [script, '--channel', 'developer', '--input', devInput, '--json'], { encoding: 'utf8' });
    const parsed = JSON.parse(out);
    expect(parsed.manifest.channel).toBe('developer');
    expect(parsed.manifest.version).toBe('0.0.602');
    expect(parsed.manifest.changelog).toEqual(['Test entry']);
    expect(parsed.validation.ok).toBe(true);
    expect(parsed.validation.warnings.length).toBeGreaterThan(0);

    let failed: { status?: number; stderr?: string } = {};
    try {
      execFileSync(process.execPath, [script, '--channel', 'stable', '--input', stableInput], { encoding: 'utf8', stdio: 'pipe' });
    } catch (error) {
      const e = error as { status?: number; stderr?: string };
      failed = { status: e.status, stderr: String(e.stderr ?? '') };
    }
    expect(failed.status).toBe(1);
    expect(failed.stderr).toContain('ERROR:');
    expect(failed.stderr).toContain('rollback notes');
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

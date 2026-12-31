/**
 * Release evidence guard (audit DS-14): evidence files must name the current version and must not claim device
 * tests from an older build. Stable builds stay blocked until a real run for this version is recorded; preview and
 * developer builds may proceed with warnings.
 */
import fs from 'node:fs';
import path from 'node:path';

const { generate } = require('../../../scripts/release/release-gate.cjs');
const root = path.join(__dirname, '..', '..', '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const PLATFORMS = ['android', 'windows', 'web'];

describe('release evidence files', () => {
  it.each(PLATFORMS)('%s evidence names the current version and keeps old device runs as history only', (platform) => {
    const file = path.join(root, 'docs/release-evidence', `${platform}.json`);
    const evidence = JSON.parse(fs.readFileSync(file, 'utf8'));
    expect(evidence.version).toBe(pkg.version);
    expect(evidence.changelog.join(' ')).toContain(pkg.version);
    expect(evidence.testedDevices).toEqual([]);
    expect(Array.isArray(evidence.historicalTestedDevices)).toBe(true);
    expect(evidence.historicalTestedDevices.length).toBeGreaterThan(0);
    expect(evidence.checks.deviceTests).toBe('not-run');
  });

  it.each(PLATFORMS)('%s stable gate stays closed without device tests; preview gate opens with warnings', (platform) => {
    const base = {
      platform,
      build: '1',
      commit: 'd5c770472',
      branch: 'feat/designer-skills-audit-0.613',
      checks: 'typecheck=pass,lint=pass,unitTests=pass,integrationTests=pass',
    };
    const stable = generate({ ...base, channel: 'stable' });
    expect(stable.validation.ok).toBe(false);
    expect(stable.validation.errors.join(' ')).toContain('deviceTests');
    expect(stable.validation.errors.join(' ')).toContain('tested device');

    const preview = generate({ ...base, channel: 'preview' });
    expect(preview.validation.ok).toBe(true);
  });
});

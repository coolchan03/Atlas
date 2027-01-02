import {
  RELEASE_CHECK_ITEMS, buildReleaseCheckReport, cycleReleaseCheck, releaseCheckKey,
  releaseStatusFor, summarizeReleaseChecks, type ReleaseCheckStatus,
} from '../../../src/services/release/releaseChecklist';

it('covers every platform and keeps each version separate', () => {
  expect(RELEASE_CHECK_ITEMS.some((i) => i.platform === 'android')).toBe(true);
  expect(RELEASE_CHECK_ITEMS.some((i) => i.platform === 'windows')).toBe(true);
  expect(RELEASE_CHECK_ITEMS.some((i) => i.platform === 'web')).toBe(true);
  expect(releaseCheckKey('0.613', 'android-upgrade')).not.toBe(releaseCheckKey('0.612', 'android-upgrade'));
  expect(releaseStatusFor({}, '0.613', 'android-upgrade')).toBe('untested');
  expect(releaseStatusFor({ bad: 'maybe' as ReleaseCheckStatus }, '0.613', 'bad')).toBe('untested');
});

it('cycles Pass and Fail, clears the active choice, and counts only the current version', () => {
  expect(cycleReleaseCheck('untested', 'pass')).toBe('pass');
  expect(cycleReleaseCheck('pass', 'pass')).toBe('untested');
  expect(cycleReleaseCheck('pass', 'fail')).toBe('fail');
  const statuses: Record<string, ReleaseCheckStatus> = {
    [releaseCheckKey('0.613', 'android-upgrade')]: 'pass',
    [releaseCheckKey('0.613', 'windows-install')]: 'fail',
    [releaseCheckKey('0.612', 'web-install')]: 'pass',
  };
  expect(summarizeReleaseChecks(statuses, '0.613')).toEqual({ pass: 1, fail: 1, untested: RELEASE_CHECK_ITEMS.length - 2, total: RELEASE_CHECK_ITEMS.length });
});

it('builds a plain report that does not claim to open the stable gate', () => {
  const version = '0.613 (build 700)';
  const statuses: Record<string, ReleaseCheckStatus> = {
    [releaseCheckKey(version, 'android-upgrade')]: 'pass',
    [releaseCheckKey(version, 'windows-sandbox')]: 'fail',
  };
  const report = buildReleaseCheckReport(version, statuses, Date.UTC(2027, 0, 1, 12, 0));
  expect(report).toContain('Atlantis release check 0.613 (build 700)');
  expect(report).toContain('Generated: 2027-01-01T12:00:00.000Z');
  expect(report).toContain('Result: 1 passed, 1 failed, 10 not run');
  expect(report).toContain('- [PASS] Clean install and upgrade:');
  expect(report).toContain('- [FAIL] Shell sandbox and trusted folder:');
  expect(report).toContain('- [NOT RUN] Install, offline reload and Settings:');
  expect(report).toContain('does not change docs/release-evidence or open the stable gate');
});

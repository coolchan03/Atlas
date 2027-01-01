import {
  PERFORMANCE_KINDS, createPerformanceRecorder, performanceKindLabel, summarizePerformanceSamples, type PerformanceSample,
} from '../../../src/admin/performance';
import {
  dataHandlingLines, permissionSummaryLines, policyStatusLines, releaseReadinessSummary, summarizePlatformEvidence,
} from '../../../src/collaboration/trust';

// All sample numbers here are synthetic test data with fixed clocks; none are device measurements.
const TEST_SAMPLES: PerformanceSample[] = [
  { kind: 'coldStart', durationMs: 100, at: 1_000 },
  { kind: 'coldStart', durationMs: 200, at: 2_000 },
  { kind: 'coldStart', durationMs: 300, at: 3_000 },
  { kind: 'coldStart', durationMs: 400, at: 4_000 },
  { kind: 'coldStart', durationMs: 1000, at: 5_000 },
  { kind: 'firstToken', durationMs: 50, at: 6_000 },
  { kind: 'firstToken', durationMs: 70, at: 7_000 },
  { kind: 'toolLatency', durationMs: 12, at: 8_000 },
];

describe('performance aggregation (synthetic test data)', () => {
  it('stays empty and honest when no samples exist', () => {
    const empty = summarizePerformanceSamples([]);
    expect(empty).toEqual({ measured: false, totalSamples: 0, kinds: {} });
    expect(summarizePerformanceSamples(null as any).measured).toBe(false);
  });

  it('computes count, min, max, mean, median and p95 for valid samples', () => {
    const summary = summarizePerformanceSamples(TEST_SAMPLES);
    expect(summary.measured).toBe(true);
    expect(summary.totalSamples).toBe(8);
    expect(summary.kinds.coldStart).toEqual({
      kind: 'coldStart', count: 5, minMs: 100, maxMs: 1000, meanMs: 400, medianMs: 300, p95Ms: 1000,
    });
    expect(summary.kinds.firstToken).toMatchObject({ count: 2, minMs: 50, maxMs: 70, meanMs: 60, medianMs: 60, p95Ms: 70 });
    expect(summary.kinds.toolLatency).toMatchObject({ count: 1, minMs: 12, maxMs: 12, meanMs: 12, medianMs: 12, p95Ms: 12 });
  });

  it('drops invalid, negative, missing and unknown samples', () => {
    const summary = summarizePerformanceSamples([
      ...TEST_SAMPLES,
      { kind: 'coldStart', durationMs: -1, at: 1 }, { kind: 'coldStart', durationMs: Number.NaN, at: 2 },
      { kind: 'coldStart', durationMs: Number.POSITIVE_INFINITY, at: 3 }, { kind: 'unknown', durationMs: 5, at: 4 } as any,
      { kind: 'coldStart', durationMs: 5, at: -1 }, { kind: 'coldStart', durationMs: 5, at: Number.NaN },
      { kind: 'coldStart', durationMs: 5 } as any, null as any,
    ]);
    expect(summary.totalSamples).toBe(8);
    expect(summary.kinds.coldStart?.count).toBe(5);
    expect(PERFORMANCE_KINDS.map(performanceKindLabel)).toEqual(['Cold start', 'First token', 'Tool latency']);
  });

  it('records only valid supplied samples with a real timestamp from the clock', () => {
    let clock = 1000;
    const recorder = createPerformanceRecorder(() => clock);
    expect(recorder.summary()).toEqual({ measured: false, totalSamples: 0, kinds: {} });
    expect(recorder.record('firstToken', 120, '  model-a  ')).toEqual({ kind: 'firstToken', durationMs: 120, at: 1000, label: 'model-a' });
    clock = 2000;
    expect(recorder.record('firstToken', -5)).toBeNull();
    expect(recorder.record('toolLatency', Number.NaN)).toBeNull();
    expect(recorder.samples()).toHaveLength(1);
    expect(recorder.summary()).toMatchObject({ measured: true, totalSamples: 1, kinds: { firstToken: { count: 1, meanMs: 120 } } });
    recorder.clear();
    expect(recorder.summary().measured).toBe(false);
    expect(createPerformanceRecorder(() => Number.NaN).record('coldStart', 10)).toBeNull();
    expect(createPerformanceRecorder(() => -1).record('coldStart', 10)).toBeNull();
  });
});

describe('trust summary and read-only evidence', () => {
  it('reads the current evidence files as not run without writing anything', () => {
    const android = require('../../../docs/release-evidence/android.json');
    const windows = require('../../../docs/release-evidence/windows.json');
    const web = require('../../../docs/release-evidence/web.json');
    const androidSummary = summarizePlatformEvidence('android', android);
    expect(androidSummary).toMatchObject({ platform: 'android', state: 'not-run', version: '0.613', deviceTests: 'not-run' });
    expect(androidSummary.note).toContain('stable gate stays closed');
    const readiness = releaseReadinessSummary({ android, windows, web });
    expect(readiness.allPassed).toBe(false);
    expect(Object.values(readiness.platforms).every((item) => item.state === 'not-run')).toBe(true);
    expect(readiness.note).toContain('not ready');
  });

  it('only counts a matching real device pass and keeps failure visible', () => {
    const pass = { version: '0.613', testedDevices: [{ platform: 'android', device: 'Pixel 9', result: 'pass' }], checks: { deviceTests: 'pass' } };
    expect(summarizePlatformEvidence('android', pass)).toMatchObject({ state: 'passed', deviceRuns: 1 });
    expect(summarizePlatformEvidence('windows', pass)).toMatchObject({ state: 'not-run', deviceRuns: 0 });
    expect(summarizePlatformEvidence('android', { ...pass, testedDevices: [{ platform: 'android', device: 'Pixel 9', result: 'fail' }], checks: { deviceTests: 'fail' } }))
      .toMatchObject({ state: 'failed', deviceTests: 'fail' });
    expect(summarizePlatformEvidence('android', { version: '0.613', testedDevices: [{ platform: 'android', result: 'pass' }], checks: { deviceTests: 'pass' } }))
      .toMatchObject({ state: 'not-run' });
    expect(summarizePlatformEvidence('android', 'bad').state).toBe('not-run');
    // A pass with no version is not usable evidence, and mixed versions cannot open the release gate.
    expect(summarizePlatformEvidence('android', { ...pass, version: '' })).toMatchObject({ state: 'not-run' });
    expect(summarizePlatformEvidence('android', { ...pass, version: undefined })).toMatchObject({ state: 'not-run', version: null });
    const all = { android: pass, windows: { ...pass, testedDevices: [{ platform: 'windows', device: 'PC', result: 'pass' }] }, web: { ...pass, testedDevices: [{ platform: 'web', device: 'Browser', result: 'pass' }] } };
    expect(releaseReadinessSummary(all).allPassed).toBe(true);
    const mixed = { ...all, windows: { ...all.windows, version: '0.612' } };
    const mixedSummary = releaseReadinessSummary(mixed);
    expect(mixedSummary.allPassed).toBe(false);
    expect(mixedSummary.note).toContain('different versions');
    expect(mixedSummary.platforms.windows.state).toBe('passed');
  });

  it('lists role permissions, data handling and policy status in plain words', () => {
    expect(permissionSummaryLines().join('\n')).toContain('viewer: read');
    expect(dataHandlingLines({ offlineOnly: true } as any).join('\n')).toContain('Offline-only mode is on');
    expect(policyStatusLines({ offlineOnly: true, requireApprovalForExternalSend: true, retentionDays: 30, blockedTools: ['run_shell'], sharedSpaces: { allowGuestInvites: false, maxInviteRole: 'viewer' } } as any).join('\n'))
      .toContain('Blocked tools: run_shell');
  });
});

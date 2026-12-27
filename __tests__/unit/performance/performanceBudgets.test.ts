import {
  buildBaselines, buildDeviceModelDashboard, buildPerformanceProvenance, buildPerformanceReport, checkSample,
  detectRegressions, summariseValues, samplesFromMeasuredTrace, validateSamples,
  DEVICE_CLASSES, METRIC_IDS, PERFORMANCE_METRICS, PROVISIONAL_BUDGETS,
  type PerformanceSample,
} from '../../../src/services/performance';

const sample = (over: Partial<PerformanceSample> = {}): PerformanceSample => ({
  metric: 'cold_start_ms', value: 5000, deviceClass: 'phone-mid', at: '2026-12-20T10:00:00.000Z', source: 'measured', ...over,
});

describe('performance metrics and budgets (H27)', () => {
  it('defines all seven audit metrics and proposes a budget for every metric and device class', () => {
    expect(METRIC_IDS).toEqual([
      'cold_start_ms', 'prompt_first_token_ms', 'tool_success_rate', 'tool_latency_ms', 'memory_mb',
      'thermal_throttles_per_hour', 'battery_pct_per_hour', 'crash_free_rate',
    ]);
    expect(DEVICE_CLASSES).toHaveLength(5);
    for (const metric of PERFORMANCE_METRICS) {
      expect(metric.description.length).toBeGreaterThan(10);
      for (const deviceClass of DEVICE_CLASSES) {
        const budget = PROVISIONAL_BUDGETS[deviceClass][metric.id];
        expect(typeof budget).toBe('number');
        if (metric.rate) expect(budget as number).toBeGreaterThan(0);
        expect(budget as number).toBeLessThanOrEqual(metric.rate ? 1 : 20000);
      }
    }
    expect(PERFORMANCE_METRICS.find((m) => m.id === 'tool_success_rate')?.direction).toBe('higher-is-better');
    expect(PERFORMANCE_METRICS.find((m) => m.id === 'prompt_first_token_ms')?.direction).toBe('lower-is-better');
  });

  it('accepts only well-formed samples and reports every bad one', () => {
    expect(checkSample(sample())).toEqual({ ok: true, problems: [] });
    expect(checkSample(sample({ metric: 'tool_success_rate', value: 0.94 })).ok).toBe(true);
    expect(checkSample(sample({ value: Number.POSITIVE_INFINITY })).problems).toContain('The value is not a finite number.');
    expect(checkSample(sample({ value: -1 })).problems).toContain('The value cannot be negative.');
    expect(checkSample(sample({ metric: 'tool_success_rate', value: 1.2 })).problems.join(' ')).toContain('ratio between 0 and 1');
    expect(checkSample(sample({ metric: 'made_up' as never })).problems.join(' ')).toContain('Unknown metric');
    expect(checkSample(sample({ deviceClass: 'toaster' as never })).problems.join(' ')).toContain('Unknown device class');
    expect(checkSample(sample({ at: 'yesterday' })).problems.join(' ')).toContain('real ISO date');
    expect(checkSample(sample({ source: 'guess' as never })).problems.join(' ')).toContain('"measured" or "imported"');
    expect(checkSample(null).ok).toBe(false);

    const checked = validateSamples([
      { metric: 'memory_mb', value: 1800, deviceClass: 'phone-mid', at: '2026-12-20', device: '  Pixel 9  ', model: 'qwen-7b', backend: 'cpu', build: '0.0.601' },
      { metric: 'memory_mb', value: 1200, deviceClass: 'phone-mid', at: '2026-12-20', source: 'imported' },
      { metric: 'memory_mb', value: 'lots', deviceClass: 'phone-mid', at: '2026-12-20' },
      { metric: 'memory_mb', value: 1200, deviceClass: 'phone-mid' },
    ]);
    expect(checked.samples).toHaveLength(2);
    expect(checked.samples[0]).toMatchObject({ metric: 'memory_mb', device: 'Pixel 9', model: 'qwen-7b', backend: 'cpu', build: '0.0.601', source: 'measured' });
    expect(checked.samples[1].source).toBe('imported');
    expect(checked.rejected.map((r) => r.index)).toEqual([2, 3]);
  });

  it('summarises values with a median and a nearest-rank p90', () => {
    expect(summariseValues([])).toBeNull();
    expect(summariseValues([100, 200, 300])).toEqual({ count: 3, median: 200, p90: 300, min: 100, max: 300, mean: 200 });
    expect(summariseValues([100, 200, 300, 400])).toEqual({ count: 4, median: 250, p90: 400, min: 100, max: 400, mean: 250 });
    const ten = summariseValues([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(ten).toMatchObject({ median: 5.5, p90: 9, min: 1, max: 10 });
    expect(summariseValues([3, Number.NaN, 1, 2])?.count).toBe(3);
  });

  it('builds baselines from measured samples only and returns no baseline for small groups', () => {
    const samples: PerformanceSample[] = [
      sample({ value: 5000, at: '2026-12-18T10:00:00.000Z' }),
      sample({ value: 5200, at: '2026-12-19T10:00:00.000Z' }),
      sample({ value: 4800, at: '2026-12-20T10:00:00.000Z' }),
      sample({ value: 900, source: 'imported' }),
      sample({ metric: 'memory_mb', value: 1000 }),
      sample({ metric: 'memory_mb', value: 1100 }),
    ];
    const baselines = buildBaselines(samples, 3);
    expect(baselines).toHaveLength(1);
    expect(baselines[0]).toMatchObject({ metric: 'cold_start_ms', deviceClass: 'phone-mid', median: 5000, count: 3, updatedAt: '2026-12-20T10:00:00.000Z' });
    expect(buildBaselines(samples, 2).map((b) => b.metric)).toEqual(['cold_start_ms', 'memory_mb']);
  });
});

describe('regression checks and release report (H27)', () => {
  const baseline = { metric: 'cold_start_ms' as const, deviceClass: 'phone-mid' as const, median: 5000, p90: 5600, count: 5, updatedAt: '2026-12-20T10:00:00.000Z' };

  it('flags a median that is worse than the baseline by more than the tolerance', () => {
    const worse = detectRegressions([sample({ value: 6500 }), sample({ value: 6600 }), sample({ value: 6400 })], [baseline]);
    expect(worse.assessed).toBe(1);
    expect(worse.regressions).toHaveLength(1);
    expect(worse.regressions[0]).toMatchObject({ metric: 'cold_start_ms', deviceClass: 'phone-mid', previousMedian: 5000, currentMedian: 6500, worseBy: 0.3, tolerance: 0.2, samples: 3 });
    expect(worse.regressions[0].message).toContain('30% worse');

    const ok = detectRegressions([sample({ value: 5500 }), sample({ value: 5600 }), sample({ value: 5400 })], [baseline]);
    expect(ok.regressions).toEqual([]);
    expect(ok.assessed).toBe(1);

    const better = detectRegressions([sample({ value: 3500 }), sample({ value: 3600 }), sample({ value: 3400 })], [baseline]);
    expect(better.improvements).toEqual([{ metric: 'cold_start_ms', deviceClass: 'phone-mid', previousMedian: 5000, currentMedian: 3500, betterBy: 0.3 }]);

    const strict = detectRegressions([sample({ value: 5500 }), sample({ value: 5600 }), sample({ value: 5400 })], [baseline], { tolerance: 0.05 });
    expect(strict.regressions).toHaveLength(1);
  });

  it('treats higher-is-better rates the right way round', () => {
    const rate = { metric: 'tool_success_rate' as const, deviceClass: 'phone-low' as const, median: 0.9, p90: 0.95, count: 4, updatedAt: '2026-12-20' };
    const values = (v: number[]) => v.map((value) => sample({ metric: 'tool_success_rate', deviceClass: 'phone-low', value }));
    expect(detectRegressions(values([0.68, 0.7, 0.66]), [rate]).regressions[0]).toMatchObject({ currentMedian: 0.68, worseBy: 0.24 });
    expect(detectRegressions(values([0.88, 0.87, 0.89]), [rate]).regressions).toEqual([]);
    expect(detectRegressions(values([0.96, 0.97, 0.98]), [rate]).improvements[0].betterBy).toBeCloseTo(0.08, 2);
  });

  it('lists groups as not assessed when samples are few or no baseline exists', () => {
    const few = detectRegressions([sample({ value: 9000 }), sample({ value: 9000 })], [baseline]);
    expect(few.assessed).toBe(0);
    expect(few.regressions).toEqual([]);
    expect(few.unassessed[0]).toMatchObject({ metric: 'cold_start_ms', deviceClass: 'phone-mid', samples: 2, reason: 'too-few-samples' });
    const none = detectRegressions([sample({ value: 9000 }), sample({ value: 9001 }), sample({ value: 9002 })], []);
    expect(none.unassessed[0]).toMatchObject({ reason: 'no-baseline', samples: 3 });
    const zero = detectRegressions([sample({ value: 2 }), sample({ value: 2 }), sample({ value: 2 })], [{ ...baseline, median: 0 }]);
    expect(zero.regressions[0].worseBy).toBe(1);
  });

  it('builds a report with proposed budgets, statuses and missing data, and invents nothing', () => {
    const report = buildPerformanceReport({
      samples: [
        { metric: 'cold_start_ms', value: 9000, deviceClass: 'phone-low', at: '2026-12-21T10:00:00.000Z', device: 'Test phone' },
        { metric: 'cold_start_ms', value: 9100, deviceClass: 'phone-low', at: '2026-12-21T11:00:00.000Z' },
        { metric: 'cold_start_ms', value: 9050, deviceClass: 'phone-low', at: '2026-12-21T12:00:00.000Z' },
        { metric: 'tool_success_rate', value: 0.74, deviceClass: 'windows-web', at: '2026-12-21T12:00:00.000Z' },
        { metric: 'tool_success_rate', value: 0.76, deviceClass: 'windows-web', at: '2026-12-21T12:05:00.000Z' },
        { metric: 'tool_success_rate', value: 0.75, deviceClass: 'windows-web', at: '2026-12-21T12:10:00.000Z' },
        { metric: 'memory_mb', value: 'bad', deviceClass: 'phone-low', at: '2026-12-21T12:00:00.000Z' },
      ],
      baselines: [
        { metric: 'cold_start_ms', deviceClass: 'phone-low', median: 6000, p90: 6500, count: 5, updatedAt: '2026-12-19T10:00:00.000Z' },
        { metric: 'tool_success_rate', deviceClass: 'windows-web', median: 0.95, p90: 0.96, count: 5, updatedAt: '2026-12-19T10:00:00.000Z' },
      ],
    });
    expect(report.proposedBudgets).toBe(true);
    expect(report.samples).toHaveLength(6);
    expect(report.rejected).toHaveLength(1);
    expect(report.metricsWithoutSamples).toEqual(['prompt_first_token_ms', 'tool_latency_ms', 'memory_mb', 'thermal_throttles_per_hour', 'battery_pct_per_hour', 'crash_free_rate']);
    expect(report.deviceClassesWithoutSamples).toEqual(['phone-mid', 'phone-high', 'tablet']);

    const coldRow = report.budgets.find((r) => r.metric === 'cold_start_ms' && r.deviceClass === 'phone-low');
    expect(coldRow).toMatchObject({ status: 'over', count: 3, median: 9050, budget: 8000 });
    const rateRow = report.budgets.find((r) => r.metric === 'tool_success_rate' && r.deviceClass === 'windows-web');
    expect(rateRow).toMatchObject({ status: 'over', count: 3, median: 0.75, budget: 0.95 });
    const noData = report.budgets.find((r) => r.metric === 'memory_mb' && r.deviceClass === 'phone-low');
    expect(noData).toMatchObject({ status: 'no-data', median: null, count: 0 });

    expect(report.regressions.regressions).toHaveLength(2);
    expect(report.regressions.regressions.map((r) => r.metric)).toEqual(['cold_start_ms', 'tool_success_rate']);
    expect(report.markdown).toContain('# Performance report (audit H27)');
    expect(report.markdown).toContain('Budgets are proposed targets, not device measurements.');
    expect(report.markdown).toContain('no data');
    expect(report.markdown).toContain('REGRESSION: Cold start on Phone, 4 GB RAM or less is worse');
    expect(report.markdown).toContain('Metrics with no samples: prompt_first_token_ms');
    expect(report.markdown).toContain('Recorded samples: 6 valid, 1 rejected.');
    expect(report.markdown).not.toContain('http');
  });

  it('reports all metrics as having no samples when there are none, without throwing', () => {
    const empty = buildPerformanceReport({ samples: [] });
    expect(empty.samples).toEqual([]);
    expect(empty.metricsWithoutSamples).toEqual([...METRIC_IDS]);
    expect(empty.regressions.regressions).toEqual([]);
    expect(empty.markdown).toContain('Recorded samples: 0 valid, 0 rejected.');
    expect(empty.markdown).toContain('No regression was found');
  });
});

describe('per-device/model dashboard and trace provenance (N21)', () => {
  it('groups samples by device, model and backend and keeps all provenance fields', () => {
    const samples: PerformanceSample[] = [
      sample({ metric: 'cold_start_ms', value: 5000, deviceClass: 'phone-mid', device: 'Pixel 9', model: 'qwen-7b', backend: 'cpu', build: '0.0.601', osVersion: 'Android 16', dataset: 'bench-a' }),
      sample({ metric: 'cold_start_ms', value: 5400, deviceClass: 'phone-mid', device: 'Pixel 9', model: 'qwen-7b', backend: 'cpu', build: '0.0.601', osVersion: 'Android 16', dataset: 'bench-a' }),
      sample({ metric: 'memory_mb', value: 1800, deviceClass: 'phone-mid', device: 'Pixel 9', model: 'qwen-7b', backend: 'cpu', build: '0.0.601', osVersion: 'Android 16', dataset: 'bench-a' }),
      sample({ metric: 'cold_start_ms', value: 3000, deviceClass: 'phone-mid', model: 'gemma-4b', backend: 'cpu', build: '0.0.601', source: 'imported' }),
    ];
    const rows = buildDeviceModelDashboard(samples);
    expect(rows).toHaveLength(2);
    const qwen = rows.find((row) => row.model === 'qwen-7b')!;
    expect(qwen).toMatchObject({ device: 'Pixel 9', backend: 'cpu', build: '0.0.601', osVersion: 'Android 16', datasets: ['bench-a'], samples: 3, measuredSamples: 3, importedSamples: 0 });
    expect(qwen.metrics.find((item) => item.metric === 'cold_start_ms')).toMatchObject({ samples: 2, measuredSamples: 2, importedSamples: 0 });
    expect(qwen.metrics.find((item) => item.metric === 'cold_start_ms')?.stats.median).toBe(5200);
    expect(qwen.missingMetrics).toContain('tool_latency_ms');
    const imported = rows.find((row) => row.model === 'gemma-4b')!;
    expect(imported).toMatchObject({ importedSamples: 1, measuredSamples: 0, device: 'Unknown device' });
    const provenance = buildPerformanceProvenance(samples);
    expect(provenance).toMatchObject({ totalSamples: 4, measuredSamples: 3, importedSamples: 1, devices: ['Pixel 9'], models: ['gemma-4b', 'qwen-7b'], datasets: ['bench-a'] });
    const report = buildPerformanceReport({ samples });
    expect(report.markdown).toContain('## Per-device and model dashboard');
    expect(report.markdown).toContain('Pixel 9 / qwen-7b / cpu');
    expect(report.markdown).toContain('Datasets: bench-a');
    expect(report.markdown).toContain('### Provenance');
    const empty = buildPerformanceReport({ samples: [] });
    expect(empty.deviceModels).toEqual([]);
    expect(empty.markdown).toContain('No measured device/model traces have been recorded yet');
  });

  it('turns only present, valid measured trace fields into samples', () => {
    const samples = samplesFromMeasuredTrace({
      deviceClass: 'phone-high', device: 'Pixel 10', model: 'qwen-7b', backend: 'gpu', build: '0.0.601',
      osVersion: 'Android 16', dataset: 'nightly-1', at: '2026-12-22T10:00:00.000Z',
      coldStartMs: 3200, promptFirstTokenMs: 450, toolLatencyMs: 120, toolSuccessRate: 0.96,
      peakMemoryMb: 2400, crashFreeRate: 0.99, batteryPctPerHour: -1,
    });
    expect(samples).toHaveLength(6);
    expect(samples.every((item) => item.source === 'measured' && item.dataset === 'nightly-1' && item.osVersion === 'Android 16')).toBe(true);
    expect(samples.find((item) => item.metric === 'tool_latency_ms')).toMatchObject({ value: 120, model: 'qwen-7b' });
    expect(samples.some((item) => item.metric === 'battery_pct_per_hour')).toBe(false);
  });
});

/**
 * End-to-end performance gate on recorded samples (audit H27). The values here are test fixtures with a clear device
 * name; they are not measurements from a real phone or PC. The test proves the gate reads samples, saves a baseline
 * and flags a later regression without inventing numbers for metrics it has no data for.
 */
import { buildBaselines, buildPerformanceReport, detectRegressions, validateSamples } from '../../../src/services/performance';

const coldRun = (values: number[], day: number) => values.map((value, index) => ({
  metric: 'cold_start_ms', value, deviceClass: 'phone-mid', device: 'Test fixture phone',
  model: 'fixture-model-7b', backend: 'cpu', build: '0.0.601', at: `2026-12-${String(day).padStart(2, '0')}T10:0${index}:00.000Z`, source: 'measured',
}));

const firstRun = validateSamples([
  ...coldRun([5200, 5100, 5300, 5150, 5250], 18),
  { metric: 'prompt_first_token_ms', value: 6100, deviceClass: 'phone-mid', device: 'Test fixture phone', at: '2026-12-18T10:10:00.000Z' },
  { metric: 'tool_success_rate', value: 0.94, deviceClass: 'phone-mid', device: 'Test fixture phone', at: '2026-12-18T10:11:00.000Z' },
  { metric: 'tool_success_rate', value: 0.93, deviceClass: 'phone-mid', device: 'Test fixture phone', at: '2026-12-18T10:12:00.000Z' },
  { metric: 'tool_success_rate', value: 0.95, deviceClass: 'phone-mid', device: 'Test fixture phone', at: '2026-12-18T10:13:00.000Z' },
]);

it('records a baseline from the first run and reports honestly when a later run gets slower', () => {
  expect(firstRun.rejected).toEqual([]);
  const baselines = buildBaselines(firstRun.samples, 3);
  expect(baselines.map((b) => b.metric)).toEqual(['cold_start_ms', 'tool_success_rate']);

  const secondRun = validateSamples([
    ...coldRun([6900, 7000, 6800, 6950, 7050], 21),
    { metric: 'tool_success_rate', value: 0.95, deviceClass: 'phone-mid', at: '2026-12-21T11:00:00.000Z' },
    { metric: 'tool_success_rate', value: 0.96, deviceClass: 'phone-mid', at: '2026-12-21T11:01:00.000Z' },
    { metric: 'tool_success_rate', value: 0.94, deviceClass: 'phone-mid', at: '2026-12-21T11:02:00.000Z' },
  ]);
  const regression = detectRegressions(secondRun.samples, baselines);
  expect(regression.regressions).toHaveLength(1);
  expect(regression.regressions[0]).toMatchObject({ metric: 'cold_start_ms', previousMedian: 5200, currentMedian: 6950 });
  expect(regression.regressions[0].worseBy).toBeGreaterThan(0.2);

  const report = buildPerformanceReport({ samples: secondRun.samples, baselines });
  expect(report.regressions.regressions).toHaveLength(1);
  expect(report.regressions.regressions[0].message).toContain('Cold start on Phone, 6-8 GB RAM is worse');
  const overBudget = report.budgets.find((row) => row.metric === 'cold_start_ms' && row.deviceClass === 'phone-mid');
  expect(overBudget).toMatchObject({ status: 'over', budget: 6000 });
  const rateWithin = report.budgets.find((row) => row.metric === 'tool_success_rate' && row.deviceClass === 'phone-mid');
  expect(rateWithin).toMatchObject({ status: 'within', budget: 0.93 });
  // Metrics with only one sample on the first run never became a baseline and are not presented as measured.
  expect(report.metricsWithoutSamples).toContain('memory_mb');
  expect(report.metricsWithoutSamples).toContain('thermal_throttles_per_hour');
  expect(report.markdown).toContain('no data');
  expect(report.markdown).toContain('REGRESSION');
});

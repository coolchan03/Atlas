/**
 * Performance baselines, regression checks and the release report (audit H27).
 *
 * Samples are grouped by metric and device class. A baseline needs at least `minBaselineSamples` measured samples; a
 * regression is a median that is worse than the baseline by more than the tolerance (20% by default). Metrics with too
 * few samples or no baseline are listed as not assessed. The report never fills a gap with a made-up number.
 */
import {
  DEVICE_CLASSES, DEVICE_CLASS_LABELS, METRIC_IDS, PERFORMANCE_METRICS, PROVISIONAL_BUDGETS, metricDefinition,
  sampleKey, validateSamples,
  type BudgetTable, type DeviceClass, type PerformanceMetric, type PerformanceSample,
} from './metrics';

export interface MetricStats {
  count: number;
  median: number;
  p90: number;
  min: number;
  max: number;
  mean: number;
}

const round2 = (value: number): number => Math.round(value * 100) / 100;

/** Summary of a set of values. The p90 is the nearest-rank value at the 90th percentile (the slower end for latency). */
export function summariseValues(values: number[]): MetricStats | null {
  const clean = values.filter((value) => Number.isFinite(value)).sort((a, b) => a - b);
  if (clean.length === 0) return null;
  const n = clean.length;
  const mid = Math.floor(n / 2);
  const median = n % 2 === 1 ? clean[mid] : (clean[mid - 1] + clean[mid]) / 2;
  const p90Index = Math.max(0, Math.min(n - 1, Math.ceil(0.9 * n) - 1));
  const mean = clean.reduce((sum, value) => sum + value, 0) / n;
  return {
    count: n, median: round2(median), p90: round2(clean[p90Index]), min: round2(clean[0]),
    max: round2(clean[n - 1]), mean: round2(mean),
  };
}

export interface Baseline {
  metric: PerformanceMetric;
  deviceClass: DeviceClass;
  median: number;
  p90: number;
  count: number;
  updatedAt: string;
}

/** Builds baselines from measured samples only. Groups with fewer than `minSamples` samples get no baseline. */
export function buildBaselines(samples: PerformanceSample[], minSamples = 3): Baseline[] {
  const groups = new Map<string, PerformanceSample[]>();
  for (const sample of samples) {
    if ((sample.source ?? 'measured') !== 'measured') continue;
    const key = sampleKey(sample.metric, sample.deviceClass);
    groups.set(key, [...(groups.get(key) ?? []), sample]);
  }
  const baselines: Baseline[] = [];
  for (const group of groups.values()) {
    if (group.length < Math.max(1, minSamples)) continue;
    const stats = summariseValues(group.map((sample) => sample.value));
    if (!stats) continue;
    const updatedAt = group.map((sample) => sample.at).sort().slice(-1)[0];
    baselines.push({
      metric: group[0].metric, deviceClass: group[0].deviceClass,
      median: stats.median, p90: stats.p90, count: stats.count, updatedAt,
    });
  }
  return baselines.sort((a, b) => sampleKey(a.metric, a.deviceClass).localeCompare(sampleKey(b.metric, b.deviceClass)));
}

export const baselineKey = (metric: PerformanceMetric, deviceClass: DeviceClass): string => sampleKey(metric, deviceClass);

export interface RegressionFinding {
  metric: PerformanceMetric;
  deviceClass: DeviceClass;
  previousMedian: number;
  currentMedian: number;
  /** Relative change against the previous median; positive means worse. */
  worseBy: number;
  tolerance: number;
  samples: number;
  message: string;
}

export interface UnassessedGroup {
  metric: PerformanceMetric;
  deviceClass: DeviceClass;
  samples: number;
  reason: 'no-baseline' | 'too-few-samples';
  message: string;
}

export interface RegressionResult {
  regressions: RegressionFinding[];
  improvements: Array<{ metric: PerformanceMetric; deviceClass: DeviceClass; previousMedian: number; currentMedian: number; betterBy: number }>;
  unassessed: UnassessedGroup[];
  assessed: number;
}

const changeRatio = (metric: PerformanceMetric, previous: number, current: number): number => {
  const def = metricDefinition(metric);
  const eps = 1e-9;
  if (def.direction === 'lower-is-better') {
    return previous <= eps ? (current > eps ? 1 : 0) : (current - previous) / previous;
  }
  return previous <= eps ? 0 : (previous - current) / previous;
};

export interface RegressionOptions {
  /** Allowed relative worsening before it counts as a regression. Default 0.2 (20%). */
  tolerance?: number;
  /** Fewest current samples before a group is compared. Default 3. */
  minSamples?: number;
}

/** Compares current samples with baselines. Groups without enough samples or a baseline are listed, never guessed. */
export function detectRegressions(samples: PerformanceSample[], baselines: Baseline[], opts: RegressionOptions = {}): RegressionResult {
  const tolerance = Number.isFinite(opts.tolerance) && (opts.tolerance as number) >= 0 ? (opts.tolerance as number) : 0.2;
  const minSamples = Math.max(1, Math.floor(Number.isFinite(opts.minSamples) ? (opts.minSamples as number) : 3));
  const groups = new Map<string, PerformanceSample[]>();
  for (const sample of samples) {
    const key = sampleKey(sample.metric, sample.deviceClass);
    groups.set(key, [...(groups.get(key) ?? []), sample]);
  }
  const baselineByKey = new Map(baselines.map((b) => [baselineKey(b.metric, b.deviceClass), b]));
  const regressions: RegressionFinding[] = [];
  const improvements: RegressionResult['improvements'] = [];
  const unassessed: UnassessedGroup[] = [];
  let assessed = 0;
  for (const group of groups.values()) {
    const { metric, deviceClass } = group[0];
    const key = sampleKey(metric, deviceClass);
    const label = `${metricDefinition(metric).label} on ${DEVICE_CLASS_LABELS[deviceClass]}`;
    const baseline = baselineByKey.get(key);
    if (!baseline) {
      unassessed.push({ metric, deviceClass, samples: group.length, reason: 'no-baseline', message: `${label}: no baseline yet.` });
      continue;
    }
    if (group.length < minSamples) {
      unassessed.push({ metric, deviceClass, samples: group.length, reason: 'too-few-samples', message: `${label}: ${group.length} sample(s); at least ${minSamples} are needed to compare with the baseline.` });
      continue;
    }
    const stats = summariseValues(group.map((sample) => sample.value));
    if (!stats) continue;
    assessed += 1;
    const worseBy = Math.round(changeRatio(metric, baseline.median, stats.median) * 100) / 100;
    if (worseBy > tolerance) {
      regressions.push({
        metric, deviceClass, previousMedian: baseline.median, currentMedian: stats.median, worseBy, tolerance, samples: group.length,
        message: `${label} is worse: median ${stats.median} now against ${baseline.median} before (${Math.round(worseBy * 100)}% worse; allowed ${Math.round(tolerance * 100)}%).`,
      });
    } else if (worseBy < 0) {
      improvements.push({ metric, deviceClass, previousMedian: baseline.median, currentMedian: stats.median, betterBy: Math.round(-worseBy * 100) / 100 });
    }
  }
  return { regressions, improvements, unassessed, assessed };
}

export interface BudgetRow {
  metric: PerformanceMetric;
  deviceClass: DeviceClass;
  budget: number | null;
  median: number | null;
  p90: number | null;
  count: number;
  status: 'within' | 'over' | 'no-budget' | 'no-data';
  message: string;
}

export interface PerformanceReport {
  samples: PerformanceSample[];
  rejected: Array<{ index: number; problems: string[] }>;
  budgets: BudgetRow[];
  baselines: Baseline[];
  regressions: RegressionResult;
  metricsWithoutSamples: PerformanceMetric[];
  deviceClassesWithoutSamples: DeviceClass[];
  proposedBudgets: boolean;
  markdown: string;
}

const overBudget = (metric: PerformanceMetric, value: number, budget: number): boolean => {
  const def = metricDefinition(metric);
  return def.direction === 'lower-is-better' ? value > budget : value < budget;
};

const budgetRowsFor = (samples: PerformanceSample[], budgets: BudgetTable): BudgetRow[] => {
  const groups = new Map<string, PerformanceSample[]>();
  for (const sample of samples) {
    const key = sampleKey(sample.metric, sample.deviceClass);
    groups.set(key, [...(groups.get(key) ?? []), sample]);
  }
  const rows: BudgetRow[] = [];
  for (const def of PERFORMANCE_METRICS) {
    for (const deviceClass of DEVICE_CLASSES) {
      const budget = budgets[deviceClass]?.[def.id] ?? null;
      const group = groups.get(sampleKey(def.id, deviceClass)) ?? [];
      const stats = summariseValues(group.map((sample) => sample.value));
      const label = `${def.label} on ${DEVICE_CLASS_LABELS[deviceClass]}`;
      if (!stats) {
        rows.push({ metric: def.id, deviceClass, budget, median: null, p90: null, count: 0, status: budget === null ? 'no-budget' : 'no-data', message: `${label}: no samples yet.` });
        continue;
      }
      if (budget === null) {
        rows.push({ metric: def.id, deviceClass, budget: null, median: stats.median, p90: stats.p90, count: stats.count, status: 'no-budget', message: `${label}: median ${stats.median} ${def.unit} (no budget set).` });
        continue;
      }
      const over = overBudget(def.id, stats.median, budget);
      rows.push({
        metric: def.id, deviceClass, budget, median: stats.median, p90: stats.p90, count: stats.count,
        status: over ? 'over' : 'within',
        message: over
          ? `${label}: median ${stats.median} ${def.unit} is over the proposed budget of ${budget} ${def.unit}.`
          : `${label}: median ${stats.median} ${def.unit} is within the proposed budget of ${budget} ${def.unit}.`,
      });
    }
  }
  return rows;
};

const formatValue = (metric: PerformanceMetric, value: number | null): string => {
  if (value === null) return 'no data';
  const def = metricDefinition(metric);
  return def.rate ? `${(value * 100).toFixed(1)}%` : `${value} ${def.unit}`;
};

function buildMarkdown(report: Omit<PerformanceReport, 'markdown'>, baselines: Baseline[]): string {
  const lines: string[] = [];
  lines.push('# Performance report (audit H27)', '');
  lines.push('This report uses only recorded samples. Metrics without samples are shown as "no data" and are never filled in.', '');
  lines.push(`Recorded samples: ${report.samples.length} valid, ${report.rejected.length} rejected. Budgets are proposed targets, not device measurements.`, '');
  lines.push('## Budget check', '');
  lines.push('| Metric | Device class | Samples | Median | P90 | Budget | Status |', '| --- | --- | ---: | --- | --- | --- | --- |');
  for (const row of report.budgets) {
    const def = metricDefinition(row.metric);
    lines.push(`| ${def.label} | ${DEVICE_CLASS_LABELS[row.deviceClass]} | ${row.count} | ${formatValue(row.metric, row.median)} | ${formatValue(row.metric, row.p90)} | ${row.budget === null ? 'none' : formatValue(row.metric, row.budget)} | ${row.status} |`);
  }
  lines.push('', '## Regressions against baselines', '');
  if (report.regressions.regressions.length === 0) lines.push('No regression was found in the groups that could be compared.');
  for (const finding of report.regressions.regressions) lines.push(`- REGRESSION: ${finding.message}`);
  for (const improvement of report.regressions.improvements) {
    lines.push(`- Improved: ${metricDefinition(improvement.metric).label} on ${DEVICE_CLASS_LABELS[improvement.deviceClass]} (median ${improvement.previousMedian} to ${improvement.currentMedian}).`);
  }
  for (const item of report.regressions.unassessed) lines.push(`- Not assessed: ${item.message}`);
  lines.push('', `Baselines: ${baselines.length} group(s); compared groups: ${report.regressions.assessed}.`);
  lines.push('', '## Data still missing', '');
  lines.push(`- Metrics with no samples: ${report.metricsWithoutSamples.length ? report.metricsWithoutSamples.join(', ') : 'none'}.`);
  lines.push(`- Device classes with no samples: ${report.deviceClassesWithoutSamples.length ? report.deviceClassesWithoutSamples.join(', ') : 'none'}.`);
  lines.push('- Cold start, prompt-to-first-token, tool success, memory, thermal and battery numbers must be recorded on real devices and models before any release claim. Device tests are tracked separately in docs/AUDIT_IMPLEMENTATION_2026-12-23.md.');
  return lines.join('\n');
}

export interface PerformanceReportInput {
  samples: unknown[];
  /** Baselines to compare with. When omitted they are built from these samples (useful for a first look only). */
  baselines?: Baseline[];
  budgets?: BudgetTable;
  regression?: RegressionOptions;
  minBaselineSamples?: number;
}

/** Validates samples, checks proposed budgets, compares baselines and returns a markdown report that never invents data. */
export function buildPerformanceReport(input: PerformanceReportInput): PerformanceReport {
  const validated = validateSamples(input.samples ?? []);
  const budgets = input.budgets ?? PROVISIONAL_BUDGETS;
  const baselines = input.baselines ?? buildBaselines(validated.samples, input.minBaselineSamples ?? 3);
  const regressions = detectRegressions(validated.samples, baselines, input.regression);
  const budgetRows = budgetRowsFor(validated.samples, budgets);
  const metricsWithoutSamples = METRIC_IDS.filter((metric) => !validated.samples.some((sample) => sample.metric === metric));
  const deviceClassesWithoutSamples = DEVICE_CLASSES.filter((deviceClass) => !validated.samples.some((sample) => sample.deviceClass === deviceClass));
  const partial: Omit<PerformanceReport, 'markdown'> = {
    samples: validated.samples, rejected: validated.rejected, budgets: budgetRows, baselines, regressions,
    metricsWithoutSamples, deviceClassesWithoutSamples, proposedBudgets: input.budgets === undefined,
  };
  return { ...partial, markdown: buildMarkdown(partial, baselines) };
}

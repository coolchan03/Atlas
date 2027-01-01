/** Honest performance aggregation from app-supplied samples. Empty input stays empty; no baseline is invented. */

export type PerformanceKind = 'coldStart' | 'firstToken' | 'toolLatency';
export const PERFORMANCE_KINDS: readonly PerformanceKind[] = ['coldStart', 'firstToken', 'toolLatency'];

export interface PerformanceSample {
  kind: PerformanceKind;
  durationMs: number;
  at: number;
  label?: string;
}

export interface PerformanceStats {
  kind: PerformanceKind;
  count: number;
  minMs: number;
  maxMs: number;
  meanMs: number;
  medianMs: number;
  p95Ms: number;
}

export interface PerformanceSummary {
  measured: boolean;
  totalSamples: number;
  kinds: Partial<Record<PerformanceKind, PerformanceStats>>;
}

function percentile(sorted: readonly number[], fraction: number): number {
  const rank = Math.max(1, Math.ceil(fraction * sorted.length));
  return sorted[Math.min(sorted.length - 1, rank - 1)];
}

function statsFor(kind: PerformanceKind, values: readonly number[]): PerformanceStats {
  const sorted = [...values].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, value) => acc + value, 0);
  const middle = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];
  return {
    kind, count: sorted.length, minMs: sorted[0], maxMs: sorted[sorted.length - 1],
    meanMs: sum / sorted.length, medianMs: median, p95Ms: percentile(sorted, 0.95),
  };
}

/** Drops invalid, negative and non-finite samples. A sample must be supplied by a real measured event. */
export function summarizePerformanceSamples(samples: readonly PerformanceSample[]): PerformanceSummary {
  const groups: Record<PerformanceKind, number[]> = { coldStart: [], firstToken: [], toolLatency: [] };
  let total = 0;
  for (const sample of samples ?? []) {
    if (!sample || !PERFORMANCE_KINDS.includes(sample.kind)) continue;
    if (typeof sample.durationMs !== 'number' || !Number.isFinite(sample.durationMs) || sample.durationMs < 0) continue;
    if (typeof sample.at !== 'number' || !Number.isFinite(sample.at) || sample.at < 0) continue;
    groups[sample.kind].push(sample.durationMs);
    total += 1;
  }
  const kinds: Partial<Record<PerformanceKind, PerformanceStats>> = {};
  for (const kind of PERFORMANCE_KINDS) {
    if (groups[kind].length) kinds[kind] = statsFor(kind, groups[kind]);
  }
  return { measured: total > 0, totalSamples: total, kinds };
}

/** Small recorder that accepts real samples from app code; it never adds placeholder values. */
export function createPerformanceRecorder(now: () => number = () => Date.now()) {
  const samples: PerformanceSample[] = [];
  return {
    record(kind: PerformanceKind, durationMs: number, label?: string): PerformanceSample | null {
      if (!PERFORMANCE_KINDS.includes(kind) || !Number.isFinite(durationMs) || durationMs < 0) return null;
      const at = now();
      if (!Number.isFinite(at) || at < 0) return null;
      const sample: PerformanceSample = { kind, durationMs, at, ...(label?.trim() ? { label: label.trim().slice(0, 80) } : {}) };
      samples.push(sample);
      return sample;
    },
    samples(): PerformanceSample[] { return [...samples]; },
    summary(): PerformanceSummary { return summarizePerformanceSamples(samples); },
    clear(): void { samples.length = 0; },
  };
}

export function performanceKindLabel(kind: PerformanceKind): string {
  if (kind === 'coldStart') return 'Cold start';
  if (kind === 'firstToken') return 'First token';
  return 'Tool latency';
}

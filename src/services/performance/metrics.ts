/**
 * Performance budgets and measurement rules (audit H27).
 *
 * Defines the seven metrics the audit asks for, their units, which way is better, and a set of PROVISIONAL budgets per
 * device class. The budgets are targets for release checks, not measurements: no number here was read from a device.
 * Real samples must come from timed runs and are compared with baselines by the functions in `report.ts`.
 */

export type PerformanceMetric =
  | 'cold_start_ms'
  | 'prompt_first_token_ms'
  | 'tool_success_rate'
  | 'tool_latency_ms'
  | 'memory_mb'
  | 'thermal_throttles_per_hour'
  | 'battery_pct_per_hour'
  | 'crash_free_rate';

export type DeviceClass = 'phone-low' | 'phone-mid' | 'phone-high' | 'tablet' | 'windows-web';

export type MetricDirection = 'lower-is-better' | 'higher-is-better';

export interface MetricDefinition {
  readonly id: PerformanceMetric;
  readonly label: string;
  readonly unit: string;
  readonly direction: MetricDirection;
  /** True for rates between 0 and 1. */
  readonly rate: boolean;
  readonly description: string;
}

export const PERFORMANCE_METRICS: readonly MetricDefinition[] = [
  { id: 'cold_start_ms', label: 'Cold start', unit: 'ms', direction: 'lower-is-better', rate: false, description: 'Time from app launch until the first usable screen.' },
  { id: 'prompt_first_token_ms', label: 'Prompt to first token', unit: 'ms', direction: 'lower-is-better', rate: false, description: 'Time from sending a prompt until the first streamed token.' },
  { id: 'tool_success_rate', label: 'Tool success rate', unit: 'ratio', direction: 'higher-is-better', rate: true, description: 'Share of tool calls that finished with status ok, from 0 to 1.' },
  { id: 'tool_latency_ms', label: 'Tool latency', unit: 'ms', direction: 'lower-is-better', rate: false, description: 'Time from a tool call starting until its result is ready.' },
  { id: 'memory_mb', label: 'Memory use', unit: 'MB', direction: 'lower-is-better', rate: false, description: 'Peak process memory while a normal chat and a loaded model run.' },
  { id: 'thermal_throttles_per_hour', label: 'Thermal throttles', unit: 'per hour', direction: 'lower-is-better', rate: false, description: 'How often the system slows the app because of heat in one hour of use.' },
  { id: 'battery_pct_per_hour', label: 'Battery use', unit: '% per hour', direction: 'lower-is-better', rate: false, description: 'Battery percentage points used in one hour of active use.' },
  { id: 'crash_free_rate', label: 'Crash-free runs', unit: 'ratio', direction: 'higher-is-better', rate: true, description: 'Share of sessions that ended without a crash, from 0 to 1.' },
];

export const DEVICE_CLASSES: readonly DeviceClass[] = ['phone-low', 'phone-mid', 'phone-high', 'tablet', 'windows-web'];

export const DEVICE_CLASS_LABELS: Record<DeviceClass, string> = {
  'phone-low': 'Phone, 4 GB RAM or less',
  'phone-mid': 'Phone, 6-8 GB RAM',
  'phone-high': 'Phone, 12 GB RAM or more',
  tablet: 'Tablet',
  'windows-web': 'Windows desktop or web',
};

export type BudgetTable = Record<DeviceClass, Partial<Record<PerformanceMetric, number>>>;

/**
 * Proposed release budgets, per device class. These are starting targets to be replaced by measured baselines; the
 * report labels them as proposed and states how many real samples exist for every metric.
 */
export const PROVISIONAL_BUDGETS: BudgetTable = {
  'phone-low': {
    cold_start_ms: 8000, prompt_first_token_ms: 12000, tool_success_rate: 0.90, tool_latency_ms: 3500, memory_mb: 2048,
    thermal_throttles_per_hour: 1, battery_pct_per_hour: 12, crash_free_rate: 0.99,
  },
  'phone-mid': {
    cold_start_ms: 6000, prompt_first_token_ms: 8000, tool_success_rate: 0.93, tool_latency_ms: 2500, memory_mb: 3072,
    thermal_throttles_per_hour: 1, battery_pct_per_hour: 10, crash_free_rate: 0.99,
  },
  'phone-high': {
    cold_start_ms: 4500, prompt_first_token_ms: 5000, tool_success_rate: 0.95, tool_latency_ms: 1500, memory_mb: 4096,
    thermal_throttles_per_hour: 0.5, battery_pct_per_hour: 8, crash_free_rate: 0.99,
  },
  tablet: {
    cold_start_ms: 5000, prompt_first_token_ms: 6000, tool_success_rate: 0.95, tool_latency_ms: 2000, memory_mb: 4096,
    thermal_throttles_per_hour: 0.5, battery_pct_per_hour: 9, crash_free_rate: 0.99,
  },
  'windows-web': {
    cold_start_ms: 3500, prompt_first_token_ms: 4000, tool_success_rate: 0.95, tool_latency_ms: 1200, memory_mb: 2048,
    thermal_throttles_per_hour: 0, battery_pct_per_hour: 6, crash_free_rate: 0.99,
  },
};

export const METRIC_IDS: readonly PerformanceMetric[] = PERFORMANCE_METRICS.map((metric) => metric.id);

export const metricDefinition = (id: PerformanceMetric): MetricDefinition =>
  PERFORMANCE_METRICS.find((metric) => metric.id === id) ?? PERFORMANCE_METRICS[0];

export const isMetric = (value: unknown): value is PerformanceMetric =>
  typeof value === 'string' && (METRIC_IDS as readonly string[]).includes(value);

export const isDeviceClass = (value: unknown): value is DeviceClass =>
  typeof value === 'string' && (DEVICE_CLASSES as readonly string[]).includes(value);

export interface PerformanceSample {
  metric: PerformanceMetric;
  value: number;
  deviceClass: DeviceClass;
  device?: string;
  model?: string;
  backend?: string;
  build?: string;
  /** Operating system and version of the test device. */
  osVersion?: string;
  /** Name of the dataset or benchmark run that produced the sample. */
  dataset?: string;
  /** ISO date or date-time of the run. */
  at: string;
  /** Where the number came from. Only `measured` samples are used for baselines; `imported` samples are reported but not trusted as a baseline. */
  source?: 'measured' | 'imported';
}

const ISO_DATE_TIME = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;
const isIsoDate = (text: unknown): boolean => typeof text === 'string' && ISO_DATE_TIME.test(text.trim()) && !Number.isNaN(Date.parse(text.trim()));

export interface SampleCheck {
  readonly ok: boolean;
  readonly problems: string[];
}

/** Checks one sample. A number is valid only when it is finite, not negative, and inside 0..1 for a rate metric. */
export function checkSample(sample: unknown): SampleCheck {
  const problems: string[] = [];
  if (!sample || typeof sample !== 'object') return { ok: false, problems: ['The sample is not an object.'] };
  const raw = sample as Record<string, unknown>;
  if (!isMetric(raw.metric)) problems.push(`Unknown metric "${String(raw.metric ?? '')}".`);
  else if (typeof raw.value === 'number') {
    const def = metricDefinition(raw.metric);
    if (!Number.isFinite(raw.value)) problems.push('The value is not a finite number.');
    else if (raw.value < 0) problems.push('The value cannot be negative.');
    else if (def.rate && raw.value > 1) problems.push(`${def.label} is a ratio between 0 and 1.`);
  } else problems.push('The value must be a number.');
  if (!isDeviceClass(raw.deviceClass)) problems.push(`Unknown device class "${String(raw.deviceClass ?? '')}".`);
  if (!isIsoDate(raw.at)) problems.push('The date must be a real ISO date or date-time.');
  if (raw.source !== undefined && raw.source !== 'measured' && raw.source !== 'imported') problems.push('The source must be "measured" or "imported".');
  return { ok: problems.length === 0, problems };
}

export interface ValidatedSamples {
  readonly samples: PerformanceSample[];
  /** Samples that failed a check, with their original index and the problems. They are never counted. */
  readonly rejected: Array<{ index: number; problems: string[] }>;
}

/** Keeps only well-formed samples and reports every bad one instead of guessing its missing fields. */
export function validateSamples(input: unknown[]): ValidatedSamples {
  const samples: PerformanceSample[] = [];
  const rejected: Array<{ index: number; problems: string[] }> = [];
  input.forEach((entry, index) => {
    const check = checkSample(entry);
    if (!check.ok) { rejected.push({ index, problems: check.problems }); return; }
    const raw = entry as Record<string, unknown>;
    samples.push({
      metric: raw.metric as PerformanceMetric,
      value: raw.value as number,
      deviceClass: raw.deviceClass as DeviceClass,
      at: String(raw.at).trim(),
      source: raw.source === 'imported' ? 'imported' : 'measured',
      ...(typeof raw.device === 'string' && raw.device.trim() ? { device: raw.device.trim().slice(0, 80) } : {}),
      ...(typeof raw.model === 'string' && raw.model.trim() ? { model: raw.model.trim().slice(0, 80) } : {}),
      ...(typeof raw.backend === 'string' && raw.backend.trim() ? { backend: raw.backend.trim().slice(0, 40) } : {}),
      ...(typeof raw.build === 'string' && raw.build.trim() ? { build: raw.build.trim().slice(0, 40) } : {}),
      ...(typeof raw.osVersion === 'string' && raw.osVersion.trim() ? { osVersion: raw.osVersion.trim().slice(0, 80) } : {}),
      ...(typeof raw.dataset === 'string' && raw.dataset.trim() ? { dataset: raw.dataset.trim().slice(0, 120) } : {}),
    });
  });
  return { samples, rejected };
}

export const sampleKey = (metric: PerformanceMetric, deviceClass: DeviceClass): string => `${metric}|${deviceClass}`;

export const isBetter = (metric: PerformanceMetric, a: number, b: number): boolean => {
  const def = metricDefinition(metric);
  return def.direction === 'lower-is-better' ? a < b : a > b;
};

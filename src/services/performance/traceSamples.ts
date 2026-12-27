/**
 * Converts one measured trace into performance samples (audit N21).
 *
 * A trace is only turned into samples for the numbers the caller really measured. Missing fields are left out, so the
 * dashboard never shows a guessed value. Every sample keeps the device, model, backend, build, OS and dataset that
 * produced it.
 */
import { validateSamples, type DeviceClass, type PerformanceMetric, type PerformanceSample } from './metrics';

export interface MeasuredTrace {
  deviceClass: DeviceClass;
  device?: string;
  model?: string;
  backend?: string;
  build?: string;
  osVersion?: string;
  dataset?: string;
  /** ISO date or date-time of the trace. Defaults to now. */
  at?: string;
  coldStartMs?: number;
  promptFirstTokenMs?: number;
  toolLatencyMs?: number;
  toolSuccessRate?: number;
  peakMemoryMb?: number;
  thermalThrottlesPerHour?: number;
  batteryPctPerHour?: number;
  crashFreeRate?: number;
}

const TRACE_FIELDS: ReadonlyArray<readonly [keyof MeasuredTrace, PerformanceMetric]> = [
  ['coldStartMs', 'cold_start_ms'],
  ['promptFirstTokenMs', 'prompt_first_token_ms'],
  ['toolLatencyMs', 'tool_latency_ms'],
  ['toolSuccessRate', 'tool_success_rate'],
  ['peakMemoryMb', 'memory_mb'],
  ['thermalThrottlesPerHour', 'thermal_throttles_per_hour'],
  ['batteryPctPerHour', 'battery_pct_per_hour'],
  ['crashFreeRate', 'crash_free_rate'],
];

/** Builds measured samples from the fields of one trace. Invalid or absent fields are not turned into samples. */
export function samplesFromMeasuredTrace(trace: MeasuredTrace): PerformanceSample[] {
  const at = trace.at ?? new Date().toISOString();
  const provenance = {
    deviceClass: trace.deviceClass,
    at,
    source: 'measured' as const,
    ...(trace.device ? { device: trace.device } : {}),
    ...(trace.model ? { model: trace.model } : {}),
    ...(trace.backend ? { backend: trace.backend } : {}),
    ...(trace.build ? { build: trace.build } : {}),
    ...(trace.osVersion ? { osVersion: trace.osVersion } : {}),
    ...(trace.dataset ? { dataset: trace.dataset } : {}),
  };
  const raw: Array<Record<string, unknown>> = [];
  for (const [field, metric] of TRACE_FIELDS) {
    const value = trace[field];
    if (typeof value === 'number') raw.push({ ...provenance, metric, value });
  }
  return validateSamples(raw).samples;
}

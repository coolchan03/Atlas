/**
 * Measured model performance records (audit AG-023).
 *
 * Only values the runtime actually reports are kept: time to first token, tokens per second, RAM, VRAM,
 * thermal throttling/level, task outcomes and the backend that actually ran the model. A missing value stays
 * unknown; nothing is derived from a model file name and no acceleration is claimed without a runtime backend.
 * The records are kept in memory for the current session and capped, so they never grow without bound.
 */
export type ModelPerformanceBackend = 'cpu' | 'gpu' | 'npu' | 'unknown';

export const TASK_SUCCESS_WINDOW = 20;
export const MAX_REPLY_RECORDS = 200;
export const MAX_TASK_RECORDS = 200;

const CPU_NAMES = new Set(['cpu', 'llama-cpu', 'cpu-only']);
const GPU_NAMES = new Set(['gpu', 'opencl', 'vulkan', 'metal', 'cuda', 'd3d12', 'directml']);
const NPU_NAMES = new Set(['npu', 'htp', 'qnn', 'hexagon']);

/** Maps only an explicit runtime backend report to CPU, GPU, NPU or unknown. File names are never inspected. */
export function normalizeReportedBackend(value: unknown): ModelPerformanceBackend {
  if (typeof value !== 'string') return 'unknown';
  const key = value.trim().toLowerCase();
  if (CPU_NAMES.has(key)) return 'cpu';
  if (GPU_NAMES.has(key)) return 'gpu';
  if (NPU_NAMES.has(key)) return 'npu';
  return 'unknown';
}

export interface ModelReplyMeasurementInput {
  at?: number;
  modelId?: string;
  modelName?: string;
  /** Backend string reported by the runtime (for example 'cpu', 'opencl', 'htp'). */
  backend?: string | null;
  /** Measured time to first token in milliseconds. */
  ttftMs?: number | null;
  /** Measured decode speed, tokens per second. */
  tokensPerSecond?: number | null;
  /** Measured decode time and token count; used only when both are reported and tokensPerSecond is absent. */
  decodeMs?: number | null;
  outputTokens?: number | null;
  promptTokens?: number | null;
  ramMB?: number | null;
  vramMB?: number | null;
  /** Android thermal status (0 none ... 3 severe ... 6 shutdown) when reported. */
  thermalLevel?: number | null;
  /** True when the runtime or thermal monitor reported throttling during the reply. */
  throttled?: boolean | null;
}

export interface ModelReplyMeasurement {
  at: number;
  modelId?: string;
  modelName?: string;
  backend: ModelPerformanceBackend;
  ttftMs?: number;
  tokensPerSecond?: number;
  promptTokens?: number;
  outputTokens?: number;
  ramMB?: number;
  vramMB?: number;
  thermalLevel?: number;
  throttled?: boolean;
}

export interface ModelTaskOutcomeInput {
  taskId: string;
  ok: boolean;
  at?: number;
  modelId?: string;
}

export interface ModelTaskOutcome {
  taskId: string;
  ok: boolean;
  at: number;
  modelId?: string;
}

let replies: ModelReplyMeasurement[] = [];
let tasks: ModelTaskOutcome[] = [];
const taskIds = new Set<string>();
const listeners = new Set<() => void>();

const emit = (): void => { listeners.forEach((listener) => listener()); };

export function subscribeModelPerformance(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function getModelReplyMeasurements(): readonly ModelReplyMeasurement[] { return replies; }
export function getModelTaskOutcomes(): readonly ModelTaskOutcome[] { return tasks; }

const positive = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined;
const nonNegative = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;

function cleanText(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, 120) : undefined;
}

/** Keeps one measured reply. Absent, zero or non-finite fields are left out instead of being guessed. */
export function recordModelReply(input: ModelReplyMeasurementInput): ModelReplyMeasurement {
  const outputTokens = nonNegative(input.outputTokens);
  const explicitTps = positive(input.tokensPerSecond);
  const decodeMs = positive(input.decodeMs);
  const derivedTps = outputTokens !== undefined && outputTokens > 0 && decodeMs !== undefined
    ? Math.round((outputTokens / (decodeMs / 1000)) * 100) / 100 : undefined;
  const tokensPerSecond = explicitTps !== undefined ? Math.round(explicitTps * 100) / 100 : derivedTps;
  const ttftMs = positive(input.ttftMs);
  const ramMB = positive(input.ramMB);
  const vramMB = positive(input.vramMB);
  const thermalLevel = nonNegative(input.thermalLevel);
  const throttled = typeof input.throttled === 'boolean' ? input.throttled : undefined;
  const promptTokens = nonNegative(input.promptTokens);
  const modelId = cleanText(input.modelId);
  const modelName = cleanText(input.modelName);
  const entry: ModelReplyMeasurement = {
    at: positive(input.at) ?? Date.now(),
    backend: normalizeReportedBackend(input.backend),
    ...(modelId ? { modelId } : {}),
    ...(modelName ? { modelName } : {}),
    ...(ttftMs !== undefined ? { ttftMs } : {}),
    ...(tokensPerSecond !== undefined ? { tokensPerSecond } : {}),
    ...(promptTokens !== undefined ? { promptTokens } : {}),
    ...(outputTokens !== undefined ? { outputTokens } : {}),
    ...(ramMB !== undefined ? { ramMB } : {}),
    ...(vramMB !== undefined ? { vramMB } : {}),
    ...(thermalLevel !== undefined ? { thermalLevel } : {}),
    ...(throttled !== undefined ? { throttled } : {}),
  };
  replies = [...replies, entry].slice(-MAX_REPLY_RECORDS);
  emit();
  return entry;
}

/** Records one real task outcome once per task id. Returns false when the id is invalid or already recorded. */
export function recordModelTaskOutcome(input: ModelTaskOutcomeInput): boolean {
  const taskId = cleanText(input?.taskId);
  if (!taskId || typeof input.ok !== 'boolean' || taskIds.has(taskId)) return false;
  const modelId = cleanText(input.modelId);
  const outcome: ModelTaskOutcome = {
    taskId, ok: input.ok, at: positive(input.at) ?? Date.now(), ...(modelId ? { modelId } : {}),
  };
  tasks = [...tasks, outcome];
  taskIds.add(taskId);
  while (tasks.length > MAX_TASK_RECORDS) {
    const removed = tasks.shift();
    if (removed) taskIds.delete(removed.taskId);
  }
  emit();
  return true;
}

export interface TaskSuccessSummary {
  windowSize: number;
  recorded: number;
  successes: number;
  failures: number;
  successRate: number | null;
  /** True only when the full 20-task window has real outcomes. */
  complete: boolean;
}

export interface ModelPerformanceSummary {
  replies: number;
  models: string[];
  ttftMs: { count: number; median: number | null; latest: number | null };
  tokensPerSecond: { count: number; median: number | null; latest: number | null };
  peakRamMB: number | null;
  peakVramMB: number | null;
  thermal: { readings: number; throttledCount: number; latestLevel: number | null; latestThrottled: boolean | null };
  backends: ModelPerformanceBackend[];
  backendCounts: Record<ModelPerformanceBackend, number>;
  unknownBackendReplies: number;
  taskSuccess: TaskSuccessSummary;
}

function medianOf(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

const latestOf = (values: number[]): number | null => (values.length ? values[values.length - 1] : null);

function throttledFor(entry: ModelReplyMeasurement): boolean | undefined {
  if (typeof entry.throttled === 'boolean') return entry.throttled;
  if (typeof entry.thermalLevel === 'number') return entry.thermalLevel >= 3;
  return undefined;
}

/** Summarises the measured records. Missing values stay null; a short task sample is reported as incomplete. */
export function summarizeModelPerformance(input?: {
  replies?: readonly ModelReplyMeasurement[];
  tasks?: readonly ModelTaskOutcome[];
}): ModelPerformanceSummary {
  const records = input?.replies ?? replies;
  const outcomes = input?.tasks ?? tasks;
  const ttfts = records.flatMap((entry) => (typeof entry.ttftMs === 'number' ? [entry.ttftMs] : []));
  const speeds = records.flatMap((entry) => (typeof entry.tokensPerSecond === 'number' ? [entry.tokensPerSecond] : []));
  const rams = records.flatMap((entry) => (typeof entry.ramMB === 'number' ? [entry.ramMB] : []));
  const vrams = records.flatMap((entry) => (typeof entry.vramMB === 'number' ? [entry.vramMB] : []));
  const thermalEntries = records.flatMap((entry) => {
    const throttled = throttledFor(entry);
    return throttled === undefined && typeof entry.thermalLevel !== 'number' ? [] : [{ entry, throttled }];
  });
  const throttledCount = thermalEntries.filter((item) => item.throttled === true).length;
  const lastThermal = thermalEntries.length ? thermalEntries[thermalEntries.length - 1] : null;
  const backendCounts: Record<ModelPerformanceBackend, number> = { cpu: 0, gpu: 0, npu: 0, unknown: 0 };
  for (const entry of records) backendCounts[entry.backend] += 1;
  const backends = (Object.keys(backendCounts) as ModelPerformanceBackend[]).filter((key) => backendCounts[key] > 0);
  const models = [...new Set(records.map((entry) => entry.modelName ?? entry.modelId).filter((value): value is string => !!value))];
  const window = outcomes.slice(-TASK_SUCCESS_WINDOW);
  const successes = window.filter((item) => item.ok).length;
  const taskSuccess: TaskSuccessSummary = {
    windowSize: TASK_SUCCESS_WINDOW,
    recorded: window.length,
    successes,
    failures: window.length - successes,
    successRate: window.length ? successes / window.length : null,
    complete: window.length === TASK_SUCCESS_WINDOW,
  };
  return {
    replies: records.length,
    models,
    ttftMs: { count: ttfts.length, median: medianOf(ttfts), latest: latestOf(ttfts) },
    tokensPerSecond: { count: speeds.length, median: medianOf(speeds), latest: latestOf(speeds) },
    peakRamMB: rams.length ? Math.max(...rams) : null,
    peakVramMB: vrams.length ? Math.max(...vrams) : null,
    thermal: {
      readings: thermalEntries.length,
      throttledCount,
      latestLevel: lastThermal?.entry.thermalLevel ?? null,
      latestThrottled: lastThermal?.throttled ?? null,
    },
    backends, backendCounts,
    unknownBackendReplies: backendCounts.unknown,
    taskSuccess,
  };
}

const BACKEND_LABEL: Record<ModelPerformanceBackend, string> = { cpu: 'CPU', gpu: 'GPU', npu: 'NPU', unknown: 'Unknown' };

/** Plain lines for Diagnostics and the Models screen. Unknown values are named as unknown, never filled in. */
export function formatModelPerformanceLines(summary: ModelPerformanceSummary): string[] {
  const lines: string[] = [];
  lines.push(`Measured model performance (this session): ${summary.replies} recorded repl${summary.replies === 1 ? 'y' : 'ies'}${summary.models.length ? ` for ${summary.models.join(', ')}` : ''}.`);
  lines.push(summary.ttftMs.count
    ? `Time to first token: median ${(summary.ttftMs.median! / 1000).toFixed(2)} s (${summary.ttftMs.count} measured; latest ${(summary.ttftMs.latest! / 1000).toFixed(2)} s).`
    : 'Time to first token: not reported by the runtime.');
  lines.push(summary.tokensPerSecond.count
    ? `Tokens per second: median ${summary.tokensPerSecond.median!.toFixed(1)} (${summary.tokensPerSecond.count} measured; latest ${summary.tokensPerSecond.latest!.toFixed(1)}).`
    : 'Tokens per second: not reported by the runtime.');
  const memory: string[] = [];
  if (summary.peakRamMB !== null) memory.push(`RAM peak ${Math.round(summary.peakRamMB)} MB`);
  if (summary.peakVramMB !== null) memory.push(`VRAM peak ${Math.round(summary.peakVramMB)} MB`);
  lines.push(memory.length ? `Memory reported by the runtime: ${memory.join(', ')}.` : 'Memory reported by the runtime: not reported.');
  lines.push(summary.thermal.readings
    ? `Thermal: throttled during ${summary.thermal.throttledCount} of ${summary.thermal.readings} replies with a thermal reading${summary.thermal.latestLevel !== null ? `; latest level ${summary.thermal.latestLevel}` : ''}${summary.thermal.latestThrottled === null ? '' : summary.thermal.latestThrottled ? ' (throttled)' : ' (not throttled)'}.`
    : 'Thermal: throttling not reported by the runtime.');
  lines.push(summary.replies
    ? `Backend actually reported by the runtime: ${summary.backends.map((key) => `${BACKEND_LABEL[key]}${key === 'unknown' ? ` (${summary.backendCounts.unknown})` : ''}`).join(', ')}. No backend is inferred from a model file name.`
    : 'Backend actually reported by the runtime: unknown (no reply measured yet).');
  const t = summary.taskSuccess;
  lines.push(t.recorded
    ? `Task success: ${t.successes} of ${t.recorded} succeeded (${Math.round((t.successRate ?? 0) * 100)}%) in the latest ${t.windowSize}-task window${t.complete ? '' : `; ${t.windowSize - t.recorded} more real task outcomes needed for a full window`}.`
    : `Task success: no measured task outcomes yet (a full window is ${t.windowSize} real tasks).`);
  return lines;
}

export function resetModelPerformance(): void {
  replies = [];
  tasks = [];
  taskIds.clear();
  emit();
}

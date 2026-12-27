/**
 * Speed and memory numbers for a manual model comparison. Measured values are labelled as measured;
 * anything worked out from text length or file size is labelled as an estimate. Pure.
 */
import { textOverheadMultiplier } from '../services/activeModelService/types';
import type { CompareModel, FixtureResult, ModelCompareSummary } from './types';

const BYTES_PER_GIB = 1024 ** 3;
/** Rough text-token estimate when the engine does not report token counts: about 4 characters per token. */
export const CHARS_PER_TOKEN_ESTIMATE = 4;

/** Estimated token count from reply text. Pure; labelled as an estimate wherever it is used. */
export function estimateTokenCount(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return Math.max(1, Math.ceil(trimmed.length / CHARS_PER_TOKEN_ESTIMATE));
}

export interface SpeedInput {
  text: string;
  wallMs?: number;
  decodeMs?: number;
  completionTokens?: number;
  tokensPerSecond?: number;
  speedEstimated?: boolean;
}

export interface SpeedResult {
  tokensPerSecond: number;
  speedEstimated: boolean;
  tokensEstimated: boolean;
}

/** Uses native decode speed when reported, else tokens over measured time, else a labelled estimate from text. */
export function resolveSpeed(input: SpeedInput): SpeedResult {
  const reported = Number(input.tokensPerSecond);
  if (Number.isFinite(reported) && reported > 0) {
    return { tokensPerSecond: Math.round(reported * 10) / 10, speedEstimated: !!input.speedEstimated, tokensEstimated: input.completionTokens == null };
  }
  const decodeMs = Number(input.decodeMs);
  const wallMs = Number(input.wallMs);
  const measuredMs = Number.isFinite(decodeMs) && decodeMs > 0 ? decodeMs : Number.isFinite(wallMs) && wallMs > 0 ? wallMs : 0;
  const reportedTokens = Number(input.completionTokens);
  if (Number.isFinite(reportedTokens) && reportedTokens > 0 && measuredMs > 0) {
    return { tokensPerSecond: Math.round((reportedTokens / (measuredMs / 1000)) * 10) / 10, speedEstimated: false, tokensEstimated: false };
  }
  const tokens = estimateTokenCount(input.text);
  if (tokens > 0 && measuredMs > 0) {
    return { tokensPerSecond: Math.round((tokens / (measuredMs / 1000)) * 10) / 10, speedEstimated: true, tokensEstimated: true };
  }
  if (tokens > 0) return { tokensPerSecond: 0, speedEstimated: true, tokensEstimated: true };
  return { tokensPerSecond: 0, speedEstimated: true, tokensEstimated: false };
}

/** True when a backend label names an accelerator rather than plain CPU. Pure. */
export function isAcceleratedBackend(backend?: string): boolean {
  if (!backend) return false;
  const text = backend.trim().toLowerCase();
  if (!text || text === 'cpu' || text === 'llama' || text === 'unknown' || text.startsWith('cpu ') || text.startsWith('cpu(')) return false;
  return text !== 'litert cpu';
}

/** Memory estimate for a text model from its file size and the backend overhead multiplier. Pure. */
export function estimateRamGB(model: Pick<CompareModel, 'fileSizeBytes'>, backend?: string): number {
  const bytes = Number(model.fileSizeBytes);
  if (!Number.isFinite(bytes) || bytes <= 0) return 0;
  const overhead = textOverheadMultiplier(isAcceleratedBackend(backend) ? 'gpu' : 'cpu');
  return Math.round(((bytes * overhead) / BYTES_PER_GIB) * 100) / 100;
}

/** True when the model's file size is missing, so a memory estimate cannot be made honestly. */
export function sizeIsUnknown(model: Pick<CompareModel, 'fileSizeBytes'>): boolean {
  return !Number.isFinite(model.fileSizeBytes) || model.fileSizeBytes <= 0;
}

export function formatGb(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return 'unknown';
  return `${value.toFixed(value < 10 ? 2 : 1)} GB`;
}

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return 'not measured';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(ms < 10000 ? 2 : 1)} s`;
}

export function formatSpeed(tokensPerSecond: number, estimated: boolean): string {
  if (!Number.isFinite(tokensPerSecond) || tokensPerSecond <= 0) return 'not measured';
  return `${tokensPerSecond.toFixed(1)} tokens/s${estimated ? ' (estimate)' : ''}`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return 'size unknown';
  const gb = bytes / BYTES_PER_GIB;
  if (gb >= 1) return `${gb.toFixed(2)} GB`;
  return `${Math.max(1, Math.round(bytes / (1024 * 1024)))} MB`;
}

/** Short one-line summary of the speed for one model. Pure. */
export function summarizeSpeed(results: readonly FixtureResult[]): { average: number; estimated: boolean } {
  const speeds = results.filter((r) => !r.error && r.tokensPerSecond > 0);
  if (!speeds.length) return { average: 0, estimated: false };
  const average = speeds.reduce((sum, r) => sum + r.tokensPerSecond, 0) / speeds.length;
  return { average: Math.round(average * 10) / 10, estimated: speeds.some((r) => r.speedEstimated) };
}

/** Memory line for a model: measured when the runner reported a peak, otherwise the file-size estimate. Pure. */
export function describeMemory(summary: Pick<ModelCompareSummary, 'model' | 'memory' | 'ramEstimateGB' | 'ramMeasuredMB' | 'backend'>): string {
  const parts: string[] = [];
  if (Number.isFinite(summary.ramMeasuredMB) && Number(summary.ramMeasuredMB) > 0) {
    parts.push(`peak ${formatGb(Number(summary.ramMeasuredMB) / 1024)} measured by the engine`);
  }
  if (summary.ramEstimateGB > 0) {
    parts.push(`about ${formatGb(summary.ramEstimateGB)} estimated from the file size`);
  } else {
    parts.push('memory use unknown: the model file size is missing');
  }
  if (summary.memory) {
    parts.push(`device check needs ${formatGb(summary.memory.requiredMemoryGB)} with ${formatGb(summary.memory.availableMemoryGB)} usable`);
  }
  return parts.join('; ');
}

/** Backend label for a model summary: what the engine reported, or not reported. Pure. */
export function describeBackend(backend?: string): string {
  return backend && backend.trim() ? backend.trim() : 'not reported';
}

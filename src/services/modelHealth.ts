/**
 * Model health records for this device: typed failures from model loads, native inference errors and
 * recovered crashes. The records help explain what failed without ever deleting a chat, a model or a
 * setting, and without storing chat text, file paths or secrets. Stored with a plain AsyncStorage
 * helper keyed outside the zustand persisted-store scan (it is diagnostic data, never restored).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { redactForSharing } from '../utils/explainError';
import logger from '../utils/logger';

export const MODEL_HEALTH_KEY = 'atlas-model-health-v1';
const MAX_EVENTS = 200;

export type ModelHealthErrorCode =
  | 'native_crash' | 'out_of_memory' | 'timeout' | 'jni_error' | 'unsupported_format'
  | 'missing_tensor' | 'load_failed' | 'template_error' | 'context_overflow' | 'empty_output'
  | 'cancelled' | 'inference_failed';

export type ModelHealthStage = 'load' | 'output-check' | 'inference' | 'tool' | 'recovered-crash';

export interface ModelHealthDevice {
  model: string;
  os: string;
  ramMB?: number;
  thermalLevel?: number;
}

export interface ModelHealthEvent {
  at: number;
  model?: string;
  modelId?: string;
  family?: string;
  quant?: string;
  backend?: string;
  contextLength?: number;
  gpuLayers?: number;
  stage: ModelHealthStage;
  errorCode: ModelHealthErrorCode;
  /** Short, redacted: never chat text or credentials. */
  message: string;
  appBuild?: string;
  device?: ModelHealthDevice;
  exitReason?: string;
  promptChars?: number;
}

export interface ModelHealthInput {
  stage: ModelHealthStage;
  errorCode?: ModelHealthErrorCode;
  error?: unknown;
  message?: string;
  modelFile?: string;
  modelId?: string;
  backend?: string;
  contextLength?: number;
  gpuLayers?: number;
  exitReason?: string;
  promptChars?: number;
  memoryMB?: number;
  thermalLevel?: number;
}

/** Typed inference error so callers can tell a recorded native error from a plain failure. */
export class ModelInferenceError extends Error {
  readonly code: ModelHealthErrorCode;
  constructor(message: string, code: ModelHealthErrorCode) {
    super(message);
    this.name = 'ModelInferenceError';
    this.code = code;
  }
}

export const isModelInferenceError = (error: unknown): error is ModelInferenceError =>
  error instanceof ModelInferenceError;

const errorText = (error: unknown): string => {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  if (error == null) return '';
  try { return JSON.stringify(error); } catch { return String(error); }
};

/** Maps an error message to one typed code. Pure; never guesses an accelerator cause. */
export function classifyModelError(error: unknown): ModelHealthErrorCode {
  const text = errorText(error);
  if (/missing tensor|wrong size/i.test(text)) return 'missing_tensor';
  if (/unknown model architecture|unsupported model format|not a supported model|unsupported architecture/i.test(text)) return 'unsupported_format';
  if (/out of memory|\boom\b|failed to allocate|allocat|cannot allocate/i.test(text)) return 'out_of_memory';
  if (/jni|java\.lang|jsi bindings|native module.*rnllama/i.test(text)) return 'jni_error';
  if (/timed out|timeout/i.test(text)) return 'timeout';
  if (/ggml|sigabrt|sigsegv|native error|inference failed \(native|aborted/i.test(text)) return 'native_crash';
  if (/chat template|template|jinja/i.test(text)) return 'template_error';
  if (/context.*full|too long|maximum number of tokens|input token ids/i.test(text)) return 'context_overflow';
  if (/cancel|stopped|interrupted/i.test(text)) return 'cancelled';
  if (/failed to load|cannot load model/i.test(text)) return 'load_failed';
  return 'inference_failed';
}

/** File name only, plus family and quantization as descriptive metadata (never used for routing). Pure. */
export function modelMetaFromPath(path: string | undefined): { model?: string; family?: string; quant?: string } {
  const name = String(path ?? '').split(/[\\/]/).pop() ?? '';
  if (!name) return {};
  const base = name.replace(/\.(gguf|litertlm|bin|task)$/i, '');
  const quantMatch = base.match(/(IQ\d+_[A-Z]+|Q\d+_K_[SML]|Q\d+_K|Q\d+_\d+|BF16|FP16|F16|F32)/i);
  const family = /gemma[-_ ]?4/i.test(base) ? 'gemma-4'
    : /gemma/i.test(base) ? 'gemma'
      : /qwen/i.test(base) ? 'qwen'
        : /llama/i.test(base) ? 'llama'
          : /mistral|mixtral/i.test(base) ? 'mistral'
            : /deepseek/i.test(base) ? 'deepseek'
              : /phi[-_ ]?\d/i.test(base) ? 'phi' : undefined;
  return { model: name, ...(family ? { family } : {}), ...(quantMatch ? { quant: quantMatch[1].toUpperCase() } : {}) };
}

function deviceSnapshot(input: ModelHealthInput): { device?: ModelHealthDevice; appBuild?: string } {
  try {
    const info = require('react-native-device-info') as {
      getModel?: () => string; getSystemName?: () => string; getSystemVersion?: () => string;
      getVersion?: () => string; getBuildNumber?: () => string;
    };
    const model = String(info.getModel?.() ?? 'unknown');
    const os = `${info.getSystemName?.() ?? Platform.OS} ${info.getSystemVersion?.() ?? ''}`.trim();
    const version = info.getVersion?.() ?? '';
    const build = info.getBuildNumber?.() ?? '';
    const device: ModelHealthDevice = {
      model, os,
      ...(input.memoryMB !== undefined ? { ramMB: Math.round(input.memoryMB) } : {}),
      ...(input.thermalLevel !== undefined ? { thermalLevel: input.thermalLevel } : {}),
    };
    return { device, ...(version ? { appBuild: version + (build ? '+'.concat(String(build)) : '') } : {}) };
  } catch {
    return {};
  }
}

function buildEvent(input: ModelHealthInput): ModelHealthEvent {
  const rawMessage = input.message ?? errorText(input.error) ?? '';
  const message = redactForSharing(rawMessage, []).replace(/\s+/g, ' ').trim().slice(0, 240);
  const meta = modelMetaFromPath(input.modelFile);
  const { device, appBuild } = deviceSnapshot(input);
  return {
    at: Date.now(),
    ...(meta.model ? { model: meta.model } : {}),
    ...(input.modelId ? { modelId: input.modelId } : {}),
    ...(meta.family ? { family: meta.family } : {}),
    ...(meta.quant ? { quant: meta.quant } : {}),
    ...(input.backend ? { backend: input.backend } : {}),
    ...(input.contextLength ? { contextLength: input.contextLength } : {}),
    ...(input.gpuLayers !== undefined ? { gpuLayers: input.gpuLayers } : {}),
    stage: input.stage,
    errorCode: input.errorCode ?? classifyModelError(input.error ?? rawMessage),
    message: message || 'No error text was reported.',
    ...(appBuild ? { appBuild } : {}),
    ...(device ? { device } : {}),
    ...(input.exitReason ? { exitReason: redactForSharing(input.exitReason, []).slice(0, 160) } : {}),
    ...(input.promptChars !== undefined ? { promptChars: input.promptChars } : {}),
  };
}

let writeChain: Promise<void> = Promise.resolve();

async function readStored(): Promise<ModelHealthEvent[]> {
  try {
    const raw = await AsyncStorage.getItem(MODEL_HEALTH_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { events?: unknown };
    return Array.isArray(parsed.events) ? parsed.events as ModelHealthEvent[] : [];
  } catch { return []; }
}

/** Saves one health event. Never throws; a failed write only loses that diagnostic record. */
export async function recordModelHealth(input: ModelHealthInput): Promise<ModelHealthEvent> {
  const event = buildEvent(input);
  const task = writeChain.then(async () => {
    const events = await readStored();
    await AsyncStorage.setItem(MODEL_HEALTH_KEY, JSON.stringify({ events: [...events, event].slice(-MAX_EVENTS) }));
  });
  writeChain = task.catch(() => undefined);
  try { await task; } catch (error) { logger.warn('[MODEL-HEALTH] could not save the record:', error); }
  const modelNote = event.model ? ` model=${event.model}` : '';
  const backendNote = event.backend ? ` backend=${event.backend}` : '';
  logger.log(`[MODEL-HEALTH] ${event.errorCode} during ${event.stage}${modelNote}${backendNote}`);
  return event;
}

/** The saved health events, oldest first. */
export async function readModelHealth(): Promise<ModelHealthEvent[]> {
  await writeChain.catch(() => undefined);
  return readStored();
}

/** Plain diagnostic lines for the private diagnostics export. Pure. */
export function formatModelHealthLines(events: readonly ModelHealthEvent[]): string[] {
  if (!events.length) return ['Model health: no model errors recorded on this device yet.'];
  const lines = [`Model health (this device only): ${events.length} recorded issue${events.length === 1 ? '' : 's'}, newest last.`];
  for (const event of events.slice(-5)) {
    const model = event.model ? ` for ${event.model}` : '';
    const backend = event.backend ? ` on ${event.backend}` : '';
    const build = event.appBuild ? ` [${event.appBuild}]` : '';
    const system = event.exitReason ? ` (system: ${event.exitReason})` : '';
    lines.push(`  - ${event.errorCode} during ${event.stage}${model}${backend}${build}: ${event.message}${system}`);
  }
  return lines;
}

export async function describeModelHealth(): Promise<string[]> {
  return formatModelHealthLines(await readModelHealth());
}

/** Test helper: forget remembered health events. */
export async function resetModelHealthForTests(): Promise<void> {
  writeChain = Promise.resolve();
  try { await AsyncStorage.removeItem(MODEL_HEALTH_KEY); } catch { /* nothing to clear */ }
}

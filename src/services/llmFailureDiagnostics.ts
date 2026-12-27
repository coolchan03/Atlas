/**
 * Bounded diagnostics for failed local generation. A generation error gets the loaded model metadata
 * (file name, family, context, backend, optional parts) and the tail of the redacted llama.cpp native
 * log, with no prompt text, chat text or secrets. Only the newest few records are kept, and the
 * newest lines are included in "Copy diagnostics".
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { redactForSharing } from '../utils/explainError';
import logger from '../utils/logger';
import { modelMetaFromPath, classifyModelError, type ModelHealthErrorCode } from './modelHealth';
import { nativeLogLines, sanitizeNativeLogLine } from './llmNativeLog';

export const GENERATION_FAILURES_KEY = 'atlas-generation-failures-v1';
export const MAX_GENERATION_FAILURES = 5;
export const MAX_FAILURE_LOG_LINES = 24;
export const MAX_FAILURE_MESSAGE_CHARS = 240;

export type GenerationStage = 'generate' | 'tools' | 'max-tokens' | 'scene';

export interface GenerationFailureRecord {
  at: number;
  stage: GenerationStage;
  errorCode: ModelHealthErrorCode;
  message: string;
  promptChars?: number;
  tokensGenerated?: number;
  model?: string;
  family?: string;
  quant?: string;
  architecture?: string;
  backend?: string;
  contextLength?: number;
  trainedContext?: number;
  kvCacheType?: string;
  gpuLayers?: number;
  mtp?: boolean;
  vision?: boolean;
  thinkingSupported?: boolean;
  gemma4?: boolean;
  nativeLog: string[];
}

export interface GenerationFailureInput {
  stage: GenerationStage;
  error: unknown;
  promptChars?: number;
  tokensGenerated?: number;
  modelPath?: string | null;
  architecture?: string | null;
  backend?: string;
  contextLength?: number;
  trainedContext?: number | null;
  kvCacheType?: string | null;
  gpuLayers?: number;
  mtp?: boolean;
  vision?: boolean;
  thinkingSupported?: boolean;
  gemma4?: boolean;
  nativeLog?: string[];
}

const errorText = (error: unknown): string => {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  if (error == null) return '';
  try { return JSON.stringify(error); } catch { return String(error); }
};

/** Errors that are ordinary flow control and should not become failure receipts. */
export function shouldRecordGenerationFailure(error: unknown): boolean {
  const text = errorText(error);
  if (!text) return false;
  return !/no model loaded|generation already in progress|stopped|cancelled|canceled|interrupted|context is full/i.test(text);
}

function boundedLog(lines: string[] | undefined): string[] {
  const source = lines ?? nativeLogLines(MAX_FAILURE_LOG_LINES);
  const out: string[] = [];
  let total = 0;
  for (const raw of source.slice(-MAX_FAILURE_LOG_LINES)) {
    const line = sanitizeNativeLogLine(redactForSharing(raw, []), 300);
    if (!line) continue;
    if (total + line.length > 6000) break;
    out.push(line);
    total += line.length;
  }
  return out;
}

/** Pure record builder so tests can inspect exactly what is saved. */
export function buildGenerationFailureRecord(input: GenerationFailureInput, now = Date.now()): GenerationFailureRecord {
  const meta = modelMetaFromPath(input.modelPath ?? undefined);
  const message = redactForSharing(errorText(input.error), []).replace(/\s+/g, ' ').trim().slice(0, MAX_FAILURE_MESSAGE_CHARS);
  const architecture = input.architecture ? redactForSharing(input.architecture, []).slice(0, 80) : undefined;
  return {
    at: now,
    stage: input.stage,
    errorCode: classifyModelError(errorText(input.error)),
    message: message || 'No error text was reported.',
    ...(input.promptChars !== undefined ? { promptChars: input.promptChars } : {}),
    ...(input.tokensGenerated !== undefined ? { tokensGenerated: input.tokensGenerated } : {}),
    ...(meta.model ? { model: meta.model } : {}),
    ...(meta.family ? { family: meta.family } : {}),
    ...(meta.quant ? { quant: meta.quant } : {}),
    ...(architecture ? { architecture } : {}),
    ...(input.backend ? { backend: input.backend } : {}),
    ...(input.contextLength ? { contextLength: input.contextLength } : {}),
    ...(input.trainedContext ? { trainedContext: input.trainedContext } : {}),
    ...(input.kvCacheType ? { kvCacheType: input.kvCacheType } : {}),
    ...(input.gpuLayers !== undefined ? { gpuLayers: input.gpuLayers } : {}),
    ...(input.mtp !== undefined ? { mtp: input.mtp } : {}),
    ...(input.vision !== undefined ? { vision: input.vision } : {}),
    ...(input.thinkingSupported !== undefined ? { thinkingSupported: input.thinkingSupported } : {}),
    ...(input.gemma4 !== undefined ? { gemma4: input.gemma4 } : {}),
    nativeLog: boundedLog(input.nativeLog),
  };
}

let writeChain: Promise<void> = Promise.resolve();

async function readStored(): Promise<GenerationFailureRecord[]> {
  try {
    const raw = await AsyncStorage.getItem(GENERATION_FAILURES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { failures?: unknown };
    return Array.isArray(parsed.failures) ? parsed.failures as GenerationFailureRecord[] : [];
  } catch { return []; }
}

/** Save one bounded generation failure. Never throws. */
export async function recordGenerationFailure(input: GenerationFailureInput): Promise<GenerationFailureRecord> {
  const record = buildGenerationFailureRecord(input);
  const task = writeChain.then(async () => {
    const failures = await readStored();
    await AsyncStorage.setItem(GENERATION_FAILURES_KEY, JSON.stringify({
      failures: [...failures, record].slice(-MAX_GENERATION_FAILURES),
    }));
  });
  writeChain = task.catch(() => undefined);
  try { await task; } catch (error) { logger.warn('[LLM-FAIL] could not save the failure record:', error); }
  logger.log(`[LLM-FAIL] ${record.stage} ${record.errorCode}${record.model ? ` model=${record.model}` : ''}${record.backend ? ` backend=${record.backend}` : ''} logLines=${record.nativeLog.length}`);
  return record;
}

/** Saved records, oldest first. */
export async function readGenerationFailures(): Promise<GenerationFailureRecord[]> {
  await writeChain.catch(() => undefined);
  return readStored();
}

const joinParts = (...parts: Array<string | false | undefined>): string => parts.filter(Boolean).join('');

/** Plain diagnostic lines for the private diagnostics export. Pure. */
export function formatGenerationFailureLines(records: readonly GenerationFailureRecord[]): string[] {
  if (!records.length) return ['Generation failures: none recorded on this device yet.'];
  const kept = Math.min(records.length, MAX_GENERATION_FAILURES);
  const lines = [joinParts('Generation failures (newest ', String(kept), ' kept, no prompts or secrets):')];
  for (const record of records.slice(-MAX_GENERATION_FAILURES)) {
    const where = [record.model, record.family, record.quant].filter(Boolean).join(' ');
    const trained = record.trainedContext ? joinParts('/', String(record.trainedContext)) : '';
    const setup = [
      where,
      record.backend ? `backend ${record.backend}` : '',
      record.contextLength ? joinParts('ctx ', String(record.contextLength), trained) : '',
      record.gpuLayers !== undefined ? `gpu layers ${record.gpuLayers}` : '',
      record.architecture ? `arch ${record.architecture}` : '',
      record.kvCacheType ? `KV ${record.kvCacheType}` : '',
      record.mtp ? 'MTP on' : '',
      record.vision ? 'vision on' : '',
      record.thinkingSupported ? 'thinking on' : '',
      record.gemma4 ? 'Gemma 4' : '',
    ].filter(Boolean).join(', ');
    lines.push(joinParts(
      '  - ', new Date(record.at).toISOString(), ' ', record.stage, '/', record.errorCode,
      setup ? ` [${setup}]` : '', ': ', record.message,
    ));
    if (record.nativeLog.length) {
      lines.push(joinParts('    native log tail (', String(record.nativeLog.length), '):'));
      for (const line of record.nativeLog.slice(-8)) lines.push(joinParts('      ', line));
    }
  }
  return lines;
}

export async function describeGenerationFailures(): Promise<string[]> {
  return formatGenerationFailureLines(await readGenerationFailures());
}

/** Test helper: forget remembered generation failures. */
export async function resetGenerationFailuresForTests(): Promise<void> {
  writeChain = Promise.resolve();
  try { await AsyncStorage.removeItem(GENERATION_FAILURES_KEY); } catch { /* nothing to clear */ }
}

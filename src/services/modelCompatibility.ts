/**
 * Per-device model compatibility outcomes. Each entry says what happened with one model file on THIS
 * device and backend (loaded, replied, failed, crashed or produced no output), kept apart from any
 * universal recommendation: a result here says nothing about another phone. Stored with a plain
 * AsyncStorage helper and never restored from a backup.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import logger from '../utils/logger';

export const MODEL_COMPATIBILITY_KEY = 'atlas-model-compatibility-v1';
const MAX_OUTCOMES = 200;

export type CompatibilityResult = 'loaded' | 'reply-ok' | 'failed' | 'crashed' | 'no-output';

export interface CompatibilityOutcome {
  at: number;
  /** Device identity: platform, model and OS version (no personal data). */
  deviceKey: string;
  /** File name only. */
  model: string;
  modelId?: string;
  backend?: string;
  result: CompatibilityResult;
  reasonCode?: string;
  appBuild?: string;
}

export interface CompatibilityInput {
  modelFile?: string;
  modelId?: string;
  backend?: string;
  result: CompatibilityResult;
  reasonCode?: string;
}

let writeChain: Promise<void> = Promise.resolve();

export function deviceKeyFor(parts: { platform?: string; model?: string; osVersion?: string }): string {
  return [parts.platform ?? Platform.OS, parts.model || 'unknown', parts.osVersion || 'unknown'].join(':');
}

function currentDevice(): { deviceKey: string; appBuild?: string } {
  try {
    const info = require('react-native-device-info') as {
      getModel?: () => string; getSystemVersion?: () => string;
      getVersion?: () => string; getBuildNumber?: () => string;
    };
    const version = info.getVersion?.() ?? '';
    const build = info.getBuildNumber?.() ?? '';
    return {
      deviceKey: deviceKeyFor({ model: info.getModel?.(), osVersion: info.getSystemVersion?.() }),
      ...(version ? { appBuild: version + (build ? '+'.concat(String(build)) : '') } : {}),
    };
  } catch {
    return { deviceKey: deviceKeyFor({}) };
  }
}

const baseName = (path: string | undefined): string => String(path ?? '').split(/[\\/]/).pop() ?? '';

async function readStored(): Promise<CompatibilityOutcome[]> {
  try {
    const raw = await AsyncStorage.getItem(MODEL_COMPATIBILITY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { outcomes?: unknown };
    return Array.isArray(parsed.outcomes) ? parsed.outcomes as CompatibilityOutcome[] : [];
  } catch { return []; }
}

const outcomeKey = (o: Pick<CompatibilityOutcome, 'deviceKey' | 'model' | 'backend' | 'result'>): string =>
  `${o.deviceKey}|${o.model}|${o.backend ?? ''}|${o.result}`;

/** Records what happened for this model on this device. Repeats replace the earlier entry for the same result. Never throws. */
export async function recordCompatibilityOutcome(input: CompatibilityInput): Promise<CompatibilityOutcome | null> {
  const model = baseName(input.modelFile) || (input.modelId ? `id:${input.modelId}` : '');
  if (!model) return null;
  const { deviceKey, appBuild } = currentDevice();
  const outcome: CompatibilityOutcome = {
    at: Date.now(), deviceKey, model, result: input.result,
    ...(input.modelId ? { modelId: input.modelId } : {}),
    ...(input.backend ? { backend: input.backend } : {}),
    ...(input.reasonCode ? { reasonCode: input.reasonCode } : {}),
    ...(appBuild ? { appBuild } : {}),
  };
  const key = outcomeKey(outcome);
  const task = writeChain.then(async () => {
    const rest = (await readStored()).filter((item) => outcomeKey(item) !== key);
    await AsyncStorage.setItem(MODEL_COMPATIBILITY_KEY, JSON.stringify({ outcomes: [...rest, outcome].slice(-MAX_OUTCOMES) }));
  });
  writeChain = task.catch(() => undefined);
  try { await task; } catch (error) { logger.warn('[MODEL-COMPAT] could not save the outcome:', error); }
  return outcome;
}

export async function readCompatibilityOutcomes(): Promise<CompatibilityOutcome[]> {
  await writeChain.catch(() => undefined);
  return readStored();
}

/** Plain lines for diagnostics. Says clearly that this is measured on one device only. Pure. */
export function formatCompatibilityLines(outcomes: readonly CompatibilityOutcome[]): string[] {
  if (!outcomes.length) return ['Model compatibility on this device: no outcomes recorded yet.'];
  const lines = ['Model compatibility on this device only (not a universal recommendation):'];
  for (const o of outcomes.slice(-8)) {
    const when = new Date(o.at).toISOString().slice(0, 16).replace('T', ' ');
    const reason = o.reasonCode ? ` (${o.reasonCode})` : '';
    const backend = o.backend ? ` on ${o.backend}` : '';
    const build = o.appBuild ? `, build ${o.appBuild}` : '';
    lines.push(`  - ${o.model}${backend}: ${o.result}${reason} at ${when} UTC${build}`);
  }
  return lines;
}

export async function describeModelCompatibility(): Promise<string[]> {
  return formatCompatibilityLines(await readCompatibilityOutcomes());
}

/** Test helper: forget remembered outcomes. */
export async function resetModelCompatibilityForTests(): Promise<void> {
  writeChain = Promise.resolve();
  try { await AsyncStorage.removeItem(MODEL_COMPATIBILITY_KEY); } catch { /* nothing to clear */ }
}

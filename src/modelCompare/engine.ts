/**
 * Runs one manual comparison: checks memory fit, loads each model in turn, runs the same fixtures, measures
 * each answer, unloads, and returns a report. Models run one after another so two models never share the
 * device RAM, and the person's selected chat model is never changed (the runner keeps the selection).
 */
import { estimateRamGB, resolveSpeed, summarizeSpeed } from './metrics';
import { checkFixtureAnswer } from './scoring';
import { assessCompatibility, describeRunError, DEVICE_ONLY_NOTE } from './verdict';
import type {
  CheckVerdict, CompareDevice, CompareFixture, CompareModel, CompareRunner, ComparisonReport,
  FixtureResult, MemoryFit, ModelCompareSummary,
} from './types';

export interface CompareProgress {
  stage: 'checking' | 'loading' | 'running' | 'unloading' | 'done' | 'cancelled';
  modelIndex: 0 | 1;
  fixtureIndex?: number;
  fixtureId?: string;
}

export interface CompareOptions {
  models: [CompareModel, CompareModel];
  fixtures: CompareFixture[];
  runner: CompareRunner;
  isCancelled?: () => boolean;
  onProgress?: (progress: CompareProgress) => void;
  onPartial?: (models: [ModelCompareSummary | null, ModelCompareSummary | null]) => void;
  now?: () => number;
  makeId?: () => string;
  device?: CompareDevice;
}

interface OneModelArgs {
  model: CompareModel;
  fixtures: CompareFixture[];
  runner: CompareRunner;
  modelIndex: 0 | 1;
  isCancelled: () => boolean;
  onProgress?: (progress: CompareProgress) => void;
  now: () => number;
}

const ERROR_CHECK: CheckVerdict = { status: 'error', reason: 'No answer was checked because the run failed.' };
const STOPPED_CHECK: CheckVerdict = { status: 'error', reason: 'Stopped before the answer finished.' };

function emptySummary(model: CompareModel, memory: MemoryFit | null): ModelCompareSummary {
  return {
    model, memory, verdict: { level: 'unknown', label: 'Not checked yet', reasons: [] },
    results: [], totalWallMs: 0, passed: 0, failed: 0, manual: 0, errors: 0,
    averageTokensPerSecond: 0, speedEstimated: false, ramEstimateGB: estimateRamGB(model), cancelled: false,
  };
}

async function safeMemory(runner: CompareRunner, model: CompareModel): Promise<MemoryFit | null> {
  try { return await runner.checkMemory(model); } catch { return null; }
}

async function safeStop(runner: CompareRunner, model: CompareModel | null): Promise<void> {
  try { await runner.stop(model); } catch { /* stopping is best effort */ }
}

async function safeUnload(runner: CompareRunner): Promise<void> {
  try { await runner.unload(); } catch { /* freeing memory is best effort after a failed run */ }
}

function memoryBlocked(memory: MemoryFit | null): boolean {
  return !!memory && (!memory.canLoad || memory.severity === 'blocked' || memory.severity === 'critical');
}

function engineUnsupported(model: CompareModel): boolean {
  return !['llama', 'litert'].includes(String(model.engine || ''));
}

function resultFromOutcome(input: {
  fixture: CompareFixture; text: string; wallMs: number; outcome: Awaited<ReturnType<CompareRunner['generate']>>;
}): FixtureResult {
  const { fixture, text, wallMs, outcome } = input;
  const speed = resolveSpeed({
    text, wallMs, decodeMs: outcome.decodeMs, completionTokens: outcome.completionTokens,
    tokensPerSecond: outcome.tokensPerSecond, speedEstimated: outcome.speedEstimated,
  });
  const stopped = !!outcome.stopped;
  const check = stopped ? STOPPED_CHECK : checkFixtureAnswer(fixture, text);
  return {
    fixtureId: fixture.id, fixtureTitle: fixture.title, prompt: fixture.prompt, text,
    check, wallMs,
    tokensPerSecond: speed.tokensPerSecond, speedEstimated: speed.speedEstimated, tokensEstimated: speed.tokensEstimated,
    ...(outcome.promptTokens != null ? { promptTokens: outcome.promptTokens } : {}),
    ...(outcome.completionTokens != null ? { completionTokens: outcome.completionTokens } : {}),
    ...(outcome.peakMemoryMB != null ? { peakMemoryMB: outcome.peakMemoryMB } : {}),
    ...(outcome.backend ? { backend: outcome.backend } : {}),
    ...(stopped ? { error: 'Stopped by the person.', errorCode: 'cancelled', stopped: true } : {}),
  };
}

interface RunState {
  results: FixtureResult[];
  backend?: string;
  cancelled: boolean;
}

async function runFixtures(args: OneModelArgs, state: RunState): Promise<void> {
  const { model, fixtures, runner, modelIndex, isCancelled, onProgress, now } = args;
  for (let i = 0; i < fixtures.length; i += 1) {
    if (isCancelled()) { state.cancelled = true; await safeStop(runner, model); return; }
    const fixture = fixtures[i];
    onProgress?.({ stage: 'running', modelIndex, fixtureIndex: i, fixtureId: fixture.id });
    const started = now();
    try {
      const outcome = await runner.generate(model, fixture);
      const text = String(outcome.text ?? '');
      const wallMs = Number.isFinite(outcome.wallMs) ? Number(outcome.wallMs) : Math.max(0, now() - started);
      if (outcome.backend) state.backend = outcome.backend;
      state.results.push(resultFromOutcome({ fixture, text, wallMs, outcome }));
      if (outcome.stopped || isCancelled()) {
        state.cancelled = true;
        if (!outcome.stopped) await safeStop(runner, model);
        return;
      }
    } catch (error) {
      const described = describeRunError(error);
      state.results.push({
        fixtureId: fixture.id, fixtureTitle: fixture.title, prompt: fixture.prompt, text: '',
        check: ERROR_CHECK, wallMs: Math.max(0, now() - started),
        tokensPerSecond: 0, speedEstimated: false, tokensEstimated: false,
        error: described.message, errorCode: described.code,
      });
      if (described.code === 'cancelled' || isCancelled()) { state.cancelled = true; return; }
    }
  }
}

function buildSummary(input: {
  model: CompareModel; memory: MemoryFit | null; loaded: boolean; loadMs?: number; backend?: string;
  loadError?: string; loadErrorCode?: string; state: RunState;
}): ModelCompareSummary {
  const { model, memory, loaded, loadMs, backend, loadError, loadErrorCode, state } = input;
  const results = state.results;
  const speed = summarizeSpeed(results);
  const measured = results.map((r) => Number(r.peakMemoryMB) || 0);
  const ramMeasuredMB = measured.some((v) => v > 0) ? Math.max(...measured) : undefined;
  const verdict = assessCompatibility({
    model, memory, loaded, ...(loadError ? { loadError } : {}), ...(loadErrorCode && !loadError ? { errorCode: loadErrorCode } : {}),
    results, cancelled: state.cancelled,
  });
  // A load failure has to be part of the verdict even though it has no fixture result.
  const finalVerdict = loadError && verdict.level !== 'incompatible'
    ? assessCompatibility({ model, memory, loaded: false, loadError, results, cancelled: false })
    : verdict;
  return {
    model, memory, verdict: finalVerdict,
    ...(loadMs != null ? { loadMs } : {}),
    ...(backend ? { backend } : {}),
    ...(loadError ? { error: loadError } : {}),
    ...(loadErrorCode ? { errorCode: loadErrorCode } : {}),
    results, totalWallMs: results.reduce((sum, r) => sum + r.wallMs, 0),
    passed: results.filter((r) => r.check.status === 'pass').length,
    failed: results.filter((r) => r.check.status === 'fail').length,
    manual: results.filter((r) => r.check.status === 'manual').length,
    errors: results.filter((r) => r.check.status === 'error').length,
    averageTokensPerSecond: speed.average, speedEstimated: speed.estimated,
    ramEstimateGB: estimateRamGB(model, backend), ...(ramMeasuredMB != null ? { ramMeasuredMB } : {}),
    cancelled: state.cancelled,
  };
}

async function runOneModel(args: OneModelArgs): Promise<ModelCompareSummary> {
  const { model, runner, modelIndex, onProgress, now } = args;
  const state: RunState = { results: [], cancelled: false };
  onProgress?.({ stage: 'checking', modelIndex });
  const memory = await safeMemory(runner, model);
  if (engineUnsupported(model)) {
    const error = `Engine "${model.engine || 'unknown'}" is not supported by this comparison.`;
    const verdict = assessCompatibility({ model, memory, loaded: false, results: [], cancelled: false });
    return { ...emptySummary(model, memory), verdict, error, errorCode: 'unsupported_engine' };
  }
  if (memoryBlocked(memory)) {
    const verdict = assessCompatibility({ model, memory, loaded: false, results: [], cancelled: false });
    return { ...emptySummary(model, memory), verdict, error: 'Not run: the model does not fit in memory on this device.', errorCode: 'memory_blocked' };
  }
  if (args.isCancelled()) {
    state.cancelled = true;
    return buildSummary({ model, memory, loaded: false, state });
  }
  onProgress?.({ stage: 'loading', modelIndex });
  const loadStart = now();
  let loaded = false;
  let loadMs: number | undefined;
  let backend: string | undefined;
  let loadError: string | undefined;
  let loadErrorCode: string | undefined;
  try {
    const outcome = await runner.load(model);
    loaded = true;
    loadMs = Number.isFinite(outcome.loadMs) ? Number(outcome.loadMs) : Math.max(0, now() - loadStart);
    backend = outcome.backend;
  } catch (error) {
    const described = describeRunError(error);
    loadError = described.message;
    loadErrorCode = described.code;
    if (described.code === 'cancelled' || args.isCancelled()) state.cancelled = true;
  }
  if (loaded && args.isCancelled()) {
    state.cancelled = true;
    onProgress?.({ stage: 'cancelled', modelIndex });
  } else if (loaded) {
    await runFixtures(args, state);
  }
  onProgress?.({ stage: 'unloading', modelIndex });
  await safeUnload(runner);
  return buildSummary({ model, memory, loaded, ...(loadMs != null ? { loadMs } : {}), ...(backend ? { backend } : {}), ...(loadError ? { loadError } : {}), ...(loadErrorCode ? { loadErrorCode } : {}), state });
}

async function readDevice(runner: CompareRunner): Promise<CompareDevice> {
  try {
    const info = await runner.deviceInfo?.();
    if (info) return info;
  } catch { /* device facts are optional */ }
  return { platform: 'unknown' };
}

function newReportId(now: () => number): string {
  return `compare-${now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Runs both models in order and returns the saved-shape report. Never throws for a model failure. */
export async function compareModels(options: CompareOptions): Promise<ComparisonReport> {
  const now = options.now ?? Date.now;
  const isCancelled = options.isCancelled ?? (() => false);
  const device = options.device ?? await readDevice(options.runner);
  const partials: [ModelCompareSummary | null, ModelCompareSummary | null] = [null, null];
  for (const index of [0, 1] as const) {
    const summary = await runOneModel({
      model: options.models[index], fixtures: options.fixtures, runner: options.runner,
      modelIndex: index, isCancelled, ...(options.onProgress ? { onProgress: options.onProgress } : {}), now,
    });
    partials[index] = summary;
    options.onPartial?.([partials[0], partials[1]]);
  }
  options.onProgress?.({ stage: 'done', modelIndex: 1 });
  const cancelled = partials.some((summary) => summary?.cancelled);
  return {
    id: options.makeId?.() ?? newReportId(now),
    createdAt: new Date(now()).toISOString(),
    device,
    fixtures: [...options.fixtures],
    models: partials as [ModelCompareSummary, ModelCompareSummary],
    cancelled,
    notes: [DEVICE_ONLY_NOTE],
  };
}

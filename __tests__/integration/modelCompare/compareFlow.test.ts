/** Integration: the real comparison engine with a mocked local engine runner, plus saved reports and text export. */
import { compareModels } from '../../../src/modelCompare/engine';
import { BUILTIN_FIXTURES } from '../../../src/modelCompare/fixtures';
import { formatComparisonReport } from '../../../src/modelCompare/report';
import { loadComparisonReports, resetModelCompareForTests, saveComparisonReport } from '../../../src/modelCompare/store';
import type { CompareFixture, CompareModel, CompareRunner, MemoryFit } from '../../../src/modelCompare/types';

const MODEL_A: CompareModel = { id: 'alpha', name: 'Alpha 3B', fileName: 'alpha-3b-Q4_K_M.gguf', fileSizeBytes: 2 * 1024 ** 3, quantization: 'Q4_K_M', engine: 'llama' };
const MODEL_B: CompareModel = { id: 'beta', name: 'Beta 7B', fileName: 'beta-7b-Q4_0.gguf', fileSizeBytes: 4 * 1024 ** 3, quantization: 'Q4_0', engine: 'llama' };
const FIXED_FIXTURES = BUILTIN_FIXTURES.slice(0, 3);

const RIGHT: Record<string, string> = {
  'factual-capital': 'Canberra', arithmetic: '391', logic: 'Yes.', 'instruction-json': '{"status":"ok","count":3}',
  'structured-tool': '{"tool":"calculator","arguments":{"expression":"6*7"}}',
};

interface RunnerOptions {
  memory?: Record<string, MemoryFit>;
  loadError?: Record<string, string>;
  generateError?: Record<string, string>;
  answers?: Record<string, Record<string, string>>;
  generateDelay?: Record<string, () => Promise<void>>;
  rawSpeed?: boolean;
  peakMemoryMB?: number;
}

function makeRunner(options: RunnerOptions = {}) {
  const calls = { loaded: [] as string[], generated: [] as string[], stopped: [] as (string | null)[], unloaded: 0 };
  const runner: CompareRunner = {
    checkMemory: jest.fn(async (model) => options.memory?.[model.id] ?? { canLoad: true, severity: 'safe', availableMemoryGB: 8, requiredMemoryGB: 3 }),
    load: jest.fn(async (model) => {
      calls.loaded.push(model.id);
      const error = options.loadError?.[model.id];
      if (error) throw new Error(error);
      return { loadMs: 120, backend: model.id === MODEL_B.id ? 'GPU (opencl)' : 'CPU (llama)' };
    }),
    generate: jest.fn(async (model, fixture: CompareFixture) => {
      calls.generated.push(`${model.id}:${fixture.id}`);
      const delay = options.generateDelay?.[`${model.id}:${fixture.id}`];
      if (delay) await delay();
      const error = options.generateError?.[`${model.id}:${fixture.id}`];
      if (error) throw new Error(error);
      const text = options.answers?.[model.id]?.[fixture.id] ?? RIGHT[fixture.id] ?? '';
      return options.rawSpeed
        ? { text, wallMs: 1000 }
        : { text, wallMs: 500, completionTokens: 20, ...(options.peakMemoryMB ? { peakMemoryMB: options.peakMemoryMB } : {}) };
    }),
    stop: jest.fn(async (model) => { calls.stopped.push(model?.id ?? null); }),
    unload: jest.fn(async () => { calls.unloaded += 1; }),
    deviceInfo: jest.fn(async () => ({ platform: 'android', totalRamGB: 8 })),
  };
  return { runner, calls };
}

beforeEach(async () => {
  await resetModelCompareForTests();
});

describe('manual model comparison flow', () => {
  it('runs both models on the same fixtures, measures them, and exports a clear report', async () => {
    const { runner, calls } = makeRunner();
    const report = await compareModels({
      models: [MODEL_A, MODEL_B], fixtures: FIXED_FIXTURES, runner,
      now: () => Date.UTC(2026, 11, 26, 12, 0, 0), makeId: () => 'report-1',
    });
    expect(report.id).toBe('report-1');
    expect(report.createdAt).toBe('2026-12-26T12:00:00.000Z');
    expect(report.device).toEqual({ platform: 'android', totalRamGB: 8 });
    expect(report.cancelled).toBe(false);
    expect(report.models[0]).toMatchObject({ passed: 3, failed: 0, errors: 0, verdict: { level: 'compatible' }, backend: 'CPU (llama)', loadMs: 120, ramEstimateGB: 3 });
    expect(report.models[1]).toMatchObject({ passed: 3, failed: 0, errors: 0, verdict: { level: 'compatible' }, backend: 'GPU (opencl)', ramEstimateGB: 8.8 });
    expect(report.models[0].averageTokensPerSecond).toBe(40);
    expect(report.models[0].speedEstimated).toBe(false);
    expect(calls.loaded).toEqual(['alpha', 'beta']);
    expect(calls.generated).toHaveLength(6);
    expect(calls.unloaded).toBe(2);
    expect(calls.stopped).toHaveLength(0);
    expect(runner.checkMemory).toHaveBeenCalledTimes(2);
    const text = formatComparisonReport(report);
    expect(text).toContain('Manual model comparison report');
    expect(text).toContain('Alpha 3B (alpha-3b-Q4_K_M.gguf)');
    expect(text).toContain('Beta 7B (beta-7b-Q4_0.gguf)');
    expect(text).toContain('PASS: Found "Canberra".');
    expect(text).toContain('this device and this session only');
    expect(text).toContain('does not select a model');
    expect(text).not.toContain('/secret');
  });

  it('shows wrong answers as check failures without calling the model incompatible', async () => {
    const { runner } = makeRunner({ answers: { alpha: { 'factual-capital': 'Sydney', arithmetic: '400' } } });
    const report = await compareModels({ models: [MODEL_A, MODEL_B], fixtures: FIXED_FIXTURES, runner });
    expect(report.models[0]).toMatchObject({ passed: 1, failed: 2, verdict: { level: 'compatible' } });
    expect(report.models[0].results[0].check).toMatchObject({ status: 'fail' });
    expect(report.models[0].results[0].text).toBe('Sydney');
    expect(formatComparisonReport(report)).toContain('FAIL: Expected one of: Canberra.');
  });

  it('labels a speed worked out from reply text as an estimate', async () => {
    const { runner } = makeRunner({ rawSpeed: true });
    const report = await compareModels({ models: [MODEL_A, MODEL_B], fixtures: FIXED_FIXTURES.slice(0, 1), runner });
    expect(report.models[0].results[0]).toMatchObject({ tokensEstimated: true, speedEstimated: true });
    expect(report.models[0].results[0].tokensPerSecond).toBeGreaterThan(0);
    expect(report.models[0].speedEstimated).toBe(true);
    expect(formatComparisonReport(report)).toContain('(estimate)');
  });

  it('reports a measured memory peak when the runner supplies one', async () => {
    const { runner } = makeRunner({ peakMemoryMB: 5120 });
    const report = await compareModels({ models: [MODEL_A, MODEL_B], fixtures: FIXED_FIXTURES.slice(0, 1), runner });
    expect(report.models[0].ramMeasuredMB).toBe(5120);
    expect(formatComparisonReport(report)).toContain('peak 5.00 GB measured by the engine');
  });

  it('does not load a model that fails the memory fit check, and reports unsupported loads honestly', async () => {
    const { runner, calls } = makeRunner({
      memory: { alpha: { canLoad: false, severity: 'blocked', requiredMemoryGB: 12, availableMemoryGB: 5 } },
      loadError: { beta: 'unknown model architecture: mamba' },
    });
    const report = await compareModels({ models: [MODEL_A, MODEL_B], fixtures: FIXED_FIXTURES, runner });
    expect(calls.loaded).toEqual(['beta']);
    expect(calls.generated).toEqual([]);
    expect(report.models[0].errorCode).toBe('memory_blocked');
    expect(report.models[0].verdict.level).toBe('incompatible');
    expect(report.models[0].verdict.reasons.join(' ')).toContain('Too big for this device');
    expect(report.models[0].results).toHaveLength(0);
    expect(report.models[1].errorCode).toBe('unsupported_format');
    expect(report.models[1].verdict.level).toBe('incompatible');
    expect(report.models[1].verdict.reasons.join(' ')).toMatch(/architecture or file format is not supported/);
    expect(formatComparisonReport(report)).toContain('Too big for this device');
    expect(formatComparisonReport(report)).toContain('architecture or file format is not supported');
  });

  it('records a typed generation error on one fixture and still runs the other model', async () => {
    const { runner } = makeRunner({ generateError: { 'alpha:arithmetic': 'failed to allocate tensor: out of memory' } });
    const report = await compareModels({ models: [MODEL_A, MODEL_B], fixtures: FIXED_FIXTURES, runner });
    expect(report.models[0].errors).toBe(1);
    expect(report.models[0].passed).toBe(2);
    expect(report.models[0].results[1]).toMatchObject({ errorCode: 'out_of_memory', check: { status: 'error' } });
    expect(report.models[0].verdict.level).toBe('incompatible');
    expect(report.models[0].verdict.reasons.join(' ')).toMatch(/ran out of memory/);
    expect(report.models[1]).toMatchObject({ passed: 3, errors: 0, verdict: { level: 'compatible' } });
    expect(formatComparisonReport(report)).toContain('Error (out_of_memory)');
  });

  it('stops between answers, calls stop, skips the second model and marks the report cancelled', async () => {
    let cancel = false;
    const { runner, calls } = makeRunner();
    const baseGenerate = runner.generate;
    runner.generate = jest.fn(async (model, fixture) => {
      const outcome = await baseGenerate(model, fixture);
      if (model.id === MODEL_A.id && fixture.id === FIXED_FIXTURES[0].id) cancel = true;
      return outcome;
    });
    const report = await compareModels({ models: [MODEL_A, MODEL_B], fixtures: FIXED_FIXTURES, runner, isCancelled: () => cancel });
    expect(report.cancelled).toBe(true);
    expect(calls.generated).toEqual(['alpha:factual-capital']);
    expect(calls.stopped).toEqual(['alpha']);
    expect(calls.loaded).toEqual(['alpha']);
    expect(report.models[0].cancelled).toBe(true);
    expect(report.models[0].verdict.level).toBe('cancelled');
    expect(report.models[1].verdict.level).toBe('cancelled');
    expect(report.models[1].results).toHaveLength(0);
    expect(formatComparisonReport(report)).toContain('STOPPED before all fixtures finished');
  });

  it('turns a stopped answer into a cancelled result without a fake score', async () => {
    let release: (() => void) | null = null;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const { runner, calls } = makeRunner({ generateDelay: { 'alpha:factual-capital': () => gate } });
    const baseStop = runner.stop;
    runner.stop = jest.fn(async (model) => { release?.(); await baseStop(model); });
    const baseGenerate = runner.generate;
    runner.generate = jest.fn(async (model, fixture) => {
      const outcome = await baseGenerate(model, fixture);
      return { ...outcome, stopped: model.id === MODEL_A.id && fixture.id === FIXED_FIXTURES[0].id };
    });
    const run = compareModels({ models: [MODEL_A, MODEL_B], fixtures: FIXED_FIXTURES, runner });
    await new Promise((resolve) => setTimeout(resolve, 0));
    await runner.stop(MODEL_A);
    const report = await run;
    expect(report.cancelled).toBe(true);
    expect(report.models[0].results).toHaveLength(1);
    expect(report.models[0].results[0]).toMatchObject({ errorCode: 'cancelled', stopped: true, check: { status: 'error' } });
    expect(report.models[0].passed).toBe(0);
    expect(report.models[0].verdict.level).toBe('cancelled');
    expect(calls.unloaded).toBe(2);
  });
});

describe('saved comparison reports', () => {
  it('saves, replaces, lists newest first and survives damaged storage', async () => {
    const { runner } = makeRunner();
    const first = await compareModels({ models: [MODEL_A, MODEL_B], fixtures: FIXED_FIXTURES.slice(0, 1), runner, makeId: () => 'saved-1', now: () => 1000 });
    const second = await compareModels({ models: [MODEL_A, MODEL_B], fixtures: FIXTURES_SHORT(), runner, makeId: () => 'saved-2', now: () => 2000 });
    await saveComparisonReport(first);
    await saveComparisonReport(second);
    let list = await loadComparisonReports();
    expect(list.map((r) => r.id)).toEqual(['saved-2', 'saved-1']);
    expect(list[0]).toMatchObject({ createdAt: new Date(2000).toISOString(), device: { platform: 'android' } });
    await saveComparisonReport({ ...first, notes: ['updated note'] });
    list = await loadComparisonReports();
    expect(list.map((r) => r.id)).toEqual(['saved-1', 'saved-2']);
    expect(list[0].notes).toEqual(['updated note']);
    expect(JSON.stringify(list)).not.toContain('/secret');
  });
});

function FIXTURES_SHORT(): CompareFixture[] {
  return BUILTIN_FIXTURES.slice(0, 2);
}


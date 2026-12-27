/** Unit checks for compatibility verdicts and memory descriptions: never compatible from a name alone. */
import { assessCompatibility, describeRunError, DEVICE_ONLY_NOTE } from '../../../src/modelCompare/verdict';
import { describeMemory } from '../../../src/modelCompare/metrics';
import type { CompareModel, FixtureResult, MemoryFit } from '../../../src/modelCompare/types';

const model = (overrides: Partial<CompareModel> = {}): CompareModel => ({
  id: 'm', name: 'Qwen3 4B', fileName: 'Qwen3-4B-Q4_K_M.gguf', fileSizeBytes: 2.5 * 1024 ** 3, quantization: 'Q4_K_M', engine: 'llama', ...overrides,
});

const memory = (overrides: Partial<MemoryFit> = {}): MemoryFit => ({ canLoad: true, severity: 'safe', availableMemoryGB: 6, requiredMemoryGB: 3, ...overrides });

const passed = (overrides: Partial<FixtureResult> = {}): FixtureResult => ({
  fixtureId: 'f', fixtureTitle: 'Fact', prompt: 'p', text: 'Canberra', check: { status: 'pass', reason: 'Found Canberra.' },
  wallMs: 500, tokensPerSecond: 12, speedEstimated: false, tokensEstimated: false, ...overrides,
});

const failed = (message: string, code?: string, fixtureId = 'f'): FixtureResult => ({
  fixtureId, fixtureTitle: 'Fact', prompt: 'p', text: '', check: { status: 'error', reason: 'No answer.' },
  wallMs: 10, tokensPerSecond: 0, speedEstimated: false, tokensEstimated: false, error: message, ...(code ? { errorCode: code } : {}),
});

describe('compatibility verdicts', () => {
  it('never claims compatibility from a model name or file name alone', () => {
    const verdict = assessCompatibility({ model: model(), memory: null, loaded: false, results: [], cancelled: false });
    expect(verdict.level).toBe('unknown');
    expect(verdict.label).toBe('Not checked yet');
  });

  it('calls a model compatible only when it loaded and every run finished without errors', () => {
    const verdict = assessCompatibility({ model: model(), memory: memory(), loaded: true, results: [passed(), passed({ fixtureId: 'g' })], cancelled: false });
    expect(verdict).toMatchObject({ level: 'compatible', label: 'Compatible on this device', reasons: [] });
    const manual = assessCompatibility({ model: model(), memory: memory(), loaded: true, results: [passed({ check: { status: 'manual', reason: 'Read it.' } })], cancelled: false });
    expect(manual.level).toBe('compatible');
  });

  it('flags a model that does not fit memory as incompatible, and a tight fit as tight', () => {
    const blocked = assessCompatibility({ model: model(), memory: memory({ canLoad: false, severity: 'blocked', requiredMemoryGB: 9, availableMemoryGB: 4 }), loaded: false, results: [], cancelled: false });
    expect(blocked.level).toBe('incompatible');
    expect(blocked.reasons.join(' ')).toContain('needs about 9.0 GB');
    expect(blocked.reasons.join(' ')).toContain('4.0 GB usable');
    const tight = assessCompatibility({ model: model(), memory: memory({ severity: 'warning', requiredMemoryGB: 5, availableMemoryGB: 6 }), loaded: true, results: [passed()], cancelled: false });
    expect(tight.level).toBe('tight');
    expect(tight.reasons.join(' ')).toContain('Other apps may close');
  });

  it('maps unsupported architecture, missing backend, out-of-memory and load errors to clear reasons', () => {
    const arch = assessCompatibility({ model: model(), memory: null, loaded: false, loadError: 'unknown model architecture: mamba', results: [], cancelled: false });
    expect(arch.level).toBe('incompatible');
    expect(arch.reasons.join(' ')).toMatch(/architecture or file format is not supported/);
    const backend = assessCompatibility({ model: model(), memory: null, loaded: true, results: [failed('NPU backend is not available on this device')], cancelled: false });
    expect(backend.level).toBe('incompatible');
    expect(backend.reasons.join(' ')).toMatch(/required backend/);
    const oom = assessCompatibility({ model: model(), memory: null, loaded: true, results: [passed(), failed('failed to allocate tensor: out of memory')], cancelled: false });
    expect(oom.level).toBe('incompatible');
    expect(oom.reasons.join(' ')).toMatch(/ran out of memory/);
    const timeout = assessCompatibility({ model: model(), memory: null, loaded: false, loadError: 'load timed out after 120 s', results: [], cancelled: false });
    expect(timeout.level).toBe('incompatible');
    expect(timeout.reasons.join(' ')).toMatch(/timed out/);
  });

  it('refuses engine types this comparison does not support', () => {
    const verdict = assessCompatibility({ model: model({ engine: 'onnx' }), memory: null, loaded: false, results: [], cancelled: false });
    expect(verdict.level).toBe('incompatible');
    expect(verdict.reasons.join(' ')).toContain('onnx');
  });

  it('reports a stopped check as cancelled, unless a real failure already made it incompatible', () => {
    const cancelled = assessCompatibility({ model: model(), memory: memory(), loaded: true, results: [passed()], cancelled: true });
    expect(cancelled.level).toBe('cancelled');
    expect(cancelled.label).toBe('Stopped before finishing');
    const failedThenStop = assessCompatibility({ model: model(), memory: null, loaded: true, results: [failed('inference failed (native): sigsegv')], cancelled: true });
    expect(failedThenStop.level).toBe('incompatible');
  });

  it('redacts an error message and classifies it', () => {
    const described = describeRunError(new Error('failed to load model file /secret/key and 1234567890123'));
    expect(described.code).toBe('load_failed');
    expect(described.message).not.toContain('1234567890123');
    expect(described.message.length).toBeLessThanOrEqual(300);
    expect(DEVICE_ONLY_NOTE).toMatch(/this device and this session only/);
  });
});

describe('memory description', () => {
  it('labels a reported peak as measured and a file-size figure as an estimate', () => {
    const base = { model: model(), memory: memory(), ramEstimateGB: 3.75, backend: 'GPU (opencl)' };
    const estimate = describeMemory(base);
    expect(estimate).toContain('about 3.75 GB estimated from the file size');
    expect(estimate).toContain('needs 3.00 GB with 6.00 GB usable');
    const measured = describeMemory({ ...base, ramMeasuredMB: 4096 });
    expect(measured).toContain('peak 4.00 GB measured by the engine');
    expect(describeMemory({ ...base, ramEstimateGB: 0 })).toContain('memory use unknown');
  });
});

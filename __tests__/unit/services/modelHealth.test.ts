/** Model health and per-device compatibility records: typed codes, redaction, persistence and formatting. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  MODEL_HEALTH_KEY, classifyModelError, describeModelHealth, formatModelHealthLines, modelMetaFromPath,
  readModelHealth, recordModelHealth, resetModelHealthForTests,
} from '../../../src/services/modelHealth';
import {
  MODEL_COMPATIBILITY_KEY, describeModelCompatibility, deviceKeyFor, formatCompatibilityLines,
  readCompatibilityOutcomes, recordCompatibilityOutcome, resetModelCompatibilityForTests,
} from '../../../src/services/modelCompatibility';
import { formatDiagnostics, type DiagnosticsInput } from '../../../src/atlasTools/diagnostics';

beforeEach(async () => {
  await AsyncStorage.clear();
  await resetModelHealthForTests();
  await resetModelCompatibilityForTests();
});

describe('model health classification and records', () => {
  it('maps error text to a typed code without guessing an accelerator', () => {
    expect(classifyModelError(new Error('ggml_abort: SIGABRT in graph compute'))).toBe('native_crash');
    expect(classifyModelError('OOM: out of memory')).toBe('out_of_memory');
    expect(classifyModelError('error loading model: missing tensor blk.0.altup_proj')).toBe('missing_tensor');
    expect(classifyModelError('unknown model architecture: qwen4e3b')).toBe('unsupported_format');
    expect(classifyModelError('GPU context init timed out after 45000ms')).toBe('timeout');
    expect(classifyModelError('jinja chat template error')).toBe('template_error');
    expect(classifyModelError('Java.lang.UnsatisfiedLinkError: libllama')).toBe('jni_error');
    expect(classifyModelError('Context is full')).toBe('context_overflow');
    expect(classifyModelError('The person stopped the reply')).toBe('cancelled');
    expect(classifyModelError('something odd happened')).toBe('inference_failed');
    expect(classifyModelError('Failed to load model')).toBe('load_failed');
  });

  it('reads family and quantization metadata from a file name only', () => {
    expect(modelMetaFromPath('/models/Qwen4-E3B-Q4_K_M.gguf')).toMatchObject({ model: 'Qwen4-E3B-Q4_K_M.gguf', family: 'qwen', quant: 'Q4_K_M' });
    expect(modelMetaFromPath('/models/gemma-4-E4B-it-Q8_0.gguf')).toMatchObject({ family: 'gemma-4', quant: 'Q8_0' });
    expect(modelMetaFromPath('')).toEqual({});
  });

  it('stores typed events with redacted messages and metadata, never chat text or credentials', async () => {
    const event = await recordModelHealth({
      stage: 'inference', errorCode: 'native_crash',
      error: new Error('api_key: sk-abcdefghijklmnop crashed at /data/user/0/ai.offgridmobile/files/chat.txt'),
      modelFile: '/models/Qwen4-E3B-Q4_K_M.gguf', modelId: 'm-qwen', backend: 'opencl',
      contextLength: 4096, gpuLayers: 20, promptChars: 512, memoryMB: 3200, thermalLevel: 2,
    });
    expect(event).toMatchObject({
      stage: 'inference', errorCode: 'native_crash', model: 'Qwen4-E3B-Q4_K_M.gguf', modelId: 'm-qwen',
      family: 'qwen', quant: 'Q4_K_M', backend: 'opencl', contextLength: 4096, gpuLayers: 20, promptChars: 512,
    });
    expect(event.message).not.toContain('sk-abcdefghijklmnop');
    expect(event.message).not.toContain('/data/user');
    expect(event.device?.thermalLevel).toBe(2);
    expect(event.device?.ramMB).toBe(3200);
    const saved = await readModelHealth();
    expect(saved).toHaveLength(1);
    expect(saved[0].errorCode).toBe('native_crash');
    expect(await describeModelHealth()).toEqual(formatModelHealthLines(saved));
    expect(JSON.parse((await AsyncStorage.getItem(MODEL_HEALTH_KEY)) as string).events).toHaveLength(1);
  });

  it('formats plain diagnostic lines and caps the list to the newest five', () => {
    const events = Array.from({ length: 7 }, (_, i) => ({
      at: 1000 + i, stage: 'inference' as const, errorCode: 'inference_failed' as const,
      message: `failure ${i}`, model: 'm.gguf', backend: 'cpu', appBuild: '0.0.606+1',
    }));
    const lines = formatModelHealthLines(events);
    expect(lines[0]).toContain('7 recorded issues');
    expect(lines).toHaveLength(6);
    expect(lines[1]).toContain('failure 2');
    expect(lines[5]).toContain('failure 6');
    expect(lines.join('\n')).not.toContain('/models/');
    expect(formatModelHealthLines([])).toEqual(['Model health: no model errors recorded on this device yet.']);
  });
});

describe('per-device model compatibility outcomes', () => {
  it('records outcomes per device and replaces repeats instead of growing without bound', async () => {
    const first = await recordCompatibilityOutcome({ modelFile: '/models/Qwen4-E3B-Q4_K_M.gguf', modelId: 'm1', backend: 'opencl', result: 'failed', reasonCode: 'native_crash' });
    expect(first).toMatchObject({ model: 'Qwen4-E3B-Q4_K_M.gguf', backend: 'opencl', result: 'failed', reasonCode: 'native_crash' });
    await recordCompatibilityOutcome({ modelFile: '/models/Qwen4-E3B-Q4_K_M.gguf', modelId: 'm1', backend: 'cpu', result: 'reply-ok' });
    await recordCompatibilityOutcome({ modelFile: '/models/Qwen4-E3B-Q4_K_M.gguf', modelId: 'm1', backend: 'opencl', result: 'failed', reasonCode: 'timeout' });
    const outcomes = await readCompatibilityOutcomes();
    expect(outcomes).toHaveLength(2);
    expect(outcomes.find((o) => o.result === 'failed')?.reasonCode).toBe('timeout');
    expect(JSON.parse((await AsyncStorage.getItem(MODEL_COMPATIBILITY_KEY)) as string).outcomes).toHaveLength(2);
  });

  it('says clearly that outcomes are for this device only and lists them plainly', async () => {
    const lines = formatCompatibilityLines([{
      at: Date.UTC(2026, 11, 26, 10, 30), deviceKey: deviceKeyFor({ platform: 'android', model: 'Test Device', osVersion: '15' }),
      model: 'Qwen4-E3B-Q4_K_M.gguf', backend: 'cpu', result: 'reply-ok', appBuild: '0.0.606+1',
    }]);
    expect(lines[0]).toContain('this device only');
    expect(lines[0]).toContain('not a universal recommendation');
    expect(lines[1]).toContain('Qwen4-E3B-Q4_K_M.gguf on cpu: reply-ok');
    expect(lines[1]).toContain('0.0.606+1');
    expect(await describeModelCompatibility()).toEqual(['Model compatibility on this device: no outcomes recorded yet.']);
  });
});

describe('diagnostics export includes health and compatibility without secrets', () => {
  it('adds the model health and compatibility sections to the copied diagnostics', () => {
    const base: DiagnosticsInput = {
      app: '0.0.606', device: { model: 'Test Device', os: 'Android 15', ramGB: 8, freeGB: 4, soc: 'test', cores: 8, fastThreads: 4 },
      gpus: [], settings: { backend: 'cpu', threads: 4, context: 4096, gpuLayers: 0, flashAttn: false, cache: 'q4_0', warmUp: false },
      model: null, running: null, speed: null, tuned: false, lastCall: null,
      modelHealth: ['Model health (this device only): 1 recorded issue, newest last.', '  - native_crash during inference for Qwen4-E3B.gguf on opencl [0.0.606+1]: ggml_abort'],
      modelCompatibility: ['Model compatibility on this device only (not a universal recommendation):', '  - Qwen4-E3B.gguf on opencl: crashed (crash:reply) at 2026-12-26 10:30 UTC, build 0.0.606+1'],
    };
    const text = formatDiagnostics(base);
    expect(text).toContain('Model health (this device only): 1 recorded issue');
    expect(text).toContain('Model compatibility on this device only (not a universal recommendation)');
    expect(text).toContain('native_crash during inference');
  });
});

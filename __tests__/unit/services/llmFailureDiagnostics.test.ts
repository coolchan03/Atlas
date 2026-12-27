/** Bounded generation failure records: model metadata, redacted native-log tail and diagnostics text. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  GENERATION_FAILURES_KEY, MAX_GENERATION_FAILURES, buildGenerationFailureRecord, describeGenerationFailures,
  formatGenerationFailureLines, readGenerationFailures, recordGenerationFailure, resetGenerationFailuresForTests,
  shouldRecordGenerationFailure,
} from '../../../src/services/llmFailureDiagnostics';

beforeEach(async () => {
  await AsyncStorage.clear();
  await resetGenerationFailuresForTests();
});

afterEach(async () => {
  await resetGenerationFailuresForTests();
});

describe('buildGenerationFailureRecord', () => {
  it('captures model metadata and a bounded, redacted native-log tail without prompt text', () => {
    const record = buildGenerationFailureRecord({
      stage: 'generate',
      error: new Error('inference failed (native ggml_abort) key hf_AbCdEf123456789'),
      promptChars: 1234,
      tokensGenerated: 17,
      modelPath: '/models/gemma-4-E2B-Q4_K_M.gguf',
      architecture: 'gemma4',
      backend: 'opencl',
      contextLength: 4096,
      trainedContext: 8192,
      kvCacheType: 'f16',
      gpuLayers: 24,
      mtp: false,
      vision: false,
      thinkingSupported: true,
      gemma4: true,
      nativeLog: [
        'info: load_tensors: done',
        `error: Bearer abcdefgh12345 ${'long '.repeat(100)}`,
        'error: ggml_abort at decode step 14',
      ],
    }, 1_700_000_000_000);
    expect(record).toMatchObject({
      at: 1_700_000_000_000, stage: 'generate', errorCode: 'native_crash', promptChars: 1234,
      tokensGenerated: 17, model: 'gemma-4-E2B-Q4_K_M.gguf', family: 'gemma-4', quant: 'Q4_K_M',
      architecture: 'gemma4', backend: 'opencl', contextLength: 4096, trainedContext: 8192,
      kvCacheType: 'f16', gpuLayers: 24, mtp: false, vision: false, thinkingSupported: true, gemma4: true,
    });
    expect(record.message).not.toContain('hf_AbCdEf123456789');
    expect(record.message).not.toContain('chat prompt');
    expect(record.nativeLog.length).toBe(3);
    expect(record.nativeLog.join('\n')).not.toContain('abcdefgh12345');
    expect(record.nativeLog.every((line) => line.length <= 300)).toBe(true);
  });

  it('does not treat busy, cancel or context-full as failure receipts', () => {
    expect(shouldRecordGenerationFailure(new Error('Generation already in progress'))).toBe(false);
    expect(shouldRecordGenerationFailure(new Error('Generation interrupted.'))).toBe(false);
    expect(shouldRecordGenerationFailure(new Error('Context is full'))).toBe(false);
    expect(shouldRecordGenerationFailure(new Error('ggml_abort during decode'))).toBe(true);
  });
});

describe('saved generation failures and diagnostics text', () => {
  it('keeps only the newest records and includes metadata plus a native tail in copied diagnostics', async () => {
    for (let i = 0; i < MAX_GENERATION_FAILURES + 3; i += 1) {
      await recordGenerationFailure({
        stage: i === 0 ? 'tools' : 'generate',
        error: new Error(`native inference failed #${i}`),
        modelPath: '/models/Qwen3-1.7B-Q4_K_M.gguf',
        backend: 'cpu', contextLength: 2048, gpuLayers: 0,
        nativeLog: [`error: step ${i}`, `error: tail marker ${i}`],
      });
    }
    const saved = await readGenerationFailures();
    expect(saved).toHaveLength(MAX_GENERATION_FAILURES);
    expect(saved[saved.length - 1].message).toContain(`#${MAX_GENERATION_FAILURES + 2}`);
    expect(saved[0].message).toContain('#3');

    const lines = await describeGenerationFailures();
    const text = lines.join('\n');
    expect(text).toContain('Generation failures');
    expect(text).toContain('Qwen3-1.7B-Q4_K_M.gguf');
    expect(text).toContain('qwen Q4_K_M');
    expect(text).toContain('backend cpu');
    expect(text).toContain('native log tail');
    expect(text).toContain('tail marker');

    const stored = JSON.parse((await AsyncStorage.getItem(GENERATION_FAILURES_KEY)) ?? '{}');
    expect(stored.failures).toHaveLength(MAX_GENERATION_FAILURES);
    expect(formatGenerationFailureLines([])).toEqual(['Generation failures: none recorded on this device yet.']);
  });
});

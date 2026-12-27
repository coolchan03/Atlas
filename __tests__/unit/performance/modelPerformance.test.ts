import {
  TASK_SUCCESS_WINDOW, formatModelPerformanceLines, getModelReplyMeasurements, getModelTaskOutcomes, normalizeReportedBackend,
  recordModelReply, recordModelTaskOutcome, resetModelPerformance, summarizeModelPerformance,
} from '../../../src/services/modelPerformance';

beforeEach(() => { resetModelPerformance(); });

describe('measured model performance (AG-023)', () => {
  it('records only values the runtime reported and keeps missing fields unknown', () => {
    recordModelReply({ modelId: 'm1', modelName: 'Small local', backend: 'opencl', ttftMs: 1200, tokensPerSecond: 18.5, ramMB: 2048, outputTokens: 90 });
    recordModelReply({ modelId: 'm1', backend: 'CPU', ttftMs: 3000, decodeMs: 4000, outputTokens: 40, thermalLevel: 3 });
    recordModelReply({ modelId: 'm1', tokensPerSecond: 10, thermalLevel: 0, throttled: false });
    const [first, second, third] = getModelReplyMeasurements();
    expect(first).toMatchObject({ backend: 'gpu', ttftMs: 1200, tokensPerSecond: 18.5, ramMB: 2048, outputTokens: 90 });
    expect(first).not.toHaveProperty('vramMB');
    expect(second).toMatchObject({ backend: 'cpu', ttftMs: 3000, tokensPerSecond: 10, outputTokens: 40, thermalLevel: 3 });
    expect(second).not.toHaveProperty('throttled');
    expect(third).toMatchObject({ backend: 'unknown', tokensPerSecond: 10, throttled: false });
    expect(third).not.toHaveProperty('ttftMs');
    expect(third).not.toHaveProperty('ramMB');

    const summary = summarizeModelPerformance();
    expect(summary.replies).toBe(3);
    expect(summary.ttftMs).toEqual({ count: 2, median: 2100, latest: 3000 });
    expect(summary.tokensPerSecond).toEqual({ count: 3, median: 10, latest: 10 });
    expect(summary.peakRamMB).toBe(2048);
    expect(summary.peakVramMB).toBeNull();
    expect(summary.thermal).toEqual({ readings: 2, throttledCount: 1, latestLevel: 0, latestThrottled: false });
    expect(summary.backends).toEqual(['cpu', 'gpu', 'unknown']);
    expect(summary.backendCounts).toEqual({ cpu: 1, gpu: 1, npu: 0, unknown: 1 });
    expect(summary.unknownBackendReplies).toBe(1);
  });

  it('never infers an NPU or GPU backend from a model file name', () => {
    expect(normalizeReportedBackend('GPU')).toBe('gpu');
    expect(normalizeReportedBackend('opencl')).toBe('gpu');
    expect(normalizeReportedBackend('htp')).toBe('npu');
    expect(normalizeReportedBackend('qnn')).toBe('npu');
    expect(normalizeReportedBackend('cpu')).toBe('cpu');
    expect(normalizeReportedBackend('something-else')).toBe('unknown');
    expect(normalizeReportedBackend(null)).toBe('unknown');
    expect(normalizeReportedBackend(undefined)).toBe('unknown');

    recordModelReply({ modelName: 'Llama-3.2-3B-Instruct-Q4_K_M-NPU-HTP.gguf', ttftMs: 900, tokensPerSecond: 14 });
    const summary = summarizeModelPerformance();
    expect(summary.backends).toEqual(['unknown']);
    expect(summary.unknownBackendReplies).toBe(1);
    const text = formatModelPerformanceLines(summary).join('\n');
    expect(text).toContain('Backend actually reported by the runtime: Unknown (1).');
    expect(text).toContain('No backend is inferred from a model file name.');
  });

  it('computes tokens per second only from real token and duration measurements, not from prompt timing', () => {
    const derived = recordModelReply({ backend: 'cpu', outputTokens: 60, decodeMs: 3000, promptTokens: 1200 });
    expect(derived.tokensPerSecond).toBe(20);
    const explicit = recordModelReply({ backend: 'cpu', tokensPerSecond: 22.345, outputTokens: 60, decodeMs: 3000 });
    expect(explicit.tokensPerSecond).toBe(22.35);
    const incomplete = recordModelReply({ backend: 'cpu', outputTokens: 60 });
    expect(incomplete).not.toHaveProperty('tokensPerSecond');
    expect(incomplete.tokensPerSecond).toBeUndefined();
  });

  it('reports task success only for real outcomes, deduplicates task ids and needs a full 20-task window', () => {
    expect(summarizeModelPerformance().taskSuccess).toEqual({ windowSize: TASK_SUCCESS_WINDOW, recorded: 0, successes: 0, failures: 0, successRate: null, complete: false });
    for (let i = 0; i < 3; i += 1) expect(recordModelTaskOutcome({ taskId: `t${i}`, ok: i < 2 })).toBe(true);
    expect(recordModelTaskOutcome({ taskId: 't0', ok: true })).toBe(false);
    expect(recordModelTaskOutcome({ taskId: '', ok: true })).toBe(false);
    expect(getModelTaskOutcomes()).toHaveLength(3);
    const partial = summarizeModelPerformance().taskSuccess;
    expect(partial).toMatchObject({ recorded: 3, successes: 2, failures: 1, complete: false });
    expect(partial.successRate).toBeCloseTo(2 / 3);
    expect(formatModelPerformanceLines(summarizeModelPerformance()).join('\n')).toMatch(/2 of 3 succeeded \(67%\).*17 more real task outcomes needed/);

    resetModelPerformance();
    for (let i = 0; i < 20; i += 1) recordModelTaskOutcome({ taskId: `w${i}`, ok: i < 16, modelId: 'm1' });
    expect(summarizeModelPerformance().taskSuccess).toMatchObject({ recorded: 20, successes: 16, failures: 4, complete: true });
    expect(summarizeModelPerformance().taskSuccess.successRate).toBe(0.8);
    for (let i = 20; i < 25; i += 1) recordModelTaskOutcome({ taskId: `w${i}`, ok: true });
    const window = summarizeModelPerformance().taskSuccess;
    // The oldest five successes left the 20-task window; the latest 20 are 16 successes and 4 failures.
    expect(window).toMatchObject({ recorded: 20, successes: 16, failures: 4, complete: true });
    expect(formatModelPerformanceLines(summarizeModelPerformance()).join('\n')).toContain('Task success: 16 of 20 succeeded (80%) in the latest 20-task window.');
  });

  it('names every unknown value in plain lines instead of inventing one', () => {
    const empty = formatModelPerformanceLines(summarizeModelPerformance());
    expect(empty.join('\n')).toContain('Time to first token: not reported by the runtime.');
    expect(empty.join('\n')).toContain('Tokens per second: not reported by the runtime.');
    expect(empty.join('\n')).toContain('Memory reported by the runtime: not reported.');
    expect(empty.join('\n')).toContain('Thermal: throttling not reported by the runtime.');
    expect(empty.join('\n')).toContain('Backend actually reported by the runtime: unknown (no reply measured yet).');
    expect(empty.join('\n')).toContain('Task success: no measured task outcomes yet (a full window is 20 real tasks).');

    recordModelReply({ modelName: 'Small', backend: 'htp', ttftMs: 500, tokensPerSecond: 25, ramMB: 1500, vramMB: 512, thermalLevel: 4 });
    const lines = formatModelPerformanceLines(summarizeModelPerformance()).join('\n');
    expect(lines).toContain('Time to first token: median 0.50 s (1 measured; latest 0.50 s).');
    expect(lines).toContain('Tokens per second: median 25.0 (1 measured; latest 25.0).');
    expect(lines).toContain('Memory reported by the runtime: RAM peak 1500 MB, VRAM peak 512 MB.');
    expect(lines).toContain('Thermal: throttled during 1 of 1 replies with a thermal reading; latest level 4 (throttled).');
    expect(lines).toContain('Backend actually reported by the runtime: NPU.');
  });
});

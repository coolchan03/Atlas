import { recommendModel, useModelMeasurements, withMeasurements, type ModelCapabilityStats } from '../../../src/agents/modelRouting';

const model = (id: string, over: Partial<ModelCapabilityStats> = {}): ModelCapabilityStats => ({
  id, name: id, kind: 'local', available: true, ...over,
});

describe('capability-based model routing (A09)', () => {
  beforeEach(() => useModelMeasurements.getState().clear());

  it('chooses a model with measured results over an unmeasured model that is only available', () => {
    const measured = model('measured', { taskQuality: 0.9, toolAccuracy: 0.92, latencyMs: 4000, samples: 12 });
    const unknown = model('unknown', { latencyMs: 200 });
    const result = recommendModel([unknown, measured]);
    expect(result.chosen?.id).toBe('measured');
    expect(result.reasons.join(' ')).toContain('Measured over 12 runs');
    expect(result.limitations.join(' ')).toContain('Not measured yet: unknown');
    expect(result.limitations.join(' ')).toContain('estimates');
  });

  it('weighs tool accuracy, not only answer quality', () => {
    const reliable = model('tools', { taskQuality: 0.8, toolAccuracy: 0.97, latencyMs: 5000, samples: 8 });
    const fragile = model('fragile', { taskQuality: 0.88, toolAccuracy: 0.35, latencyMs: 5000, samples: 8 });
    expect(recommendModel([fragile, reliable]).chosen?.id).toBe('tools');
  });

  it('honours speed versus quality preference', () => {
    const fast = model('fast', { taskQuality: 0.65, toolAccuracy: 0.7, latencyMs: 500, samples: 10 });
    const strong = model('strong', { taskQuality: 0.95, toolAccuracy: 0.9, latencyMs: 12000, samples: 10 });
    expect(recommendModel([fast, strong], { speedVsQuality: 0 }).chosen?.id).toBe('fast');
    expect(recommendModel([fast, strong], { speedVsQuality: 1 }).chosen?.id).toBe('strong');
  });

  it('applies a local preference bonus only when asked, and can exclude remote models with a reason', () => {
    const local = model('local', { taskQuality: 0.8, toolAccuracy: 0.8, latencyMs: 4000, samples: 5 });
    const remote = model('remote', { kind: 'remote', taskQuality: 0.84, toolAccuracy: 0.8, latencyMs: 4000, samples: 5 });
    expect(recommendModel([remote, local]).chosen?.id).toBe('remote');
    expect(recommendModel([remote, local], { preferLocal: true }).chosen?.id).toBe('local');
    const noRemote = recommendModel([remote, local], { allowRemote: false });
    expect(noRemote.chosen?.id).toBe('local');
    expect(noRemote.fallbacks).toContainEqual({ id: 'remote', reason: 'remote models are turned off in your preferences' });
  });

  it('leaves out models over the memory limit or under the context requirement, with reasons', () => {
    const big = model('big', { memoryGb: 16, contextTokens: 32768, samples: 4, taskQuality: 0.95 });
    const small = model('small', { memoryGb: 4, contextTokens: 4096, samples: 4, taskQuality: 0.7 });
    const result = recommendModel([big, small], { maxMemoryGb: 8, minContextTokens: 8192 });
    expect(result.chosen).toBeNull();
    expect(result.fallbacks.map((f) => f.id)).toEqual(['big', 'small']);
    expect(result.fallbacks[0].reason).toContain('memory');
    expect(result.fallbacks[1].reason).toContain('context window');
    expect(result.reasons[0]).toContain('No model is available');
  });

  it('never chooses an unavailable model', () => {
    expect(recommendModel([model('off', { available: false, samples: 9, taskQuality: 1 })]).chosen).toBeNull();
  });

  it('stores measured runs and turns them into candidate stats with sample counts', () => {
    const store = useModelMeasurements.getState();
    store.record({ modelId: 'm1', kind: 'local', taskQuality: 0.6, toolAccuracy: 0.5, latencyMs: 4000, memoryGb: 4 });
    store.record({ modelId: 'm1', kind: 'local', taskQuality: 1, toolAccuracy: 0.9, latencyMs: 6000 });
    const saved = useModelMeasurements.getState().models.m1;
    expect(saved.runs).toBe(2);
    expect(saved.taskQuality).toBeCloseTo(0.8, 5);
    expect(saved.toolAccuracy).toBeCloseTo(0.7, 5);
    expect(saved.latencyMs).toBeCloseTo(5000, 5);
    expect(saved.memoryGb).toBe(4);
    const stats = withMeasurements([{ id: 'm1', name: 'Model One', kind: 'local', available: true }], useModelMeasurements.getState().models);
    expect(stats[0]).toMatchObject({ id: 'm1', samples: 2 });
    expect(stats[0].taskQuality).toBeCloseTo(0.8, 5);
    expect(stats[0].toolAccuracy).toBeCloseTo(0.7, 5);
    expect(withMeasurements([{ id: 'other', name: 'Other', kind: 'local', available: true }], useModelMeasurements.getState().models)[0].samples).toBeUndefined();
    useModelMeasurements.getState().clear('m1');
    expect(useModelMeasurements.getState().models).toEqual({});
  });
});

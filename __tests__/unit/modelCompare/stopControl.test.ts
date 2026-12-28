import { canStartBenchmark, stopComparison } from '../../../src/modelCompare/stopControl';

describe('model compare stopping', () => {
  it('reports a confirmed stop', async () => {
    const stop = jest.fn(async () => undefined);
    await expect(stopComparison({ stop }, null)).resolves.toEqual({ ok: true });
    expect(stop).toHaveBeenCalledWith(null);
  });

  it('returns the engine error when stopping fails', async () => {
    const stop = jest.fn(async () => { throw new Error('engine busy'); });
    await expect(stopComparison({ stop }, null)).resolves.toEqual({ ok: false, error: 'engine busy' });
    const blank = { stop: async () => { throw new Error(''); } };
    await expect(stopComparison(blank, null)).resolves.toEqual({ ok: false, error: 'The model did not confirm that it stopped.' });
  });

  it('allows a new benchmark only after the previous run stopped and its stop was confirmed', () => {
    expect(canStartBenchmark({ busy: false, stopPending: false, stopUnverified: false })).toBe(true);
    expect(canStartBenchmark({ busy: true, stopPending: false, stopUnverified: false })).toBe(false);
    expect(canStartBenchmark({ busy: false, stopPending: true, stopUnverified: false })).toBe(false);
    expect(canStartBenchmark({ busy: false, stopPending: false, stopUnverified: true })).toBe(false);
  });
});

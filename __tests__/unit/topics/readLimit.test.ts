/** How long a lesson waits for the model's first word: it grows with the prompt and is never short for a phone that has not been measured. */
const mockStats: { byModel: Record<string, { prefill?: number }> } = { byModel: {} };
jest.mock('../../../src/stores', () => ({ useAppStore: { getState: () => ({ activeModelId: 'm1' }) } }));
jest.mock('../../../src/atlasTools/speed', () => ({ ...jest.requireActual('../../../src/atlasTools/speed'), useSpeedStats: { getState: () => mockStats } }));

import { readLimitMs } from '../../../src/topics/service';

describe('lesson read limit', () => {
  it('gives an unmeasured phone model long enough to read a full prompt', () => {
    mockStats.byModel = {};
    expect(readLimitMs(3500)).toBeGreaterThan(10 * 60_000);
  });

  it('shortens for a fast reader and a small prompt, but never below three minutes', () => {
    mockStats.byModel = { m1: { prefill: 400 } };
    expect(readLimitMs(800)).toBe(3 * 60_000);
  });

  it('allows more time for a bigger prompt on the same model', () => {
    mockStats.byModel = { m1: { prefill: 15 } };
    expect(readLimitMs(7000)).toBeGreaterThan(readLimitMs(3500));
  });
});

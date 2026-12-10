import { useSourceDecay, SWEEP_EVERY_MS } from '../../../src/learning/sourceDecayStore';

const DAY = SWEEP_EVERY_MS;
const fetchOk = jest.fn(async () => ({ status: 200, finalUrl: null }));

beforeEach(() => {
  fetchOk.mockClear();
  useSourceDecay.setState({ optIn: true, urls: ['https://example.org/report'], results: {}, lastSweepAt: null });
});

describe('scheduled source link sweep', () => {
  it('does nothing while the link check is off', async () => {
    useSourceDecay.setState({ optIn: false });
    expect(await useSourceDecay.getState().sweepIfDue(1_000_000, fetchOk)).toBe(0);
    expect(fetchOk).not.toHaveBeenCalled();
  });

  it('checks the links on the first sweep, then waits a day before the next one', async () => {
    expect(await useSourceDecay.getState().sweepIfDue(1_000_000, fetchOk)).toBe(1);
    expect(await useSourceDecay.getState().sweepIfDue(1_000_000 + DAY - 1, fetchOk)).toBe(0);
    expect(fetchOk).toHaveBeenCalledTimes(1);
    expect(await useSourceDecay.getState().sweepIfDue(1_000_000 + DAY, fetchOk)).toBe(1);
    expect(fetchOk).toHaveBeenCalledTimes(2);
  });

  it('records a page that is gone, so the card can show it', async () => {
    const gone = jest.fn(async () => ({ status: 404, finalUrl: null }));
    await useSourceDecay.getState().sweepIfDue(5, gone);
    expect(useSourceDecay.getState().results['https://example.org/report'].verdict).toBe('gone');
  });
});

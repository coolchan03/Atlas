import {
  CodingStallError, createStallGuard, isRetryableModelError, withBoundedRetry, withStallTimeout,
} from '../../../src/coding/stallGuard';

describe('stall guard and bounded retry (E02)', () => {
  it('tracks the phase and describes how long there was no progress', () => {
    let now = 1000;
    const guard = createStallGuard({ now: () => now });
    guard.enter('model');
    now = 5000;
    expect(guard.describe()).toBe('Phase "model" has run 4s with no progress for 4s.');
    guard.beat();
    now = 6000;
    expect(guard.describe()).toContain('run 5s with no progress for 1s');
  });

  it('resolves when the work keeps beating, and fails with CodingStallError when it goes silent', async () => {
    await expect(withStallTimeout({
      label: 'model reply', timeoutMs: 30,
      work: async (beat) => { beat(); beat(); return 'done'; },
    })).resolves.toBe('done');

    const onStall = jest.fn();
    await expect(withStallTimeout({
      label: 'The model reply', timeoutMs: 15, onStall, work: () => new Promise<string>(() => undefined),
    })).rejects.toMatchObject({ name: 'CodingStallError', phase: 'The model reply' });
    expect(onStall).toHaveBeenCalledWith(expect.stringMatching(/The model reply stalled: no progress for/));
    await expect(withStallTimeout({ label: 'x', timeoutMs: 10, work: () => new Promise(() => undefined) })).rejects.toBeInstanceOf(CodingStallError);
  });

  it('keeps the idle timer alive while tokens keep arriving', async () => {
    const result = await withStallTimeout({
      label: 'stream', timeoutMs: 40,
      work: async (beat) => {
        await new Promise((resolve) => setTimeout(resolve, 25));
        beat();
        await new Promise((resolve) => setTimeout(resolve, 25));
        return 'streamed';
      },
    });
    expect(result).toBe('streamed');
  });

  it('retries only temporary errors, with backoff, and wraps the final temporary failure', async () => {
    const sleep = jest.fn(async () => undefined);
    const onRetry = jest.fn();
    let calls = 0;
    const value = await withBoundedRetry('model call', async () => {
      calls += 1;
      if (calls === 1) throw new Error('The server did not answer in time.');
      return 'ok';
    }, { attempts: 2, baseDelayMs: 5, sleep, onRetry });
    expect(value).toBe('ok');
    expect(sleep).toHaveBeenCalledWith(5);
    expect(onRetry).toHaveBeenCalledWith(expect.objectContaining({ attempt: 1, willRetry: true }));

    const refused = jest.fn(async () => { throw new Error('The person did not allow the write.'); });
    await expect(withBoundedRetry('model call', refused, { attempts: 3, sleep })).rejects.toThrow('did not allow');
    expect(refused).toHaveBeenCalledTimes(1);

    sleep.mockClear();
    const alwaysBusy = jest.fn(async () => { throw new Error('The model is busy.'); });
    await expect(withBoundedRetry('Ask the model', alwaysBusy, { attempts: 2, baseDelayMs: 1, sleep }))
      .rejects.toMatchObject({ name: 'CodingStallError', message: expect.stringMatching(/failed after 2 attempt\(s\): The model is busy\./) });
    expect(alwaysBusy).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledTimes(1);
    expect(isRetryableModelError(new Error('The reply stalled'))).toBe(true);
    expect(isRetryableModelError(new Error('invalid arguments'))).toBe(false);
  });
});

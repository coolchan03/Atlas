/** Single-flight guard for native tasks: typed busy/cancelled/timeout errors and safe lease release. */
import { NativeTaskError, nativeTasks } from '../../../src/services/nativeTaskGuard';

describe('NativeTaskGuard', () => {
  beforeEach(() => nativeTasks.reset());

  it('runs one task per resource and rejects a second concurrent caller with a typed busy error', async () => {
    let release!: () => void;
    const running = nativeTasks.run('model-inference', { owner: 'chat-1', task: () => new Promise<string>((resolve) => { release = () => resolve('ok'); }) });
    expect(nativeTasks.isBusy('model-inference')).toBe(true);
    expect(nativeTasks.activeOwner('model-inference')).toBe('chat-1');
    await expect(nativeTasks.run('model-inference', { owner: 'chat-2', task: async () => 'second' }))
      .rejects.toMatchObject({ name: 'NativeTaskError', code: 'busy', resource: 'model-inference' });
    release();
    await expect(running).resolves.toBe('ok');
    expect(nativeTasks.isBusy('model-inference')).toBe(false);
  });

  it('allows different resources at the same time', async () => {
    const [a, b] = await Promise.all([
      nativeTasks.run('model-inference', { owner: 'chat', task: async () => 'model' }),
      nativeTasks.run('microphone', { owner: 'voice', task: async () => 'mic' }),
    ]);
    expect([a, b]).toEqual(['model', 'mic']);
  });

  it('times out, calls onCancel once, releases the lease and ignores a late completion', async () => {
    const onCancel = jest.fn();
    let resolveLate!: (value: string) => void;
    const task = nativeTasks.run('model-inference', {
      owner: 'chat-1', timeoutMs: 15, onCancel,
      task: () => new Promise<string>((resolve) => { resolveLate = resolve; }),
    });
    await expect(task).rejects.toMatchObject({ code: 'timeout', resource: 'model-inference' });
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(nativeTasks.isBusy('model-inference')).toBe(false);
    // A new lease starts cleanly; the old native promise settling late must not release it.
    let releaseNew!: () => void;
    const newer = nativeTasks.run('model-inference', { owner: 'chat-2', task: () => new Promise<string>((resolve) => { releaseNew = () => resolve('newer'); }) });
    resolveLate('late result');
    await Promise.resolve();
    expect(nativeTasks.isBusy('model-inference')).toBe(true);
    expect(nativeTasks.activeOwner('model-inference')).toBe('chat-2');
    releaseNew();
    await expect(newer).resolves.toBe('newer');
  });

  it('cancels a running task with a typed cancelled error and aborts its signal', async () => {
    let seenSignal: AbortSignal | undefined;
    const task = nativeTasks.run('microphone', {
      owner: 'voice',
      task: (signal) => { seenSignal = signal; return new Promise<string>(() => undefined); },
    });
    await Promise.resolve();
    expect(nativeTasks.cancel('microphone', 'Stop pressed')).toBe(true);
    await expect(task).rejects.toMatchObject({ code: 'cancelled', resource: 'microphone', message: 'Stop pressed' });
    expect(seenSignal?.aborted).toBe(true);
    expect(nativeTasks.isBusy('microphone')).toBe(false);
    expect(nativeTasks.cancel('microphone')).toBe(false);
  });

  it('propagates ordinary task errors and releases the lease', async () => {
    await expect(nativeTasks.run('model-inference', { owner: 'chat', task: async () => { throw new Error('boom'); } })).rejects.toThrow('boom');
    expect(nativeTasks.isBusy('model-inference')).toBe(false);
  });

  it('creates errors with the typed name and code', () => {
    const error = new NativeTaskError('microphone', 'cancelled', 'stopped');
    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({ name: 'NativeTaskError', code: 'cancelled', resource: 'microphone', message: 'stopped' });
  });
});

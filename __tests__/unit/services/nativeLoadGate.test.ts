import { failureOf } from '../../helpers/failureOf';
import { NativeLoadGate } from '../../../src/services/nativeLoadGate';

describe('native load gate', () => {
  it('does not overlap a late initializer with another engine', async () => {
    jest.useFakeTimers();
    try {
      const gate = new NativeLoadGate();
      let finish!: () => void;
      const cleanup = jest.fn(async () => undefined);
      const abandon = jest.fn();
      const result = gate.run(() => new Promise<void>((resolve) => { finish = resolve; }), { timeoutMs: 100, message: 'timed out', cleanup, abandon });
      const failure = failureOf(result);
      await jest.advanceTimersByTimeAsync(101);
      expect((await failure).message).toMatch(/timed out/);
      expect(abandon).toHaveBeenCalledTimes(1);
      expect(cleanup).not.toHaveBeenCalled();
      expect(() => gate.assertIdle()).toThrow(/still being released/);
      finish();
      await jest.advanceTimersByTimeAsync(0);
      expect(cleanup).toHaveBeenCalledTimes(1);
      expect(() => gate.assertIdle()).not.toThrow();
    } finally { jest.useRealTimers(); }
  });

  it('stays blocked if native cleanup fails', async () => {
    jest.useFakeTimers();
    try {
      const gate = new NativeLoadGate();
      let finish!: () => void;
      const failure = failureOf(gate.run(() => new Promise<void>((resolve) => { finish = resolve; }), {
        timeoutMs: 100, message: 'timed out', cleanup: async () => { throw new Error('release failed'); },
      }));
      await jest.advanceTimersByTimeAsync(101);
      expect((await failure).message).toMatch(/timed out/);
      finish();
      await jest.advanceTimersByTimeAsync(0);
      expect(() => gate.assertIdle()).toThrow(/cleanup failed/);
    } finally { jest.useRealTimers(); }
  });
});

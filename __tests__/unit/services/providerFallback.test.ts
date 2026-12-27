/**
 * Backup provider unit tests: target list, settings store, key rotation and the walk across servers.
 */
import * as Keychain from 'react-native-keychain';
import { setProviderKeys, getKeyPool, useKeyPoolStore } from '../../../src/services/credentials/keyPool';
import {
  normalizeTargets, enabledFallbackTargets, useProviderFallbackStore, runWithFallback,
  type FallbackAttempt, type FallbackFailure,
} from '../../../src/services/providerFallback';

let vault: Record<string, string> = {};

beforeEach(() => {
  vault = {};
  jest.clearAllMocks();
  (Keychain.setGenericPassword as jest.Mock).mockImplementation(async (_user: string, pass: string, opts: { service: string }) => {
    vault[opts.service] = pass;
    return true;
  });
  (Keychain.getGenericPassword as jest.Mock).mockImplementation(async (opts: { service: string }) => (
    vault[opts.service] ? { username: 'providerkeys', password: vault[opts.service] } : false
  ));
  (Keychain.resetGenericPassword as jest.Mock).mockImplementation(async (opts: { service: string }) => {
    delete vault[opts.service];
    return true;
  });
  useKeyPoolStore.setState({ health: {}, keyCounts: {} });
  useProviderFallbackStore.setState({ enabled: true, targets: [] });
});

describe('normalizeTargets and the backup settings store', () => {
  it('keeps only valid entries, without repeats, up to eight', () => {
    expect(normalizeTargets('nope')).toEqual([]);
    expect(normalizeTargets([
      null, {}, { serverId: '  ' }, { serverId: 'a' }, { serverId: 'a' }, { serverId: 'b', modelId: ' m1 ' },
    ])).toEqual([{ serverId: 'a' }, { serverId: 'b', modelId: 'm1' }]);
    const many = Array.from({ length: 12 }, (_, i) => ({ serverId: `s${i}` }));
    expect(normalizeTargets(many)).toHaveLength(8);
  });

  it('adds, removes, moves and toggles backup servers', () => {
    const store = useProviderFallbackStore.getState();
    store.addTarget({ serverId: 'backup-1', modelId: 'm1' });
    store.addTarget({ serverId: 'backup-2' });
    store.addTarget({ serverId: 'backup-1', modelId: 'm1' });
    expect(useProviderFallbackStore.getState().targets).toEqual([{ serverId: 'backup-1', modelId: 'm1' }, { serverId: 'backup-2' }]);
    expect(enabledFallbackTargets()).toHaveLength(2);
    store.moveTarget(1, -1);
    expect(useProviderFallbackStore.getState().targets[0].serverId).toBe('backup-2');
    store.moveTarget(0, 1);
    expect(useProviderFallbackStore.getState().targets[0].serverId).toBe('backup-1');
    store.moveTarget(1, -1);
    expect(useProviderFallbackStore.getState().targets[0].serverId).toBe('backup-2');
    store.moveTarget(1, 1);
    expect(useProviderFallbackStore.getState().targets.map((t) => t.serverId)).toEqual(['backup-2', 'backup-1']);
    store.removeTarget(0);
    expect(useProviderFallbackStore.getState().targets).toEqual([{ serverId: 'backup-1', modelId: 'm1' }]);
    store.setEnabled(false);
    expect(enabledFallbackTargets()).toEqual([]);
    store.setEnabled(true);
    store.setTargets([{ serverId: 'a' }, { serverId: 'b' }]);
    expect(enabledFallbackTargets().map((t) => t.serverId)).toEqual(['a', 'b']);
  });
});

describe('runWithFallback', () => {
  const primary = { serverId: 'primary', modelId: 'model-a' };
  const backup = { serverId: 'backup', modelId: 'model-b' };

  it('runs the active server once when it works and there are no keys', async () => {
    const run = jest.fn(async (_attempt: FallbackAttempt) => 'ok');
    const outcome = await runWithFallback({ primary, fallbacks: [backup], run });
    expect(outcome).toEqual({ result: 'ok', target: primary, isFallback: false, attempts: 1 });
    expect(run).toHaveBeenCalledWith({ target: primary, key: undefined, keyIndex: undefined, isFallback: false });
  });

  it('moves to the next backup when the active server fails with a server error', async () => {
    const seen: FallbackAttempt[] = [];
    const failures: FallbackFailure[] = [];
    const run = jest.fn(async (attempt: FallbackAttempt) => {
      seen.push(attempt);
      if (attempt.target.serverId === 'primary') throw new Error('HTTP 503: server returned an error body (3 characters)');
      return 'from backup';
    });
    const outcome = await runWithFallback({ primary, fallbacks: [backup], run, onFailedAttempt: (f) => failures.push(f) });
    expect(outcome).toMatchObject({ result: 'from backup', target: backup, isFallback: true, attempts: 2 });
    expect(seen.map((a) => a.target.serverId)).toEqual(['primary', 'backup']);
    expect(failures).toEqual([{ target: primary, keyIndex: undefined, kind: 'server', error: expect.any(Error) }]);
  });

  it('skips the active server when its server id repeats in the backup list', async () => {
    const run = jest.fn(async (attempt: FallbackAttempt) => {
      if (attempt.target.serverId === 'primary') throw new Error('HTTP 502: bad gateway');
      return 'from second';
    });
    const outcome = await runWithFallback({
      primary, fallbacks: [{ ...primary }, { serverId: 'second' }], run,
    });
    expect(outcome.target.serverId).toBe('second');
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('rotates keys on the same server and disables a rejected key', async () => {
    await setProviderKeys('primary', ['bad-key', 'good-key']);
    const used: Array<string | undefined> = [];
    const run = jest.fn(async (attempt: FallbackAttempt) => {
      used.push(attempt.key);
      if (attempt.key === 'bad-key') throw new Error('HTTP 401: server returned an error body (9 characters)');
      return 'ok with second key';
    });
    const outcome = await runWithFallback({ primary, fallbacks: [backup], run, now: () => 5000 });
    expect(outcome).toMatchObject({ result: 'ok with second key', isFallback: false, attempts: 2 });
    expect(used).toEqual(['bad-key', 'good-key']);
    const pool = await getKeyPool('primary');
    expect(pool.health[0].disabled).toBe(true);
    expect(pool.health[1]).toEqual({ failures: 0, cooldownUntil: 0, disabled: false, lastUsedAt: 5000 });
  });

  it('cools rate-limited keys and then falls back to another server', async () => {
    await setProviderKeys('primary', ['k1', 'k2']);
    const run = jest.fn(async (attempt: FallbackAttempt) => {
      if (attempt.target.serverId === 'primary') throw new Error('HTTP 429: server returned an error body (2 characters)');
      return 'backup answer';
    });
    const outcome = await runWithFallback({ primary, fallbacks: [backup], run, now: () => 10000 });
    expect(outcome).toMatchObject({ result: 'backup answer', target: backup, isFallback: true, attempts: 3 });
    const pool = await getKeyPool('primary');
    expect(pool.health.every((h) => h.cooldownUntil === 70000)).toBe(true);
  });

  it('tries the next server after a key-pool server has no usable key left', async () => {
    await setProviderKeys('primary', ['k1']);
    await setProviderKeys('backup', ['b1']);
    const run = jest.fn(async (attempt: FallbackAttempt) => {
      if (attempt.target.serverId === 'primary') throw new Error('HTTP 401: unauthorized');
      return `ok ${attempt.key}`;
    });
    const first = await runWithFallback({ primary, fallbacks: [backup], run, now: () => 1 });
    expect(first.result).toBe('ok b1');
    const second = await runWithFallback({ primary, fallbacks: [backup], run, now: () => 2 });
    // primary key is off; backup key still works
    expect(second.target.serverId).toBe('backup');
    expect(run).toHaveBeenCalledTimes(3);
  });

  it('stops on an abort, a fatal provider error, an unknown error, or after output reached the screen', async () => {
    const abortError = Object.assign(new Error('cancelled'), { name: 'AbortError' });
    const run = jest.fn(async (attempt: FallbackAttempt) => {
      if (attempt.target.serverId === 'primary') throw new Error('HTTP 400: Bad Request');
      return 'backup';
    });
    await expect(runWithFallback({ primary, fallbacks: [backup], run })).rejects.toThrow('HTTP 400');
    expect(run).toHaveBeenCalledTimes(1);

    const abortRun = jest.fn(async (attempt: FallbackAttempt) => {
      if (attempt.target.serverId === 'primary') throw abortError;
      return 'backup';
    });
    await expect(runWithFallback({ primary, fallbacks: [backup], run: abortRun })).rejects.toBe(abortError);
    expect(abortRun).toHaveBeenCalledTimes(1);

    const streamedRun = jest.fn(async (attempt: FallbackAttempt) => {
      if (attempt.target.serverId === 'primary') throw new Error('HTTP 503: server returned an error body (1 characters)');
      return 'backup';
    });
    await expect(runWithFallback({ primary, fallbacks: [backup], run: streamedRun, hasOutput: () => true })).rejects.toThrow('HTTP 503');
    expect(streamedRun).toHaveBeenCalledTimes(1);

    const fatalRun = jest.fn(async (attempt: FallbackAttempt) => {
      if (attempt.target.serverId === 'primary') throw new Error('Remote provider not found');
      return 'backup';
    });
    await expect(runWithFallback({ primary, fallbacks: [backup], run: fatalRun })).rejects.toThrow('Remote provider not found');
    expect(fatalRun).toHaveBeenCalledTimes(1);
  });

  it('reports when every key is resting and there is no backup', async () => {
    await setProviderKeys('primary', ['k1']);
    const run = jest.fn(async () => { throw new Error('HTTP 401: unauthorized'); });
    await expect(runWithFallback({ primary, run, now: () => 1 })).rejects.toThrow('HTTP 401');
    await expect(runWithFallback({ primary, run, now: () => 2 })).rejects.toThrow('No usable API key is left');
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('throws the last error when every server fails', async () => {
    const run = jest.fn(async (attempt: FallbackAttempt) => {
      if (attempt.target.serverId === 'primary') throw new Error('HTTP 503: down');
      throw new Error('Request timed out');
    });
    await expect(runWithFallback({ primary, fallbacks: [backup], run })).rejects.toThrow('Request timed out');
    expect(run).toHaveBeenCalledTimes(2);
  });
});

/**
 * Key pool unit tests: parsing, picking usable keys, cooldowns, disabling, error classification and keychain storage.
 */
import * as Keychain from 'react-native-keychain';
import {
  KEY_POOL_SERVICE, RATE_LIMIT_COOLDOWN_MS, QUOTA_COOLDOWN_MS, TRANSIENT_COOLDOWN_MS,
  parseKeyList, maskKey, createKeyPool, isKeyUsable, pickUsableKey, recordKeySuccess, recordKeyFailure,
  classifyProviderError, isFallbackWorthy, rotatesKey,
  setProviderKeys, getProviderKeys, addProviderKey, removeProviderKey, getKeyPool, saveKeyPool, resetKeyHealth, useKeyPoolStore,
} from '../../../../src/services/credentials/keyPool';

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
});

describe('parseKeyList and maskKey', () => {
  it('splits on new lines, commas and semicolons and removes duplicates and blanks', () => {
    expect(parseKeyList(' k1 \n\nk2,k3;k1 , ')).toEqual(['k1', 'k2', 'k3']);
    expect(parseKeyList('')).toEqual([]);
    expect(parseKeyList('   \n  ')).toEqual([]);
  });

  it('shows only the last four characters of a key', () => {
    expect(maskKey('sk-secret-1234')).toBe('••••1234');
    expect(maskKey('abc')).toBe('••••');
  });
});

describe('key selection and health', () => {
  it('picks the first usable key and skips disabled or cooling keys', () => {
    const pool = createKeyPool('s1', ['k1', 'k2', 'k3']);
    expect(pickUsableKey(pool, 100)).toEqual({ index: 0, key: 'k1' });
    pool.health[0].disabled = true;
    expect(pickUsableKey(pool, 100)).toEqual({ index: 1, key: 'k2' });
    pool.health[1].cooldownUntil = 500;
    expect(pickUsableKey(pool, 100)).toEqual({ index: 2, key: 'k3' });
    expect(pickUsableKey(pool, 500)).toEqual({ index: 1, key: 'k2' });
    expect(isKeyUsable({ failures: 0, cooldownUntil: 500, disabled: false }, 499)).toBe(false);
    expect(isKeyUsable({ failures: 0, cooldownUntil: 500, disabled: false }, 500)).toBe(true);
  });

  it('returns null when no key is usable', () => {
    const pool = createKeyPool('s1', ['k1']);
    pool.health[0] = { failures: 1, cooldownUntil: 999, disabled: false };
    expect(pickUsableKey(pool, 100)).toBeNull();
    expect(pickUsableKey(createKeyPool('s2', []), 100)).toBeNull();
  });

  it('disables a rejected key and cools a rate-limited, quota-limited or unreachable key', () => {
    const start = createKeyPool('s1', ['k1', 'k2', 'k3', 'k4']);
    const rejected = recordKeyFailure(start, 0, { kind: 'auth', now: 1000 });
    expect(rejected.health[0]).toMatchObject({ disabled: true, failures: 1 });
    const limited = recordKeyFailure(start, 1, { kind: 'rate_limit', now: 1000 });
    expect(limited.health[1].cooldownUntil).toBe(1000 + RATE_LIMIT_COOLDOWN_MS);
    const limitedAgain = recordKeyFailure(limited, 1, { kind: 'rate_limit', now: 2000 });
    expect(limitedAgain.health[1].cooldownUntil).toBe(2000 + 2 * RATE_LIMIT_COOLDOWN_MS);
    const quota = recordKeyFailure(start, 2, { kind: 'quota', now: 1000 });
    expect(quota.health[2].cooldownUntil).toBe(1000 + QUOTA_COOLDOWN_MS);
    const offline = recordKeyFailure(start, 3, { kind: 'network', now: 1000 });
    expect(offline.health[3].cooldownUntil).toBe(1000 + TRANSIENT_COOLDOWN_MS);
    const server = recordKeyFailure(start, 3, { kind: 'server', now: 1000 });
    expect(server.health[3].cooldownUntil).toBe(1000 + TRANSIENT_COOLDOWN_MS);
    const unknown = recordKeyFailure(start, 0, { kind: 'unknown', now: 1000 });
    expect(unknown.health[0]).toMatchObject({ disabled: false, cooldownUntil: 0, failures: 1 });
  });

  it('clears failures and cooldown after a key works', () => {
    const pool = createKeyPool('s1', ['k1']);
    pool.health[0] = { failures: 3, cooldownUntil: 5000, disabled: false };
    const next = recordKeySuccess(pool, 0, 1234);
    expect(next.health[0]).toEqual({ failures: 0, cooldownUntil: 0, disabled: false, lastUsedAt: 1234 });
  });
});

describe('classifyProviderError', () => {
  const cases: Array<[string, unknown]> = [
    ['abort', Object.assign(new Error('stopped'), { name: 'AbortError' })],
    ['abort', new Error('Request cancelled')],
    ['auth', new Error('HTTP 401: server returned an error body (12 characters)')],
    ['auth', new Error('HTTP 403: server returned an error body (4 characters)')],
    ['auth', new Error('Invalid API key provided')],
    ['quota', new Error('HTTP 402: payment required')],
    ['quota', new Error('You have insufficient credit for this call')],
    ['rate_limit', new Error('HTTP 429: server returned an error body (2 characters)')],
    ['rate_limit', new Error('Rate limit reached, try again later')],
    ['server', new Error('HTTP 503: server returned an error body (3 characters)')],
    ['server', new Error('Bad gateway')],
    ['network', new Error('Request timed out')],
    ['network', new Error('Network request failed')],
    ['network', new Error('ECONNREFUSED')],
    ['model', new Error('No model selected')],
    ['model', new Error('model not found')],
    ['fatal', new Error('No remote provider active')],
    ['unknown', new Error('HTTP 400: Bad Request')],
    ['unknown', new Error('Something odd happened')],
    ['rate_limit', { status: 429, message: 'slow down' }],
  ];

  it.each(cases)('classifies %s', (expected, error) => {
    expect(classifyProviderError(error)).toBe(expected);
  });

  it('decides which failures fall back to another server and which rotate keys', () => {
    expect(['auth', 'quota', 'rate_limit', 'network', 'server', 'model'].every((k) => isFallbackWorthy(k as never))).toBe(true);
    expect(isFallbackWorthy('abort')).toBe(false);
    expect(isFallbackWorthy('fatal')).toBe(false);
    expect(isFallbackWorthy('unknown')).toBe(false);
    expect(rotatesKey('auth')).toBe(true);
    expect(rotatesKey('rate_limit')).toBe(true);
    expect(rotatesKey('quota')).toBe(true);
    expect(rotatesKey('network')).toBe(false);
    expect(rotatesKey('server')).toBe(false);
  });
});

describe('keychain storage', () => {
  it('saves key pools in the secure store and updates counts and health', async () => {
    const keys = await setProviderKeys('server-a', 'k1\nk2, k1');
    expect(keys).toEqual(['k1', 'k2']);
    expect(JSON.parse(vault[KEY_POOL_SERVICE])).toEqual({ 'server-a': ['k1', 'k2'] });
    expect(useKeyPoolStore.getState().keyCounts['server-a']).toBe(2);
    expect(useKeyPoolStore.getState().health['server-a']).toHaveLength(2);
    await expect(getProviderKeys('server-a')).resolves.toEqual(['k1', 'k2']);
    await expect(getProviderKeys('unknown')).resolves.toEqual([]);
  });

  it('adds and removes single keys and clears the keychain entry when the last one goes', async () => {
    await setProviderKeys('server-a', ['k1']);
    await expect(addProviderKey('server-a', 'k2')).resolves.toEqual(['k1', 'k2']);
    await expect(removeProviderKey('server-a', 0)).resolves.toEqual(['k2']);
    await expect(setProviderKeys('server-a', [])).resolves.toEqual([]);
    expect(vault[KEY_POOL_SERVICE]).toBeUndefined();
    expect(useKeyPoolStore.getState().keyCounts['server-a']).toBe(0);
  });

  it('keeps keys apart for different servers', async () => {
    await setProviderKeys('server-a', ['a1']);
    await setProviderKeys('server-b', ['b1', 'b2']);
    expect(JSON.parse(vault[KEY_POOL_SERVICE])).toEqual({ 'server-a': ['a1'], 'server-b': ['b1', 'b2'] });
  });

  it('joins stored keys with saved health and survives a reset of health', async () => {
    await setProviderKeys('server-a', ['k1', 'k2']);
    const pool = await getKeyPool('server-a');
    saveKeyPool(recordKeyFailure(pool, 0, { kind: 'auth', now: 100 }));
    const withHealth = await getKeyPool('server-a');
    expect(withHealth.health[0].disabled).toBe(true);
    expect(withHealth.health[1]).toEqual({ failures: 0, cooldownUntil: 0, disabled: false });
    resetKeyHealth('server-a');
    const clean = await getKeyPool('server-a');
    expect(clean.health.every((h) => !h.disabled && h.cooldownUntil === 0)).toBe(true);
    expect(useKeyPoolStore.getState().keyCounts['server-a']).toBe(2);
  });

  it('reports a failure to write keys and treats unreadable keychain data as no keys', async () => {
    (Keychain.setGenericPassword as jest.Mock).mockRejectedValueOnce(new Error('keychain locked'));
    await expect(setProviderKeys('server-a', ['k1'])).rejects.toThrow('could not be saved');
    (Keychain.getGenericPassword as jest.Mock).mockResolvedValueOnce({ username: 'x', password: 'not json' });
    await expect(getProviderKeys('server-a')).resolves.toEqual([]);
    (Keychain.getGenericPassword as jest.Mock).mockRejectedValueOnce(new Error('keychain locked'));
    await expect(getProviderKeys('server-a')).resolves.toEqual([]);
  });
});

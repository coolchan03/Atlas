/**
 * Key pools for remote model servers.
 *
 * A remote server (or a hosted OpenAI-compatible provider) can have several API keys. The pool hands out a usable
 * key and remembers which keys failed: a rejected key is disabled, a rate-limited or quota-limited key rests for a
 * while, and a key that just failed on the network rests briefly. Secrets stay in the OS keychain. Only the health
 * of each key (index, failure count, cooldown end) is kept in app storage, so no key ever lands in AsyncStorage.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Keychain from 'react-native-keychain';
import { logIgnored } from '../../utils/logIgnored';

/** Why a remote call failed. Used to rotate keys and to choose fallback servers. */
export type ProviderErrorKind = 'abort' | 'auth' | 'quota' | 'rate_limit' | 'network' | 'server' | 'model' | 'fatal' | 'unknown';

export interface KeyHealth {
  failures: number;
  /** Time (ms) before which this key is not tried again. 0 means ready. */
  cooldownUntil: number;
  /** A key the server rejected is turned off until the person adds or resets keys. */
  disabled: boolean;
  lastUsedAt?: number;
}

export interface KeyPool {
  providerId: string;
  keys: string[];
  health: KeyHealth[];
}

export interface PickedKey { index: number; key: string }

/** Keychain service that holds every pool as one JSON record `{ [serverId]: string[] }`. */
export const KEY_POOL_SERVICE = 'ai.offgridmobile.providerkeys';
const KEY_POOL_USER = 'providerkeys';

export const QUOTA_COOLDOWN_MS = 15 * 60 * 1000;
export const RATE_LIMIT_COOLDOWN_MS = 60 * 1000;
export const TRANSIENT_COOLDOWN_MS = 30 * 1000;

const emptyHealth = (): KeyHealth => ({ failures: 0, cooldownUntil: 0, disabled: false });

/** Splits pasted text into unique keys. New lines, commas and semicolons separate keys. */
export function parseKeyList(input: string): string[] {
  const seen = new Set<string>();
  for (const part of String(input ?? '').split(/[\n,;]+/)) {
    const key = part.trim();
    if (key && !seen.has(key)) seen.add(key);
  }
  return [...seen];
}

/** Shows only the end of a key so it can be named on screen without being revealed. */
export function maskKey(key: string): string {
  const text = String(key ?? '');
  if (text.length <= 4) return '••••';
  return `••••${text.slice(-4)}`;
}

/** A pool for one server. Health starts clean for every key. */
export function createKeyPool(providerId: string, keys: string[]): KeyPool {
  return { providerId, keys: [...keys], health: keys.map(emptyHealth) };
}

/** True while a key is not disabled and its cooldown has ended. */
export function isKeyUsable(health: KeyHealth, now: number): boolean {
  return !health.disabled && health.cooldownUntil <= now;
}

/** The next usable key: the first usable key in list order. Null when every key rests or is off. */
export function pickUsableKey(pool: KeyPool, now: number): PickedKey | null {
  for (let index = 0; index < pool.keys.length; index++) {
    if (isKeyUsable(pool.health[index] ?? emptyHealth(), now)) return { index, key: pool.keys[index] };
  }
  return null;
}

/** A key that worked: clear its failures and cooldown. */
export function recordKeySuccess(pool: KeyPool, index: number, now: number = Date.now()): KeyPool {
  return {
    ...pool,
    health: pool.health.map((item, i) => (i === index ? { ...emptyHealth(), lastUsedAt: now } : item)),
  };
}

/** How long a key rests after a failure of this kind. 0 means no cooldown. */
export function cooldownFor(kind: ProviderErrorKind, failures: number): number {
  if (kind === 'quota') return QUOTA_COOLDOWN_MS;
  if (kind === 'rate_limit') return RATE_LIMIT_COOLDOWN_MS + Math.max(0, failures - 1) * RATE_LIMIT_COOLDOWN_MS;
  if (kind === 'network' || kind === 'server') return TRANSIENT_COOLDOWN_MS;
  return 0;
}

export interface KeyFailure { kind: ProviderErrorKind; now: number }

/** A key that failed: count it, and turn it off or cool it down according to the failure. */
export function recordKeyFailure(pool: KeyPool, index: number, failure: KeyFailure): KeyPool {
  return {
    ...pool,
    health: pool.health.map((item, i) => {
      if (i !== index) return item;
      const failures = item.failures + 1;
      const cooldown = cooldownFor(failure.kind, failures);
      return {
        ...item,
        failures,
        disabled: item.disabled || failure.kind === 'auth',
        cooldownUntil: cooldown > 0 ? failure.now + cooldown : item.cooldownUntil,
      };
    }),
  };
}

const ABORT_RE = /\babort(?:ed)?\b|\bcancell?ed\b|request cancelled/i;
const MODEL_RE = /model not found|no such model|unknown model|model .* does not exist|no model selected/i;
const AUTH_RE = /invalid api key|incorrect api key|invalid[_ -]?token|unauthori[sz]ed|authentication failed|forbidden/i;
const QUOTA_RE = /quota|insufficient|credit|billing|payment required/i;
const RATE_RE = /rate limit|too many requests/i;
const SERVER_RE = /bad gateway|service unavailable|gateway timeout|overloaded|internal server error/i;
const NETWORK_RE = /network request failed|failed to fetch|timed? ?out|timeout|econnrefused|econnreset|enotfound|ehostunreach|socket hang up|\boffline\b|\bdns\b/i;
const FATAL_RE = /no remote provider|remote provider not/i;

function statusOf(err: { status?: number }, message: string): number {
  if (Number(err.status) > 0) return Number(err.status);
  const fromMessage = /^HTTP\s+(\d{3})\b/i.exec(message)?.[1] ?? /(?:status|code)[:= ]+(\d{3})\b/i.exec(message)?.[1];
  return Number(fromMessage ?? 0);
}

/** The error kind an HTTP status alone tells: 401/403 auth, 402 quota, 429 rate limit, 5xx server. */
function statusKind(status: number): ProviderErrorKind | null {
  if (status === 401 || status === 403) return 'auth';
  if (status === 402) return 'quota';
  if (status === 429) return 'rate_limit';
  if (status >= 500 && status <= 599) return 'server';
  return null;
}

/**
 * Reads a provider error and says what kind it is. Works for OpenAI-compatible errors (`HTTP 401: ...`, `HTTP 429`),
 * JSON error bodies, network failures and request aborts.
 */
export function classifyProviderError(error: unknown): ProviderErrorKind {
  const err = error as { name?: string; message?: string; status?: number };
  const message = String(err?.message ?? error ?? '');
  const status = statusOf(err ?? {}, message);
  const checks: Array<[boolean, ProviderErrorKind]> = [
    [err?.name === 'AbortError' || ABORT_RE.test(message), 'abort'],
    [MODEL_RE.test(message), 'model'],
    [statusKind(status) === 'auth' || AUTH_RE.test(message), 'auth'],
    [statusKind(status) === 'quota' || QUOTA_RE.test(message), 'quota'],
    [statusKind(status) === 'rate_limit' || RATE_RE.test(message), 'rate_limit'],
    [statusKind(status) === 'server' || SERVER_RE.test(message), 'server'],
    [NETWORK_RE.test(message), 'network'],
    [FATAL_RE.test(message), 'fatal'],
  ];
  for (const [matches, kind] of checks) if (matches) return kind;
  return 'unknown';
}

/** A failure that another server may get past. Aborts, a missing provider and unknown errors stop at once. */
export function isFallbackWorthy(kind: ProviderErrorKind): boolean {
  return kind === 'auth' || kind === 'quota' || kind === 'rate_limit' || kind === 'network' || kind === 'server' || kind === 'model';
}

/** A failure that another key for the same server may get past. */
export function rotatesKey(kind: ProviderErrorKind): boolean {
  return kind === 'auth' || kind === 'quota' || kind === 'rate_limit';
}

// --------------------------------------------------------------------------------------------- storage

interface KeyPoolState {
  /** Health per server, by key index. No secret is kept here. */
  health: Record<string, KeyHealth[]>;
  keyCounts: Record<string, number>;
  setPool: (providerId: string, pool: KeyPool) => void;
  setKeyCount: (providerId: string, count: number) => void;
  resetHealth: (providerId: string) => void;
}

export const useKeyPoolStore = create<KeyPoolState>()(
  persist(
    (set) => ({
      health: {},
      keyCounts: {},
      setPool: (providerId, pool) => set((state) => ({
        health: { ...state.health, [providerId]: pool.health },
        keyCounts: { ...state.keyCounts, [providerId]: pool.keys.length },
      })),
      setKeyCount: (providerId, count) => set((state) => ({ keyCounts: { ...state.keyCounts, [providerId]: count } })),
      resetHealth: (providerId) => set((state) => ({
        health: { ...state.health, [providerId]: [] },
      })),
    }),
    { name: 'atlas-key-pool', storage: createJSONStorage(() => AsyncStorage) },
  ),
);

async function readAllKeys(): Promise<Record<string, string[]>> {
  try {
    const credentials = await Keychain.getGenericPassword({ service: KEY_POOL_SERVICE });
    if (!credentials || !credentials.password) return {};
    const parsed = JSON.parse(credentials.password) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Record<string, string[]> = {};
    for (const [id, list] of Object.entries(parsed as Record<string, unknown>)) {
      if (Array.isArray(list)) out[id] = list.filter((k): k is string => typeof k === 'string' && k.length > 0);
    }
    return out;
  } catch (error) {
    logIgnored('keyPool.ts readAllKeys')(error);
    return {};
  }
}

async function writeAllKeys(all: Record<string, string[]>): Promise<void> {
  const ids = Object.keys(all).filter((id) => all[id].length > 0);
  if (ids.length === 0) {
    await Keychain.resetGenericPassword({ service: KEY_POOL_SERVICE });
    return;
  }
  const trimmed: Record<string, string[]> = {};
  for (const id of ids) trimmed[id] = all[id];
  await Keychain.setGenericPassword(KEY_POOL_USER, JSON.stringify(trimmed), {
    service: KEY_POOL_SERVICE,
    accessible: Keychain.ACCESSIBLE.WHEN_UNLOCKED,
  });
}

/** The keys saved for one server (empty when none are set). */
export async function getProviderKeys(providerId: string): Promise<string[]> {
  const all = await readAllKeys();
  return all[providerId] ?? [];
}

/** Replaces the keys of one server. The health of the old keys is cleared. */
export async function setProviderKeys(providerId: string, input: string | string[]): Promise<string[]> {
  const keys = Array.isArray(input) ? parseKeyList(input.join('\n')) : parseKeyList(input);
  let saved = false;
  try {
    const all = await readAllKeys();
    if (keys.length > 0) all[providerId] = keys;
    else delete all[providerId];
    await writeAllKeys(all);
    saved = true;
  } catch (error) {
    logIgnored('keyPool.ts setProviderKeys')(error);
  }
  const pool = createKeyPool(providerId, keys);
  useKeyPoolStore.getState().setPool(providerId, pool);
  if (!saved) throw new Error('The keys could not be saved in the secure store.');
  return keys;
}

/** Adds one key to a server's pool, if it is not there already. */
export async function addProviderKey(providerId: string, key: string): Promise<string[]> {
  const existing = await getProviderKeys(providerId);
  return setProviderKeys(providerId, [...existing, key]);
}

/** Removes one key by its position in the list. */
export async function removeProviderKey(providerId: string, index: number): Promise<string[]> {
  const existing = await getProviderKeys(providerId);
  return setProviderKeys(providerId, existing.filter((_, i) => i !== index));
}

/** Turns off the disabled marks and cooldowns of a server, without changing its keys. */
export function resetKeyHealth(providerId: string): void {
  useKeyPoolStore.getState().resetHealth(providerId);
}

/** Loads the keys of a server and joins them with the saved health. */
export async function getKeyPool(providerId: string): Promise<KeyPool> {
  const keys = await getProviderKeys(providerId);
  const saved = useKeyPoolStore.getState().health[providerId] ?? [];
  return { providerId, keys, health: keys.map((_, i) => saved[i] ?? emptyHealth()) };
}

/** Saves the health of a pool for later turns. */
export function saveKeyPool(pool: KeyPool): void {
  useKeyPoolStore.getState().setPool(pool.providerId, pool);
}

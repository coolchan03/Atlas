/**
 * Backup remote servers (fallback providers) and the walk across them.
 *
 * The person picks an ordered list of backup servers. When the active server fails in a way another server may get
 * past (bad or spent key, rate limit, quota, unreachable, server error, model missing), the same request is tried on
 * the next server in the list. Each server can have a pool of keys: a rejected key is skipped, a rate-limited key
 * rests, and the next usable key is tried before the walk moves to another server.
 *
 * A request that already streamed words to the screen is never retried: that would show two answers. An abort or a
 * vanished provider stops the walk at once.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  classifyProviderError, getKeyPool, isFallbackWorthy, pickUsableKey, recordKeyFailure, recordKeySuccess, rotatesKey,
  saveKeyPool, type ProviderErrorKind,
} from './credentials/keyPool';

export interface FallbackTarget {
  /** Server id from the remote server list. */
  serverId: string;
  /** Model to use on that server. When missing, the first discovered model is used. */
  modelId?: string;
}

export interface FallbackAttempt {
  target: FallbackTarget;
  /** A key from the server's pool, if it has one. */
  key?: string;
  keyIndex?: number;
  isFallback: boolean;
}

export interface FallbackFailure {
  target: FallbackTarget;
  keyIndex?: number;
  kind: ProviderErrorKind;
  error: unknown;
}

export interface FallbackOptions<T> {
  primary: FallbackTarget;
  fallbacks?: FallbackTarget[];
  run: (attempt: FallbackAttempt) => Promise<T>;
  /** True once tokens reached the screen for this turn; then no other server is tried. */
  hasOutput?: () => boolean;
  onFailedAttempt?: (failure: FallbackFailure) => void;
  now?: () => number;
}

export interface FallbackOutcome<T> {
  result: T;
  target: FallbackTarget;
  isFallback: boolean;
  attempts: number;
}

const MAX_TARGETS = 8;

/** Keeps only well-formed backup entries, without repeats. */
export function normalizeTargets(value: unknown): FallbackTarget[] {
  if (!Array.isArray(value)) return [];
  const out: FallbackTarget[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const raw = item as { serverId?: unknown; modelId?: unknown };
    const serverId = typeof raw.serverId === 'string' ? raw.serverId.trim() : '';
    if (!serverId) continue;
    const modelId = typeof raw.modelId === 'string' && raw.modelId.trim() ? raw.modelId.trim() : undefined;
    const key = `${serverId}\u0000${modelId ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ serverId, ...(modelId ? { modelId } : {}) });
    if (out.length >= MAX_TARGETS) break;
  }
  return out;
}

interface FallbackState {
  enabled: boolean;
  targets: FallbackTarget[];
  setEnabled: (enabled: boolean) => void;
  setTargets: (targets: FallbackTarget[]) => void;
  addTarget: (target: FallbackTarget) => void;
  removeTarget: (index: number) => void;
  moveTarget: (index: number, delta: number) => void;
}

export const useProviderFallbackStore = create<FallbackState>()(
  persist(
    (set, get) => ({
      enabled: true,
      targets: [],
      setEnabled: (enabled) => set({ enabled: enabled === true }),
      setTargets: (targets) => set({ targets: normalizeTargets(targets) }),
      addTarget: (target) => {
        const clean = normalizeTargets([...get().targets, target]);
        set({ targets: clean });
      },
      removeTarget: (index) => set({ targets: get().targets.filter((_, i) => i !== index) }),
      moveTarget: (index, delta) => {
        const list = [...get().targets];
        const to = index + delta;
        if (index < 0 || index >= list.length || to < 0 || to >= list.length) return;
        [list[index], list[to]] = [list[to], list[index]];
        set({ targets: list });
      },
    }),
    { name: 'atlas-provider-fallback', storage: createJSONStorage(() => AsyncStorage) },
  ),
);

/** The backup servers to try after the active one, or none when backups are off. */
export function enabledFallbackTargets(): FallbackTarget[] {
  const state = useProviderFallbackStore.getState();
  return state.enabled ? normalizeTargets(state.targets) : [];
}

/**
 * Runs one request with key rotation and server fallback.
 *
 * For each server in order (the active one first, then the backups): try each usable key. A key-rotating failure
 * (rejected key, rate limit, quota) moves to the next usable key of the same server. Any other fallback-worthy
 * failure moves to the next server. The last error is thrown when every attempt fails.
 */
interface WalkState { attempts: number; failed: boolean; lastError: unknown }
interface TargetPosition { target: FallbackTarget; isFallback: boolean; now: () => number }

/** Tries one server with its usable keys. Returns null when the walk should move to the next server. */
async function tryTarget<T>(options: FallbackOptions<T>, at: TargetPosition, state: WalkState): Promise<FallbackOutcome<T> | null> {
  const pool = await getKeyPool(at.target.serverId);
  const keyed = pool.keys.length > 0;
  let tries = 0;
  for (;;) {
    const picked = keyed ? pickUsableKey(pool, at.now()) : null;
    if (keyed && !picked) return null;
    if (!keyed && tries > 0) return null;
    tries++;
    state.attempts++;
    try {
      const result = await options.run({ target: at.target, key: picked?.key, keyIndex: picked?.index, isFallback: at.isFallback });
      if (picked) saveKeyPool(recordKeySuccess(pool, picked.index, at.now()));
      return { result, target: at.target, isFallback: at.isFallback, attempts: state.attempts };
    } catch (error) {
      const kind = classifyProviderError(error);
      if (picked) {
        const next = recordKeyFailure(pool, picked.index, { kind, now: at.now() });
        pool.health = next.health;
        saveKeyPool(next);
      }
      state.lastError = error;
      state.failed = true;
      options.onFailedAttempt?.({ target: at.target, keyIndex: picked?.index, kind, error });
      // Words already on screen, an abort, a vanished provider or an unknown error end the walk at once.
      if (options.hasOutput?.() === true || !isFallbackWorthy(kind)) throw error;
      // A rejected, rate-limited or spent key: try another key of the same server before moving on.
      if (!(picked && rotatesKey(kind) && pickUsableKey(pool, at.now()))) return null;
    }
  }
}

/** Runs one request with key rotation and server fallback. Returns the attempt count and which server answered. */
export async function runWithFallback<T>(options: FallbackOptions<T>): Promise<FallbackOutcome<T>> {
  const now = options.now ?? Date.now;
  const primary = options.primary;
  const extras = (options.fallbacks ?? []).filter((t) => t.serverId !== primary.serverId || t.modelId !== primary.modelId);
  const targets = [primary, ...extras];
  const state: WalkState = { attempts: 0, failed: false, lastError: undefined };
  for (let position = 0; position < targets.length; position++) {
    const outcome = await tryTarget(options, { target: targets[position], isFallback: position > 0, now }, state);
    if (outcome) return outcome;
  }
  if (state.failed) throw state.lastError;
  throw new Error('No usable API key is left for this server. Add a new key, or wait for the cooldown to end.');
}

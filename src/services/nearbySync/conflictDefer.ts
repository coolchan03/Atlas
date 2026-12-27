/**
 * Deferred sync conflicts: a person can put one conflict aside for later without choosing or deleting anything.
 * Deferred keys are kept on this device only and never travel with sync.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ConflictKind } from './conflicts';

const STORAGE_KEY = 'atlas-sync-conflict-deferred-v1';
const MAX_DEFERRED = 500;
const KEY_PATTERN = /^(?:item:(?:chat|project|agent)|store):[\w.@:-]{1,200}$/;

export interface DeferredConflict { key: string; deferredAt: number }

export const itemConflictKey = (kind: ConflictKind, id: string): string => `item:${kind}:${id}`;
export const storeConflictKey = (id: string): string => `store:${id}`;

function parseDeferred(raw: string | null): DeferredConflict[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((entry): entry is DeferredConflict => {
      if (!entry || typeof entry !== 'object') return false;
      const row = entry as Record<string, unknown>;
      return typeof row.key === 'string' && KEY_PATTERN.test(row.key) &&
        typeof row.deferredAt === 'number' && Number.isFinite(row.deferredAt) && row.deferredAt > 0;
    });
  } catch {
    return [];
  }
}

async function read(): Promise<DeferredConflict[]> {
  try { return parseDeferred(await AsyncStorage.getItem(STORAGE_KEY)); } catch { return []; }
}

async function write(entries: DeferredConflict[]): Promise<void> {
  try { await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(entries.slice(0, MAX_DEFERRED))); } catch { /* keep the app usable */ }
}

/** Deferred conflicts, newest first. Damaged entries are dropped. */
export async function listDeferredConflicts(): Promise<DeferredConflict[]> {
  const entries = await read();
  return [...entries].sort((a, b) => b.deferredAt - a.deferredAt);
}

/** Puts one conflict aside for later. Calling it again keeps the newest time. */
export async function deferConflict(key: string, now = Date.now()): Promise<void> {
  if (!KEY_PATTERN.test(key)) return;
  const entries = await read();
  await write([{ key, deferredAt: now }, ...entries.filter((entry) => entry.key !== key)]);
}

/** Brings one deferred conflict back into the active list. */
export async function undeferConflict(key: string): Promise<void> {
  const entries = await read();
  const next = entries.filter((entry) => entry.key !== key);
  if (next.length !== entries.length) await write(next);
}

/** Forgets all deferred choices (test helper and full reset). */
export async function clearDeferredConflicts(): Promise<void> {
  try { await AsyncStorage.removeItem(STORAGE_KEY); } catch { /* already gone */ }
}

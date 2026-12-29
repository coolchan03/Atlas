/**
 * Free up space planning: merge rebuildable caches and stored items into one list, largest first.
 * Only rebuildable caches are ticked by default. Personal items are never offered, and an item in use
 * is left out with a note. Pure so the safety rules are tested without device storage.
 */
import type { CacheItem } from '../services/cacheCleanup';
import { whatToTry } from '../utils/whatToTry';
import type { StorageGroup } from './storageGroups';

export interface FreeUpItem {
  id: string;
  name: string;
  bytes: number;
  /** What happens after removal, or what stops working: shown in the list and in the confirmation. */
  note: string;
  selectedByDefault: boolean;
  source: 'cache' | 'storage';
  cache?: CacheItem;
  removeStorage?: () => Promise<void>;
}

export interface FreeUpPlan {
  /** Selectable items, largest first. */
  items: FreeUpItem[];
  /** Bytes ticked by default (only proven-safe caches). */
  preselectBytes: number;
  /** Names of items left out because they are in use. */
  blocked: string[];
  /** Count of personal items left out (recordings, cloned voice samples). */
  personalCount: number;
}

export function planFreeUpSpace(caches: CacheItem[], groups: StorageGroup[]): FreeUpPlan {
  const items: FreeUpItem[] = [];
  const blocked: string[] = [];
  let personalCount = 0;

  for (const cache of caches) {
    if (cache.bytes <= 0) continue;
    items.push({
      id: `cache:${cache.id}`,
      name: cache.label,
      bytes: cache.bytes,
      note: cache.note ? `${cache.rebuild} ${cache.note}` : cache.rebuild,
      selectedByDefault: cache.safeByDefault,
      source: 'cache',
      cache,
    });
  }

  for (const group of groups) {
    for (const item of group.items) {
      if (item.category === 'personal') { personalCount += 1; continue; }
      if (item.inUse) { blocked.push(item.name); continue; }
      if (item.bytes <= 0) continue;
      items.push({
        id: `storage:${group.id}:${item.id}`,
        name: item.name,
        bytes: item.bytes,
        note: item.warning ?? 'It has to be downloaded again to use it.',
        selectedByDefault: false,
        source: 'storage',
        removeStorage: item.remove,
      });
    }
  }

  items.sort((a, b) => b.bytes - a.bytes || a.name.localeCompare(b.name));
  return {
    items,
    preselectBytes: items.reduce((sum, item) => sum + (item.selectedByDefault ? item.bytes : 0), 0),
    blocked: [...new Set(blocked)],
    personalCount,
  };
}

export interface FreeUpDeps {
  clearCaches: (items: CacheItem[]) => Promise<number>;
  rescanCaches: () => Promise<CacheItem[]>;
}

export interface FreeUpFailure { name: string; reason: string }
export interface FreeUpResult { freedBytes: number; failed: FreeUpFailure[] }

function shortReason(error: unknown): string {
  const line = whatToTry(error).split('\n')[0] ?? '';
  return line || 'Unknown error';
}

/** Remove the chosen items. A failed item is reported by name and stays where it is (never silent). */
export async function executeFreeUpSpace(selected: FreeUpItem[], deps: FreeUpDeps): Promise<FreeUpResult> {
  let freedBytes = 0;
  const failed: FreeUpFailure[] = [];
  const seenFailures = new Set<string>();
  const fail = (name: string, reason: string) => {
    if (seenFailures.has(name)) return;
    seenFailures.add(name);
    failed.push({ name, reason });
  };

  const cacheItems = selected.flatMap((item) => (item.cache ? [item.cache] : []));
  if (cacheItems.length > 0) {
    try {
      freedBytes += await deps.clearCaches(cacheItems);
    } catch (error) {
      for (const item of cacheItems) fail(item.label, shortReason(error));
    }
    // clearCaches skips an item it cannot remove; a rescan shows which ones are still there.
    try {
      const remaining = new Set((await deps.rescanCaches()).map((item) => item.id));
      for (const item of cacheItems) {
        if (remaining.has(item.id)) {
          fail(item.label, 'It is still on this device. A job may be using it. Close other work, then try again.');
        }
      }
    } catch {
      // The next full scan shows what is left; keep the freed total reported by clearCaches.
    }
  }

  for (const item of selected) {
    if (item.source !== 'storage' || !item.removeStorage) continue;
    try {
      await item.removeStorage();
      freedBytes += item.bytes;
    } catch (error) {
      fail(item.name, shortReason(error));
    }
  }

  return { freedBytes, failed };
}

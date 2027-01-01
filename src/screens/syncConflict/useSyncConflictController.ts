/** State and actions for the Sync Conflict Resolution screen. All data stays in the existing nearby-sync stores. */
import { useCallback, useEffect, useState } from 'react';
import { Alert } from 'react-native';
import {
  dismissAllStoreConflictsRecorded, dismissStoreConflictRecorded, listItemConflicts, listStoreConflicts,
  resolveAllItemConflictsRecorded, resolveItemConflictRecorded, restoreAllStoreConflictsRecorded,
  restoreStoreConflictRecorded, type ConflictChoice, type ItemConflict, type StoreConflict,
} from '../../services/nearbySync/conflicts';
import { listResolutionReceipts, type ResolutionReceipt } from '../../services/nearbySync/conflictReceipts';
import {
  confirmationFor, requiresConfirmation, type ConfirmationCopy, type ResolutionAction,
} from '../../services/nearbySync/conflictConfirmation';
import {
  compareItemConflict, compareStoreConflict, type ConflictComparison, type StoreComparison,
} from '../../services/nearbySync/conflictDetails';
import { resolveItemConflictMerged } from '../../services/nearbySync/conflictWorkspace';
import {
  deferConflict, itemConflictKey, listDeferredConflicts, storeConflictKey, undeferConflict,
} from '../../services/nearbySync/conflictDefer';

export interface BulkPreview { scope: 'items' | 'stores'; action: ResolutionAction }

export const itemKey = (conflict: ItemConflict): string => itemConflictKey(conflict.kind, conflict.id);
export const storeKey = (store: StoreConflict): string => storeConflictKey(store.id);

const presentDeferred = (entries: Array<{ key: string }>, present: Set<string>): Set<string> =>
  new Set(entries.map((entry) => entry.key).filter((key) => present.has(key)));

/** Asks a plain yes/no question before an irreversible conflict choice. */
export function confirmThen(copy: ConfirmationCopy, action: () => void): void {
  Alert.alert(copy.title, copy.message, [
    { text: 'Cancel', style: 'cancel' },
    { text: copy.confirmText, style: copy.destructive ? 'destructive' : 'default', onPress: action },
  ]);
}

async function readConflictData(): Promise<{
  items: ItemConflict[]; stores: StoreConflict[]; receipts: ResolutionReceipt[]; deferred: Set<string>; presentCount: number;
}> {
  const items = listItemConflicts();
  const stores = await listStoreConflicts();
  const receipts = await listResolutionReceipts();
  const deferredEntries = await listDeferredConflicts();
  const present = new Set([...items.map(itemKey), ...stores.map(storeKey)]);
  return { items, stores, receipts, deferred: presentDeferred(deferredEntries, present), presentCount: present.size };
}

export function useConflictData(report: (count: number) => void) {
  const [items, setItems] = useState<ItemConflict[]>([]);
  const [stores, setStores] = useState<StoreConflict[]>([]);
  const [receipts, setReceipts] = useState<ResolutionReceipt[]>([]);
  const [deferred, setDeferred] = useState<Set<string>>(new Set());
  const [showDeferred, setShowDeferred] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [comparison, setComparison] = useState<ConflictComparison | null>(null);
  const [storeView, setStoreView] = useState<StoreComparison | null>(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const next = await readConflictData();
    setItems(next.items);
    setStores(next.stores);
    setReceipts(next.receipts);
    setDeferred(next.deferred);
    report(next.presentCount - next.deferred.size);
  }, [report]);

  useEffect(() => {
    load().catch((error) => setNotice(String((error as Error)?.message ?? error)));
  }, [load]);

  const activeItems = items.filter((item) => showDeferred || !deferred.has(itemKey(item)));
  const activeStores = stores.filter((store) => showDeferred || !deferred.has(storeKey(store)));
  const deferredCount = items.filter((item) => deferred.has(itemKey(item))).length +
    stores.filter((store) => deferred.has(storeKey(store))).length;
  const activeCount = items.length + stores.length - deferredCount;

  useEffect(() => {
    if (selected) return;
    const firstItem = activeItems[0];
    const firstStore = activeStores[0];
    if (firstItem) setSelected(itemKey(firstItem));
    else if (firstStore) setSelected(storeKey(firstStore));
  }, [selected, activeItems, activeStores]);

  useEffect(() => {
    let cancelled = false;
    setNotice('');
    const item = selected ? items.find((entry) => itemKey(entry) === selected) : undefined;
    if (item) {
      setStoreView(null);
      try { setComparison(compareItemConflict(item)); } catch (error) { setComparison(null); setNotice(String((error as Error)?.message ?? error)); }
      return undefined;
    }
    setComparison(null);
    const store = selected ? stores.find((entry) => storeKey(entry) === selected) : undefined;
    if (!store) { setStoreView(null); return undefined; }
    void compareStoreConflict(store)
      .then((view) => { if (!cancelled) setStoreView(view); })
      .catch(() => { if (!cancelled) setStoreView(null); });
    return () => { cancelled = true; };
  }, [selected, items, stores]);

  const refresh = useCallback(async (work: () => Promise<unknown>): Promise<void> => {
    setBusy(true);
    try {
      await work();
      await load();
    } catch (error) {
      setNotice(String((error as Error)?.message ?? error));
    } finally {
      setBusy(false);
    }
  }, [load]);

  return {
    items, stores, receipts, deferred, showDeferred, setShowDeferred, selected, setSelected,
    comparison, storeView, notice, setNotice, busy, refresh, activeItems, activeStores, deferredCount, activeCount,
  };
}

export type ConflictData = ReturnType<typeof useConflictData>;

export function useConflictActions(
  data: ConflictData, preview: BulkPreview | null, setPreview: (preview: BulkPreview | null) => void,
) {
  const { refresh, setNotice } = data;
  const applyItem = (conflict: ItemConflict, choice: ConflictChoice): void => {
    void refresh(() => resolveItemConflictRecorded(conflict.kind, conflict.id, { choice }));
  };
  const chooseItem = (conflict: ItemConflict, choice: ConflictChoice): void => {
    if (!requiresConfirmation('single', choice)) { applyItem(conflict, choice); return; }
    confirmThen(confirmationFor({ scope: 'single', action: choice, label: conflict.label, hasOriginal: conflict.hasOriginal }),
      () => applyItem(conflict, choice));
  };
  const mergeItem = (conflict: ItemConflict): void => {
    void refresh(async () => {
      const result = await resolveItemConflictMerged(conflict.kind, conflict.id);
      if (!result.changed) setNotice(result.reason ?? 'These versions cannot be merged safely. Keep one version or keep both.');
    });
  };
  const deferOne = (key: string): void => { void refresh(() => deferConflict(key)); };
  const restoreStore = (conflict: StoreConflict): void => {
    confirmThen(confirmationFor({ scope: 'single', action: 'restore', label: conflict.name }),
      () => { void refresh(() => restoreStoreConflictRecorded(conflict.id)); });
  };
  const dismissStore = (conflict: StoreConflict): void => {
    confirmThen(confirmationFor({ scope: 'single', action: 'dismiss', label: conflict.name }),
      () => { void refresh(() => dismissStoreConflictRecorded(conflict.id)); });
  };
  const runBulk = (scope: BulkPreview['scope'], action: ResolutionAction): void => {
    void refresh(async () => {
      if (scope === 'stores') {
        if (action === 'restore') await restoreAllStoreConflictsRecorded();
        else if (action === 'dismiss') await dismissAllStoreConflictsRecorded();
      } else if (action === 'original' || action === 'fork' || action === 'both') {
        await resolveAllItemConflictsRecorded(action);
      }
      setPreview(null);
    });
  };
  const continueBulk = (): void => {
    if (!preview) return;
    confirmThen(confirmationFor({ scope: 'bulk', action: preview.action }), () => runBulk(preview.scope, preview.action));
  };
  const clearDeferred = (keys: string[]): void => {
    void refresh(() => Promise.all(keys.map((key) => undeferConflict(key))));
  };
  return { chooseItem, mergeItem, deferOne, restoreStore, dismissStore, continueBulk, clearDeferred, setPreview };
}

export type ConflictActions = ReturnType<typeof useConflictActions>;

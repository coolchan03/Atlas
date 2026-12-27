import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { AcceptanceKind, ReadinessReceipt, ReceiptStoreState } from './types';
import type { SkillReceiptRuntime } from '../skills/skillCapabilities';

/** Bound the receipt log without silently deleting evidence: newer receipts are added and the caller can export. */
export const MAX_ACCEPTANCE_RECEIPTS = 2000;

export const useAcceptanceStore = create<ReceiptStoreState>()(persist((set, get) => ({
  receipts: [],
  record: (receipt) => set((state) => ({ receipts: [...state.receipts, receipt].slice(-MAX_ACCEPTANCE_RECEIPTS) })),
  clear: () => set({ receipts: [] }),
  exportReceipts: () => JSON.stringify({
    schema: 'atlas-acceptance-receipts', version: 1, exportedAt: new Date().toISOString(), receipts: get().receipts,
  }, null, 2),
  latestFor: (kind, targetId) => {
    const list = get().receipts;
    for (let i = list.length - 1; i >= 0; i -= 1) {
      if (list[i].kind === kind && list[i].targetId === targetId) return list[i];
    }
    return undefined;
  },
}), {
  name: 'atlas-acceptance-receipts', version: 1, storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({ receipts: s.receipts }),
}));

/** Converts acceptance receipts into the skill runtime receipt map used by skill health. */
export function skillReceiptMap(receipts: readonly ReadinessReceipt[]): Record<string, SkillReceiptRuntime> {
  const out: Record<string, SkillReceiptRuntime> = {};
  for (const receipt of receipts) {
    if (receipt.kind !== 'skill') continue;
    if (receipt.status === 'pass') {
      out[receipt.targetId] = { status: 'pass', at: receipt.finishedAt, reference: receipt.id, detail: receipt.postcondition.detail };
    } else if (receipt.status === 'fail') {
      out[receipt.targetId] = { status: 'fail', at: receipt.finishedAt, reference: receipt.id, detail: receipt.error || receipt.postcondition.detail };
    } else if (receipt.status === 'blocked' && !out[receipt.targetId]) {
      out[receipt.targetId] = { status: 'not-run', at: receipt.finishedAt, reference: receipt.id, detail: receipt.error };
    }
  }
  return out;
}

/** Selects the latest receipt for an item from a receipt list. */
export function latestReceipt(receipts: readonly ReadinessReceipt[], kind: AcceptanceKind, targetId: string): ReadinessReceipt | undefined {
  for (let i = receipts.length - 1; i >= 0; i -= 1) {
    const item = receipts[i];
    if (item.kind === kind && item.targetId === targetId) return item;
  }
  return undefined;
}

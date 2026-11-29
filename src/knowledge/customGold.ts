/**
 * Test cases from the person's own decisions. When someone approves or rejects a finding in the library, that decision (with the passage
 * of the original it rests on) becomes a case the reviewer is scored on, so the score reflects their material and their standards, not only
 * the built-in cases. A person's approval means "this finding is supported by its source"; a rejection means "it should not be approved",
 * which is scored as "send to a person or reject". At most twenty are kept (the newest).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { rawPassagesFor } from './caseSummary';
import { getFinding } from './cycles';
import type { GoldCase } from './goldTypes';
import { quoteIsOnThePage } from './quote';

const KEEP = 20;
interface State { cases: GoldCase[]; add: (c: GoldCase) => void; clear: () => void }

export const useCustomGold = create<State>()(persist((set) => ({
  cases: [],
  add: (c) => set((s) => ({ cases: [...s.cases.filter((x) => x.id !== c.id), c].slice(-KEEP) })),
  clear: () => set({ cases: [] }),
}), { name: 'atlas-custom-gold', storage: createJSONStorage(() => AsyncStorage), partialize: (s) => ({ cases: s.cases }) }));

const WINDOW = 2500;
/**
 * Turns a person's approval or rejection of a finding into a test case: the finding, its quote, and the stretch of the original around the
 * quote. Nothing is added when the original is not on the phone or the finding has no quote that is really in it.
 */
export async function recordDecisionCase(recordId: string, decision: 'approved' | 'rejected'): Promise<void> {
  const f = await getFinding(recordId);
  const e = f?.evidence[0];
  if (!f || !e?.quote) return;
  const passage = (await rawPassagesFor(e)).find((p) => quoteIsOnThePage(e.quote!, p.text));
  if (!passage) return;
  const at = Math.max(0, passage.text.toLowerCase().indexOf(e.quote.toLowerCase().slice(0, 30)) - Math.floor(WINDOW / 2));
  useCustomGold.getState().add({
    id: `mine-${recordId}`, why: decision === 'approved' ? 'you approved this finding' : 'you rejected this finding',
    expected: decision === 'approved' ? 'approve' : 'review', original: passage.text.slice(at, at + WINDOW), finding: f.finding, quote: e.quote,
  });
}

/**
 * Mini-apps built overnight, kept so the morning briefing can say what is ready and the briefing screen can open each page.
 * Only the name, where the page was saved, and whether it passed its checks are kept, never the page itself.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Source } from '../study/store';

export interface MiniAppResult { name: string; path: string; passed: boolean; at: number }

const KEEP = 20;
/** How far back the briefing looks: a night's work. */
export const RECENT_MS = 20 * 60 * 60 * 1000;

/** What a finished build said, read into a result. Null when the reply names no saved page (nothing was written). */
export function readBuildNote(name: string, note: string, at: number): MiniAppResult | null {
  const path = /Path: (.+)$/m.exec(note)?.[1]?.trim();
  if (!path) return null;
  return { name: name || 'mini-app', path, passed: !/still has problems/.test(note), at };
}

interface ResultStore {
  results: MiniAppResult[];
  add: (r: MiniAppResult) => void;
}

export const useMiniAppResults = create<ResultStore>()(persist((set) => ({
  results: [],
  add: (r) => set((s) => ({ results: [r, ...s.results.filter((x) => x.path !== r.path)].slice(0, KEEP) })),
}), { name: 'atlas-miniapp-results', version: 1, storage: createJSONStorage(() => AsyncStorage) }));

export const recentResults = (results: MiniAppResult[], now = Date.now()): MiniAppResult[] =>
  results.filter((r) => now - r.at <= RECENT_MS);

/** Saves what an overnight build made. A note with no saved page is ignored. */
export function recordBuild(name: string, note: string, now = Date.now()): void {
  const r = readBuildNote(name, note, now);
  if (r) useMiniAppResults.getState().add(r);
}

/** One briefing item for last night's mini-apps, or none. The briefing reads it out with the news. */
export function briefingItems(firstN: number, now = Date.now()): Array<{ topic: string; sources: Source[]; always: boolean }> {
  const recent = recentResults(useMiniAppResults.getState().results, now);
  if (!recent.length) return [];
  const text = recent.map((r) => `${r.name}: ${r.passed ? 'built and passed its checks' : 'built, but its checks still found problems'}. It is on the briefing screen to open.`).join(' ');
  return [{ topic: 'Mini-apps built overnight', sources: [{ n: firstN, doc: 'Overnight work', part: 1, text }], always: true }];
}

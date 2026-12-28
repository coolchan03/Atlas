/**
 * Pending browser imports survive an app restart: tapping "Open download in browser" records
 * what file to expect, and the queue or the model page offers "Import downloaded file" again
 * after relaunch. A pending row is not a success — it clears only after a validated import.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { pendingFromSource, type DownloadSourceInfo, type PendingBrowserImport, type SourceModelType, type SourceRole } from './browserDownload';

export const PENDING_BROWSER_IMPORTS_KEY = 'atlas-pending-browser-imports';
const MAX_PENDING = 12;
const MODEL_TYPES: readonly SourceModelType[] = ['text', 'image', 'tts', 'stt'];
const ROLES: readonly SourceRole[] = ['main', 'shard', 'vision', 'encoder', 'decoder', 'support'];

function textOf(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function numberOf(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? value as T : fallback;
}

function sanitizeOne(raw: unknown): PendingBrowserImport | null {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as Record<string, unknown>;
  const key = textOf(row.key);
  const fileName = textOf(row.fileName);
  if (!key || !fileName) return null;
  return {
    key,
    modelId: textOf(row.modelId),
    modelType: oneOf(row.modelType, MODEL_TYPES, 'text'),
    fileName,
    publisher: textOf(row.publisher),
    host: textOf(row.host),
    revision: textOf(row.revision, 'main') || 'main',
    sizeBytes: Math.max(0, numberOf(row.sizeBytes)),
    sha256: typeof row.sha256 === 'string' ? row.sha256 : undefined,
    downloadUrl: textOf(row.downloadUrl),
    pageUrl: textOf(row.pageUrl),
    sourceUrl: textOf(row.sourceUrl),
    gated: row.gated === true,
    role: oneOf(row.role, ROLES, 'main'),
    createdAt: numberOf(row.createdAt, Date.now()),
  };
}

export function sanitizePendingImports(raw: unknown): PendingBrowserImport[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const clean: PendingBrowserImport[] = [];
  for (const item of raw) {
    const row = sanitizeOne(item);
    if (!row || seen.has(row.key)) continue;
    seen.add(row.key);
    clean.push(row);
    if (clean.length >= MAX_PENDING) break;
  }
  return clean;
}

interface PendingBrowserImportsState {
  items: PendingBrowserImport[];
  add: (item: PendingBrowserImport) => void;
  remove: (key: string) => void;
  clear: () => void;
}

export const usePendingBrowserImports = create<PendingBrowserImportsState>()(
  persist(
    (set) => ({
      items: [],
      add: (item) => set((state) => {
        const rest = state.items.filter((existing) => existing.key !== item.key);
        return { items: [item, ...rest].slice(0, MAX_PENDING) };
      }),
      remove: (key) => set((state) => ({ items: state.items.filter((existing) => existing.key !== key) })),
      clear: () => set({ items: [] }),
    }),
    {
      name: PENDING_BROWSER_IMPORTS_KEY,
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({ items: state.items }),
      merge: (persisted, current) => ({
        ...current,
        items: sanitizePendingImports((persisted as { items?: unknown } | undefined)?.items),
      }),
    },
  ),
);

/** Records what file the browser is about to download. Calling it twice keeps one row. */
export function rememberPendingBrowserImport(source: DownloadSourceInfo, now = Date.now()): PendingBrowserImport {
  const pending = pendingFromSource(source, now);
  usePendingBrowserImports.getState().add(pending);
  return pending;
}

export function forgetPendingBrowserImport(key: string): void {
  usePendingBrowserImports.getState().remove(key);
}

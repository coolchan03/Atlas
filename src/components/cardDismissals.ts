/**
 * Persistent dismissal for noncritical chat cards (S2-03). A card is remembered by the fingerprint of the issue it
 * showed, so it stays hidden after a restart until the underlying issue changes. Data-loss warnings are never
 * remembered and show again the next time they happen.
 */
import { useEffect, useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

export const CARD_DISMISSALS_STORAGE_KEY = 'atlas-dismissed-cards';
const STORAGE_KEY = CARD_DISMISSALS_STORAGE_KEY;

let dismissedMap: Record<string, string> = {};
let snapshot: Record<string, string> = {};
let loaded = false;
let loading: Promise<void> | null = null;
let generation = 0;
const listeners = new Set<() => void>();

function emit(): void {
  snapshot = { ...dismissedMap };
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function ensureLoaded(): Promise<void> {
  if (loaded) return Promise.resolve();
  if (!loading) {
    const started = generation;
    loading = AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (started !== generation || !raw) return;
        try {
          const parsed = JSON.parse(raw) as unknown;
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            dismissedMap = { ...(parsed as Record<string, string>), ...dismissedMap };
          }
        } catch { /* a damaged cache is ignored; cards simply show again */ }
      })
      .catch(() => undefined)
      .then(() => {
        if (started !== generation) return;
        loaded = true;
        loading = null;
        emit();
      });
  }
  return loading;
}

/** A stable string for one issue. Same inputs make the same fingerprint; a changed issue makes a new one. */
export function issueFingerprint(...parts: Array<string | number | boolean | null | undefined>): string {
  return parts.map((part) => (part == null ? '' : String(part))).join('|');
}

/** True for a warning that protects data. Such a card must never stay hidden across restarts. */
export function isDataLossWarning(text: string): boolean {
  return /\b(data loss|lost|permanently|can(?:not|'t) be undone|not saved|overwrit|corrupt|erase|delete)\w*\b/i.test(text);
}

export function dismissCardIssue(cardKey: string, fingerprint: string): void {
  if (!cardKey || !fingerprint) return;
  // Hide at once; the saved copy follows when the stored dismissals finish loading.
  dismissedMap = { ...dismissedMap, [cardKey]: fingerprint };
  emit();
  void ensureLoaded().then(async () => {
    try {
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(dismissedMap));
    } catch { /* the card still stays hidden for this session */ }
  });
}

/** Returns whether this issue was dismissed before, plus the handler for the dismiss button. */
export function useCardDismissed(cardKey: string, fingerprint: string): { dismissed: boolean; dismiss: () => void } {
  const current = useSyncExternalStore(subscribe, () => snapshot, () => snapshot);
  useEffect(() => { void ensureLoaded(); }, []);
  const dismissed = !!fingerprint && current[cardKey] === fingerprint;
  return {
    dismissed,
    dismiss: () => dismissCardIssue(cardKey, fingerprint),
  };
}

/** Test helper. `keepStorage` clears only memory, to simulate a fresh app launch with the same saved dismissals. */
export async function resetCardDismissalsForTests(options: { keepStorage?: boolean } = {}): Promise<void> {
  generation += 1;
  dismissedMap = {};
  loaded = false;
  loading = null;
  emit();
  if (!options.keepStorage) {
    try { await AsyncStorage.removeItem(STORAGE_KEY); } catch { /* nothing to clear */ }
  }
}

/**
 * Unsaved journal drafts, kept per calendar day so switching dates (or closing the app) does not lose writing.
 * Pure day arithmetic is separate from storage so it is tested without a device.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

export interface JournalDraft { text: string; mood: number | null }

const DRAFTS_KEY = 'atlas-journal-drafts';

/** Moves a YYYY-MM-DD day by a number of days, in UTC so the result never depends on the phone's time zone. */
export function shiftDay(day: string, delta: number): string {
  const [year, month, date] = day.split('-').map(Number);
  const moved = new Date(Date.UTC(year, month - 1, date + delta));
  return `${moved.getUTCFullYear()}-${String(moved.getUTCMonth() + 1).padStart(2, '0')}-${String(moved.getUTCDate()).padStart(2, '0')}`;
}

/** True when a draft has something different from the saved page (or is missing). */
export function draftDiffers(draft: JournalDraft | undefined, saved: JournalDraft | undefined): boolean {
  if (!draft) return false;
  return draft.text !== (saved?.text ?? '') || draft.mood !== (saved?.mood ?? null);
}

function cleanDrafts(value: unknown): Record<string, JournalDraft> {
  const out: Record<string, JournalDraft> = {};
  if (!value || typeof value !== 'object') return out;
  for (const [day, raw] of Object.entries(value as Record<string, unknown>)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !raw || typeof raw !== 'object') continue;
    const text = (raw as { text?: unknown }).text;
    const mood = (raw as { mood?: unknown }).mood;
    if (typeof text !== 'string') continue;
    out[day] = { text, mood: typeof mood === 'number' && Number.isFinite(mood) ? mood : null };
  }
  return out;
}

/** Reads all saved drafts. A broken record is ignored instead of blocking the journal. */
export async function loadJournalDrafts(): Promise<Record<string, JournalDraft>> {
  try {
    const raw = await AsyncStorage.getItem(DRAFTS_KEY);
    return cleanDrafts(raw ? JSON.parse(raw) : {});
  } catch {
    return {};
  }
}

/** Saves the whole draft map. Failures are left to the caller to ignore; the text stays on screen. */
export async function saveJournalDrafts(drafts: Record<string, JournalDraft>): Promise<void> {
  await AsyncStorage.setItem(DRAFTS_KEY, JSON.stringify(cleanDrafts(drafts)));
}

/** Removes every saved draft (used when the person clears the journal in a test or a reset). */
export async function clearJournalDrafts(): Promise<void> {
  await AsyncStorage.removeItem(DRAFTS_KEY);
}

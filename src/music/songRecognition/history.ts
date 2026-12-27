/** Recognition history for offline song matching: capped, validated and stored only on this device. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { RecognitionHistoryEntry } from './types';

export const SONG_HISTORY_KEY = 'atlas-song-recognition-history-v1';
export const MAX_HISTORY_ENTRIES = 50;

function isText(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 200;
}

export function isValidHistoryEntry(value: unknown): value is RecognitionHistoryEntry {
  if (typeof value !== 'object' || value === null) return false;
  const entry = value as Record<string, unknown>;
  if (!isText(entry.id) || !isText(entry.songId) || !isText(entry.title) || !isText(entry.artist)) return false;
  if (!isText(entry.catalogId) || !isText(entry.catalogVersion)) return false;
  if (entry.album !== undefined && !isText(entry.album)) return false;
  if (typeof entry.confidence !== 'number' || !Number.isFinite(entry.confidence) || entry.confidence < 0 || entry.confidence > 1) return false;
  return typeof entry.matchedAt === 'number' && Number.isFinite(entry.matchedAt) && entry.matchedAt > 0;
}

function normalize(entries: unknown): RecognitionHistoryEntry[] {
  if (!Array.isArray(entries)) return [];
  return entries.filter(isValidHistoryEntry).sort((a, b) => b.matchedAt - a.matchedAt).slice(0, MAX_HISTORY_ENTRIES);
}

/** Loads saved history. Malformed storage or bad rows are dropped, never trusted. */
export async function loadSongHistory(): Promise<RecognitionHistoryEntry[]> {
  try {
    const raw = await AsyncStorage.getItem(SONG_HISTORY_KEY);
    if (!raw) return [];
    return normalize(JSON.parse(raw) as unknown);
  } catch {
    return [];
  }
}

export async function saveSongHistory(entries: RecognitionHistoryEntry[]): Promise<void> {
  try { await AsyncStorage.setItem(SONG_HISTORY_KEY, JSON.stringify(normalize(entries))); } catch { /* history is best effort */ }
}

/** Adds a match to the front of history, caps the list and saves it. */
export async function addSongHistoryEntry(entry: RecognitionHistoryEntry): Promise<RecognitionHistoryEntry[]> {
  const current = await loadSongHistory();
  const next = normalize([entry, ...current]);
  await saveSongHistory(next);
  return next;
}

export async function clearSongHistory(): Promise<void> {
  try { await AsyncStorage.removeItem(SONG_HISTORY_KEY); } catch { /* nothing stored */ }
}

/**
 * Crash-safe storage for very long pasted text held outside the composer (the "Pasted text" chip).
 * The text is split into bounded chunks, each saved as its own AsyncStorage entry, so a single
 * 1,000,000-character paste never becomes one oversized storage row. A manifest holds the chunk
 * count and time; chunks older than a day are discarded like ordinary drafts.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { MAX_TOTAL_CHARS } from '../services/longMessage';

export const LONG_PASTE_CHUNK_CHARS = 200_000;
export const LONG_PASTE_MAX_CHUNKS = Math.ceil(MAX_TOTAL_CHARS / LONG_PASTE_CHUNK_CHARS);
export const LONG_PASTE_TTL_MS = 24 * 60 * 60 * 1000;
export const LONG_PASTE_PREFIX = 'atlas-long-paste:';

interface HeldManifest { chunks: number; at: number }

/** Splits held text into storage chunks. Pure, so chunk boundaries are tested without storage. */
export function splitHeldText(text: string, size = LONG_PASTE_CHUNK_CHARS): string[] {
  if (!text) return [];
  const out: string[] = [];
  for (let start = 0; start < text.length && out.length < LONG_PASTE_MAX_CHUNKS; start += size) {
    out.push(text.slice(start, start + size));
  }
  return out;
}

/** Storage key for one chat's held long paste. The draft key is encoded so any chat id is safe. */
export const longPasteKey = (draftKey: string): string => `${LONG_PASTE_PREFIX}${encodeURIComponent(draftKey)}`;
const chunkKey = (manifestKey: string, index: number): string => `${manifestKey}#${index}`;

function parseManifest(raw: string | null): HeldManifest | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<HeldManifest>;
    if (!Number.isInteger(value.chunks) || (value.chunks as number) < 1 || (value.chunks as number) > LONG_PASTE_MAX_CHUNKS) return null;
    if (typeof value.at !== 'number' || !Number.isFinite(value.at)) return null;
    return { chunks: value.chunks as number, at: value.at };
  } catch {
    return null;
  }
}

/** Saves held text in chunks and removes leftover chunks from an earlier, longer paste. */
export async function saveHeldPaste(draftKey: string, text: string, now = Date.now()): Promise<void> {
  if (!draftKey) return;
  if (!text) { await clearHeldPaste(draftKey); return; }
  const key = longPasteKey(draftKey);
  const old = parseManifest(await AsyncStorage.getItem(key).catch(() => null));
  const chunks = splitHeldText(text.slice(0, MAX_TOTAL_CHARS));
  if (chunks.length === 0) { await clearHeldPaste(draftKey); return; }
  await AsyncStorage.multiSet([
    [key, JSON.stringify({ chunks: chunks.length, at: now } satisfies HeldManifest)],
    ...chunks.map((chunk, index): [string, string] => [chunkKey(key, index), chunk]),
  ]);
  const stale: string[] = [];
  for (let index = chunks.length; index < (old?.chunks ?? 0); index += 1) stale.push(chunkKey(key, index));
  if (stale.length) await AsyncStorage.multiRemove(stale);
}

/** Reads held text for a chat. Returns '' when missing, damaged or older than a day. */
export async function loadHeldPaste(draftKey: string, now = Date.now()): Promise<string> {
  if (!draftKey) return '';
  const key = longPasteKey(draftKey);
  const manifest = parseManifest(await AsyncStorage.getItem(key).catch(() => null));
  if (!manifest) return '';
  if (now - manifest.at > LONG_PASTE_TTL_MS) { await clearHeldPaste(draftKey); return ''; }
  const keys = Array.from({ length: manifest.chunks }, (_, index) => chunkKey(key, index));
  const rows = await AsyncStorage.multiGet(keys).catch(() => []);
  const byKey = new Map(rows.map(([rowKey, value]) => [rowKey, value]));
  const text = keys.map((rowKey) => byKey.get(rowKey) ?? '').join('');
  if (!text || keys.some((rowKey) => byKey.get(rowKey) == null) || text.length > MAX_TOTAL_CHARS) return '';
  return text;
}

/** Removes the manifest and every possible chunk key for one chat. */
export async function clearHeldPaste(draftKey: string): Promise<void> {
  if (!draftKey) return;
  const key = longPasteKey(draftKey);
  await AsyncStorage.multiRemove([key, ...Array.from({ length: LONG_PASTE_MAX_CHUNKS }, (_, index) => chunkKey(key, index))]).catch(() => undefined);
}

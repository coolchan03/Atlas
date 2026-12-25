/**
 * Resolution markers that travel with nearby sync. When a person chooses a version of a conflicted chat, project or
 * agent, the chosen item gets a fresh time and its id is recorded here. The paired phone drops its older copy of
 * that id before merging, so it accepts the chosen version instead of keeping the old one as a new conflict.
 * Markers are small: item id to the time the choice was made. They carry no titles or message text.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { SyncKind } from './tombstones';

const KEY = 'atlas-sync-resolutions-v1';
const KINDS: SyncKind[] = ['projects', 'conversations', 'agents', 'recordings'];
const MAX_MARKERS_PER_KIND = 5000;
const GOOD_ID = /^[a-zA-Z0-9_.-]{1,160}$/;

export type ResolutionLedger = Record<SyncKind, Record<string, number>>;

export const emptyResolutions = (): ResolutionLedger => ({ projects: {}, conversations: {}, agents: {}, recordings: {} });

function trimMarkers(markers: Record<string, number>): Record<string, number> {
  const rows = Object.entries(markers);
  if (rows.length <= MAX_MARKERS_PER_KIND) return markers;
  rows.sort((a, b) => b[1] - a[1]);
  return Object.fromEntries(rows.slice(0, MAX_MARKERS_PER_KIND));
}

/** Accepts a saved or received marker ledger. Missing fields become empty; damaged entries throw. */
export function validateResolutions(value: unknown): ResolutionLedger {
  if (value === undefined) return emptyResolutions();
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid sync resolution ledger');
  const raw = value as Record<string, unknown>;
  const result = emptyResolutions();
  for (const kind of KINDS) {
    const part = raw[kind];
    if (part === undefined) continue;
    if (!part || typeof part !== 'object' || Array.isArray(part)) throw new Error(`Invalid resolutions for ${kind}`);
    for (const [id, at] of Object.entries(part)) {
      if (!GOOD_ID.test(id) || typeof at !== 'number' || !Number.isFinite(at) || at < 1) {
        throw new Error('Invalid sync resolution entry');
      }
      result[kind][id] = at;
    }
    result[kind] = trimMarkers(result[kind]);
  }
  return result;
}

/** Keeps the newest marker for each item id from both ledgers. */
export function combineResolutions(a: ResolutionLedger, b: ResolutionLedger): ResolutionLedger {
  const result = emptyResolutions();
  for (const kind of KINDS) {
    result[kind] = { ...a[kind] };
    for (const [id, at] of Object.entries(b[kind])) {
      result[kind][id] = Math.max(at, result[kind][id] ?? 0);
    }
    result[kind] = trimMarkers(result[kind]);
  }
  return result;
}

function parseLedger(raw: string | null): ResolutionLedger {
  if (!raw) return emptyResolutions();
  try {
    return validateResolutions(JSON.parse(raw));
  } catch {
    return emptyResolutions();
  }
}

/** Resolution markers saved on this device. A damaged file reads as empty so sync can still start. */
export async function readResolutionLedger(): Promise<ResolutionLedger> {
  try {
    return parseLedger(await AsyncStorage.getItem(KEY));
  } catch {
    return emptyResolutions();
  }
}

export async function saveResolutionLedger(ledger: ResolutionLedger): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(ledger));
  } catch {
    // A failed marker save must not stop the sync or conflict choice.
  }
}

export interface MarkerInput {
  kind: SyncKind;
  id: string;
  at: number;
}

/** Records one or more settled item ids in one save. */
export async function recordResolutionMarkers(entries: MarkerInput[]): Promise<void> {
  const ledger = await readResolutionLedger();
  let changed = false;
  for (const entry of entries) {
    if (!GOOD_ID.test(entry.id) || !Number.isFinite(entry.at) || entry.at < 1) continue;
    if (entry.at > (ledger[entry.kind][entry.id] ?? 0)) {
      ledger[entry.kind][entry.id] = entry.at;
      changed = true;
    }
  }
  if (!changed) return;
  for (const kind of KINDS) ledger[kind] = trimMarkers(ledger[kind]);
  await saveResolutionLedger(ledger);
}

/** Records that an item's chosen version was settled at `at`. */
export async function recordResolutionMarker(kind: SyncKind, id: string, at: number): Promise<void> {
  await recordResolutionMarkers([{ kind, id, at }]);
}

/**
 * Drops local copies of items that the other device settled at a later or equal time. This lets the chosen version
 * arrive cleanly from the other device. A local edit made after the choice has a newer time and is kept, so it is
 * still preserved as a conflict copy instead of being lost.
 */
export function dropSuperseded<T extends { id: string; updatedAt?: string; pinVerifier?: string; protectedBlob?: string; isPrivate?: boolean }>(items: T[], markers: Record<string, number>): T[] {
  return items.filter((item) => {
    // Locked, PIN-protected and private items are never changed by conflict resolution.
    if (item.pinVerifier || item.protectedBlob || item.isPrivate) return true;
    const at = markers[item.id];
    if (!at) return true;
    const time = item.updatedAt ? Date.parse(item.updatedAt) : Number.NaN;
    return !Number.isFinite(time) || time > at;
  });
}

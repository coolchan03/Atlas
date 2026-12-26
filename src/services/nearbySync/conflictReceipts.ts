/**
 * Resolution receipts for nearby-sync conflicts. Each time a person settles a conflict (keeps an original, uses a copy,
 * keeps both, puts a backed-up store back or dismisses it), a short record is saved on this device. The records are
 * only a local history of choices; they never contain message text or other document content.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'atlas-sync-resolution-receipts';
export const MAX_RESOLUTION_RECEIPTS = 50;

export type ResolutionKind = 'chat' | 'project' | 'agent' | 'store' | 'multiple';
export type ResolutionChoice = 'original' | 'fork' | 'both' | 'merge' | 'restore' | 'dismiss';

export interface ResolutionReceipt {
  id: string;
  kind: ResolutionKind;
  targetId: string;
  label: string;
  choice: ResolutionChoice;
  resolvedAt: number;
  /** How many conflicts one choice settled. Bulk choices use a count above 1. */
  count: number;
  summary: string;
}

const KINDS: readonly ResolutionKind[] = ['chat', 'project', 'agent', 'store', 'multiple'];
const CHOICES: readonly ResolutionChoice[] = ['original', 'fork', 'both', 'merge', 'restore', 'dismiss'];

function bulkSummary(choice: ResolutionChoice, count: number): string {
  if (choice === 'merge') return `Merged both versions of "${count}" conflicts.`;
  if (choice === 'original') return `Kept the originals for ${count} conflicts.`;
  if (choice === 'fork') return `Used the other device's copies for ${count} conflicts.`;
  if (choice === 'both') return `Kept both versions for ${count} conflicts.`;
  if (choice === 'restore') return `Put back earlier versions of ${count} replaced stores.`;
  return `Dismissed ${count} replaced store copies.`;
}

export interface SummaryInput {
  kind: ResolutionKind;
  choice: ResolutionChoice;
  label: string;
  count?: number;
}

/** One plain sentence for a resolution choice, used in storage and in the recent list. */
export function resolutionSummary(input: SummaryInput): string {
  const { kind, choice, label } = input;
  const count = input.count ?? 1;
  if (choice === 'merge') return `Merged both versions of "${label}".`;
  if (count > 1) return bulkSummary(choice, count);
  if (kind === 'store') {
    return choice === 'restore' ? `Put back the earlier version of ${label}.` : `Dismissed the replaced copy of ${label}.`;
  }
  if (choice === 'original') return `Kept the original "${label}".`;
  if (choice === 'fork') return `Used the other device's copy of "${label}".`;
  return `Kept both versions of "${label}".`;
}

const textOk = (value: unknown, max: number): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= max;

function validReceipt(value: unknown): value is ResolutionReceipt {
  if (!value || typeof value !== 'object') return false;
  const r = value as Record<string, unknown>;
  return textOk(r.id, 200) && KINDS.includes(r.kind as ResolutionKind) && textOk(r.targetId, 200) &&
    typeof r.label === 'string' && r.label.length <= 300 &&
    CHOICES.includes(r.choice as ResolutionChoice) &&
    typeof r.resolvedAt === 'number' && Number.isFinite(r.resolvedAt) && r.resolvedAt > 0 &&
    typeof r.count === 'number' && Number.isInteger(r.count) && r.count > 0 && r.count <= 100000 &&
    textOk(r.summary, 400);
}

/** Reads saved receipts safely: damaged entries are dropped, the list is newest first and capped. */
export function parseResolutionReceipts(raw: string | null): ResolutionReceipt[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(validReceipt).sort((a, b) => b.resolvedAt - a.resolvedAt).slice(0, MAX_RESOLUTION_RECEIPTS);
  } catch {
    return [];
  }
}

async function read(): Promise<ResolutionReceipt[]> {
  try {
    return parseResolutionReceipts(await AsyncStorage.getItem(KEY));
  } catch {
    return [];
  }
}

/** Resolution history on this device, newest first. */
export async function listResolutionReceipts(): Promise<ResolutionReceipt[]> {
  return read();
}

export interface ReceiptInput {
  kind: ResolutionKind;
  targetId: string;
  label: string;
  choice: ResolutionChoice;
  count?: number;
  now?: number;
}

/** Saves one resolution receipt and returns it. A storage failure never undoes the resolution itself. */
export async function recordResolutionReceipt(input: ReceiptInput): Promise<ResolutionReceipt> {
  const now = input.now ?? Date.now();
  const count = Math.max(1, Math.trunc(input.count ?? 1));
  const label = (input.label || 'Untitled').slice(0, 300);
  const items = await read();
  const base = `${input.kind}:${input.targetId}@${now}`;
  let id = base;
  for (let n = 2; items.some((item) => item.id === id); n += 1) id = `${base}#${n}`;
  const receipt: ResolutionReceipt = {
    id, kind: input.kind, targetId: input.targetId.slice(0, 200), label, choice: input.choice,
    resolvedAt: now, count, summary: resolutionSummary({ kind: input.kind, choice: input.choice, label, count }),
  };
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify([receipt, ...items].slice(0, MAX_RESOLUTION_RECEIPTS)));
  } catch {
    // Keep the resolution even when the local history cannot be written.
  }
  return receipt;
}

/** Removes all saved resolution receipts for this device. */
export async function clearResolutionReceipts(): Promise<void> {
  try {
    await AsyncStorage.removeItem(KEY);
  } catch {
    // Already gone.
  }
}

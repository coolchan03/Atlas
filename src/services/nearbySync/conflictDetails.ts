/**
 * Side-by-side details for sync conflicts: what each version says, which device it came from, a text diff, an
 * honest clock-skew note, and a merge only when it cannot lose an edit. Pure pair/merge/diff rules are separate
 * from the live stores so they are easy to test without a device.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useChatStore } from '../../stores/chatStore';
import { useProjectStore } from '../../stores/projectStore';
import { useAgentStore } from '../../stores/agentStore';
import type { SyncConflictOrigin } from '../../types/syncConflict';
import { listConflictCopies } from './conflictCopies';
import { originalIdOf, plainLabel, type ConflictChoice, type ConflictKind, type ItemConflict, type StoreConflict } from './conflicts';

export type ConflictRecord = Record<string, unknown>;
export type DiffLineKind = 'same' | 'added' | 'removed';
export interface DiffLine { kind: DiffLineKind; text: string }
export interface ClockSkewNote { suspect: boolean; note: string }
export interface ConflictPair { original?: ConflictRecord; copy?: ConflictRecord }

export const CONFLICT_TYPE_NAME: Record<ConflictKind, string> = { chat: 'Chat', project: 'Project', agent: 'Agent' };

const MAX_TEXT_LINES = 160;
const MAX_LINE_CHARS = 240;
const MAX_DIFF_LINES = 180;
const CHAT_MESSAGE_LIMIT = 120;
const VOLATILE_FIELDS = new Set([
  'id', 'updatedAt', 'createdAt', 'syncConflictOrigin', 'pinVerifier', 'protectedBlob',
  'memories', 'memoryRecords', 'configurationHistory', 'labCase', 'labRuns', 'portraitUri', 'favorite',
]);
const FIELD_ORDER = ['name', 'title', 'description', 'systemPrompt', 'lessons', 'instructions', 'enabledTools', 'skills'];

function storeItems(kind: ConflictKind): ConflictRecord[] {
  if (kind === 'chat') return useChatStore.getState().conversations as unknown as ConflictRecord[];
  if (kind === 'project') return useProjectStore.getState().projects as unknown as ConflictRecord[];
  return useAgentStore.getState().agents as unknown as ConflictRecord[];
}

/** The two records kept for one forked conflict: the item in place and the conflict copy. */
export function readConflictPair(kind: ConflictKind, forkId: string): ConflictPair {
  const items = storeItems(kind);
  const originalId = originalIdOf(forkId);
  const original = items.find((item) => item.id === originalId && originalId !== forkId);
  const copy = items.find((item) => item.id === forkId);
  return { ...(original ? { original } : {}), ...(copy ? { copy } : {}) };
}

function originOf(item: ConflictRecord | undefined): SyncConflictOrigin | undefined {
  const origin = item?.syncConflictOrigin as SyncConflictOrigin | undefined;
  if (!origin || (origin.side !== 'local' && origin.side !== 'remote')) return undefined;
  return origin;
}

export interface ConflictDeviceLabels { original: string; copy: string; known: boolean }

/** Which device each version came from. When sync did not record it, say so instead of guessing. */
export function conflictDeviceLabels(copy: ConflictRecord | undefined): ConflictDeviceLabels {
  const origin = originOf(copy);
  if (!origin) return { original: 'Device not recorded', copy: 'Device not recorded', known: false };
  const copyFallback = origin.side === 'local' ? 'This device' : 'Other device';
  const originalFallback = origin.side === 'local' ? 'Other device' : 'This device';
  const device = typeof origin.device === 'string' && origin.device ? origin.device : copyFallback;
  const other = typeof origin.otherDevice === 'string' && origin.otherDevice ? origin.otherDevice : originalFallback;
  return { original: other, copy: device, known: true };
}

/** Which stored choice keeps the version made on the given side. Null when the origin was not recorded. */
export function choiceForSide(copy: ConflictRecord | undefined, side: 'local' | 'remote'): ConflictChoice | null {
  const origin = originOf(copy);
  if (!origin) return null;
  return origin.side === side ? 'fork' : 'original';
}

export interface ConflictChoiceInfo {
  known: boolean; originalDevice: string; copyDevice: string;
  localChoice?: ConflictChoice; remoteChoice?: ConflictChoice;
}

/** Device labels and the choices that keep this device's or the other device's version. */
export function conflictChoiceInfo(conflict: ItemConflict): ConflictChoiceInfo {
  const { copy } = readConflictPair(conflict.kind, conflict.id);
  const labels = conflictDeviceLabels(copy);
  const local = choiceForSide(copy, 'local');
  const remote = choiceForSide(copy, 'remote');
  return {
    known: labels.known, originalDevice: labels.original, copyDevice: labels.copy,
    ...(local ? { localChoice: local } : {}), ...(remote ? { remoteChoice: remote } : {}),
  };
}

function clipLine(text: string): string {
  const line = text.replace(/\s+$/, '');
  return line.length > MAX_LINE_CHARS ? `${line.slice(0, MAX_LINE_CHARS)}…` : line;
}

function fieldText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  try { return JSON.stringify(value, null, 2) ?? ''; } catch { return String(value); }
}

function fieldRank(key: string): number {
  const index = FIELD_ORDER.indexOf(key);
  return index < 0 ? FIELD_ORDER.length : index;
}

function chatLines(item: ConflictRecord): string[] {
  const lines = [`Title: ${plainLabel(String(item.title ?? 'Untitled'))}`];
  if (typeof item.instructions === 'string' && item.instructions.trim()) {
    lines.push('Instructions:', ...item.instructions.split('\n'));
  }
  const messages = Array.isArray(item.messages) ? item.messages : [];
  if (messages.length > CHAT_MESSAGE_LIMIT) {
    lines.push(`Messages: ${messages.length} total (showing the first ${CHAT_MESSAGE_LIMIT})`);
  }
  for (const raw of messages.slice(0, CHAT_MESSAGE_LIMIT)) {
    const msg = raw as ConflictRecord;
    const parts = String(msg.content ?? '').split('\n');
    lines.push(`[${String(msg.role ?? 'message')}] ${parts[0] ?? ''}`);
    for (const extra of parts.slice(1)) lines.push(`  ${extra}`);
  }
  return lines;
}

function objectLines(item: ConflictRecord): string[] {
  const label = plainLabel(String(item.name ?? item.title ?? 'Untitled'));
  const keys = Object.keys(item).filter((key) => !VOLATILE_FIELDS.has(key) && key !== 'name' && key !== 'title');
  keys.sort((a, b) => fieldRank(a) - fieldRank(b) || a.localeCompare(b));
  const lines = [`Name: ${label}`];
  for (const key of keys) {
    const value = item[key];
    if (value === undefined || value === null || value === '') continue;
    const text = fieldText(value);
    if (!text.trim()) continue;
    const parts = text.split('\n');
    lines.push(`${key}: ${parts[0]}`, ...parts.slice(1).map((part) => `  ${part}`));
  }
  return lines;
}

/** Plain text for one version: a chat transcript, or the settings fields of a project or agent. */
export function conflictText(kind: ConflictKind, item: ConflictRecord): string {
  const lines = kind === 'chat' ? chatLines(item) : objectLines(item);
  const clipped = lines.slice(0, MAX_TEXT_LINES).map(clipLine);
  if (lines.length > MAX_TEXT_LINES) clipped.push('… (more lines not shown)');
  return clipped.join('\n');
}

function lcsDiff(a: string[], b: string[]): DiffLine[] {
  if (a.length === 0) return b.map((text) => ({ kind: 'added', text }));
  if (b.length === 0) return a.map((text) => ({ kind: 'removed', text }));
  if (a.length * b.length > 40_000) {
    return [...a.map((text) => ({ kind: 'removed' as const, text })), ...b.map((text) => ({ kind: 'added' as const, text }))];
  }
  const table: number[][] = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      table[i][j] = a[i] === b[j] ? 1 + table[i + 1][j + 1] : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { out.push({ kind: 'same', text: a[i] }); i += 1; j += 1; }
    else if (table[i + 1][j] >= table[i][j + 1]) { out.push({ kind: 'removed', text: a[i] }); i += 1; }
    else { out.push({ kind: 'added', text: b[j] }); j += 1; }
  }
  for (; i < a.length; i += 1) out.push({ kind: 'removed', text: a[i] });
  for (; j < b.length; j += 1) out.push({ kind: 'added', text: b[j] });
  return out;
}

/** A line diff from `before` to `after`. Long middle sections fall back to removed then added lines. */
export function diffTextLines(before: string[], after: string[]): DiffLine[] {
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start += 1;
  let endA = before.length;
  let endB = after.length;
  while (endA > start && endB > start && before[endA - 1] === after[endB - 1]) { endA -= 1; endB -= 1; }
  const a = before.slice(start, endA).slice(0, MAX_DIFF_LINES);
  const b = after.slice(start, endB).slice(0, MAX_DIFF_LINES);
  const out: DiffLine[] = before.slice(0, start).map((text) => ({ kind: 'same', text }));
  out.push(...lcsDiff(a, b));
  if (endA - start > MAX_DIFF_LINES || endB - start > MAX_DIFF_LINES) out.push({ kind: 'same', text: '… (more lines not shown)' });
  out.push(...before.slice(endA).map((text) => ({ kind: 'same' as const, text })));
  return out;
}

export function countDiff(lines: DiffLine[]): { added: number; removed: number } {
  return {
    added: lines.filter((line) => line.kind === 'added').length,
    removed: lines.filter((line) => line.kind === 'removed').length,
  };
}

/** Honest notes about edit times. A clock far ahead can make the newer edit look older. */
export function clockSkewFor(times: Array<string | number | undefined>, now = Date.now()): ClockSkewNote {
  const parsed = times.map((time) => (typeof time === 'number' ? time : time ? Date.parse(time) : Number.NaN));
  if (parsed.some((time) => !Number.isFinite(time))) return { suspect: false, note: 'One version has no recorded edit time.' };
  if (parsed.some((time) => time > now + 60_000)) {
    return { suspect: true, note: "One device's clock is ahead of this phone. The edit times may be wrong, so compare the text before you choose." };
  }
  if (parsed.length >= 2 && parsed.every((time) => time === parsed[0])) {
    return { suspect: false, note: 'Both versions have the same edit time. Check the text before you choose.' };
  }
  return { suspect: false, note: '' };
}

function stripOrigin(item: ConflictRecord): ConflictRecord {
  if (!('syncConflictOrigin' in item)) return item;
  const { syncConflictOrigin: _origin, ...rest } = item;
  return rest;
}

function stableValue(value: unknown): string {
  try { return JSON.stringify(value) ?? ''; } catch { return String(value); }
}

function mergeTail(tailA: unknown[], tailB: unknown[]): { ok: boolean; messages?: unknown[]; reason?: string } {
  const seen = new Map<string, string>();
  const rows: Array<{ msg: unknown; order: number; time: number }> = [];
  let order = 0;
  for (const msg of [...tailA, ...tailB]) {
    const id = String((msg as { id?: unknown } | null)?.id ?? '');
    const stable = stableValue(msg);
    if (id && seen.has(id)) {
      if (seen.get(id) !== stable) {
        return { ok: false, reason: 'Both versions changed the same message, so merging would lose one edit. Keep one version or keep both.' };
      }
      continue;
    }
    if (id) seen.set(id, stable);
    const rawTime = Number((msg as { timestamp?: unknown } | null)?.timestamp);
    rows.push({ msg, order: order++, time: Number.isFinite(rawTime) ? rawTime : Number.MAX_SAFE_INTEGER });
  }
  const allTimed = rows.every((row) => row.time !== Number.MAX_SAFE_INTEGER);
  const ordered = allTimed ? [...rows].sort((x, y) => x.time - y.time || x.order - y.order) : rows;
  return { ok: true, messages: ordered.map((row) => row.msg) };
}

function mergeMessageLists(localMessages: unknown, copyMessages: unknown): { ok: boolean; messages?: unknown[]; reason?: string } {
  if (!Array.isArray(localMessages) || !Array.isArray(copyMessages)) {
    return { ok: false, reason: 'One version has no message list, so it cannot be merged safely. Keep one version or keep both.' };
  }
  let prefix = 0;
  while (prefix < localMessages.length && prefix < copyMessages.length &&
    stableValue(localMessages[prefix]) === stableValue(copyMessages[prefix])) prefix += 1;
  const tail = mergeTail(localMessages.slice(prefix), copyMessages.slice(prefix));
  if (!tail.ok || !tail.messages) return tail;
  // Local messages in the shared prefix stay first, then both appended tails in time order.
  const prefixMessages = localMessages.slice(0, prefix);
  return { ok: true, messages: [...prefixMessages, ...tail.messages] };
}

export interface MergeOutcome { ok: boolean; merged?: ConflictRecord; reason?: string }

/** Merges two kept versions only when no edit can be lost. Chats merge when both sides appended messages. */
export function mergeConflictRecords(
  kind: ConflictKind, pair: { original?: ConflictRecord; copy?: ConflictRecord; now?: number },
): MergeOutcome {
  const { original: originalItem, copy: copyItem } = pair;
  const now = pair.now ?? Date.now();
  if (!originalItem || !copyItem) {
    return { ok: false, reason: 'Only one version is on this phone, so there is nothing to merge. Keep the copy or keep both.' };
  }
  const stamp = new Date(now).toISOString();
  if (kind === 'chat') {
    const merged = mergeMessageLists(originalItem.messages, copyItem.messages);
    if (!merged.ok || !merged.messages) return { ok: false, reason: merged.reason ?? 'These versions cannot be merged safely.' };
    return {
      ok: true,
      merged: { ...stripOrigin(originalItem), title: plainLabel(String(originalItem.title ?? 'Untitled')), messages: merged.messages, updatedAt: stamp },
    };
  }
  if (conflictText(kind, originalItem) !== conflictText(kind, copyItem)) {
    const noun = kind === 'project' ? 'project' : 'agent';
    return { ok: false, reason: `A ${noun} has no shared base to merge field by field. Keep one version or keep both.` };
  }
  return {
    ok: true,
    merged: { ...stripOrigin(originalItem), name: plainLabel(String(originalItem.name ?? 'Untitled')), updatedAt: stamp },
  };
}

export interface ConflictVersionView { device: string; editedAt?: string; text: string }
export interface ConflictComparison {
  kind: ConflictKind; label: string; affectedType: string;
  original?: ConflictVersionView; copy?: ConflictVersionView;
  diff: DiffLine[]; added: number; removed: number;
  clockSkew: ClockSkewNote; canMerge: boolean; mergeReason?: string;
}

/** Side-by-side text, device labels, diff, edit-time check and merge validity for one conflict. */
export function compareItemConflict(conflict: ItemConflict, now = Date.now()): ConflictComparison {
  const { original, copy } = readConflictPair(conflict.kind, conflict.id);
  const labels = conflictDeviceLabels(copy);
  const originalText = original ? conflictText(conflict.kind, original) : '';
  const copyText = copy ? conflictText(conflict.kind, copy) : '';
  const diff = diffTextLines(originalText ? originalText.split('\n') : [], copyText ? copyText.split('\n') : []);
  const merged = mergeConflictRecords(conflict.kind, { original, copy, now });
  const skew = clockSkewFor([original?.updatedAt as string | undefined, copy?.updatedAt as string | undefined], now);
  const originalEdited = typeof original?.updatedAt === 'string' ? original.updatedAt : undefined;
  const copyEdited = typeof copy?.updatedAt === 'string' ? copy.updatedAt : undefined;
  return {
    kind: conflict.kind, label: conflict.label, affectedType: CONFLICT_TYPE_NAME[conflict.kind],
    ...(original ? { original: { device: labels.original, ...(originalEdited ? { editedAt: originalEdited } : {}), text: originalText } } : {}),
    ...(copy ? { copy: { device: labels.copy, ...(copyEdited ? { editedAt: copyEdited } : {}), text: copyText } } : {}),
    diff, ...countDiff(diff), clockSkew: skew, canMerge: merged.ok,
    ...(merged.ok ? {} : { mergeReason: merged.reason ?? 'These versions cannot be merged safely.' }),
  };
}

function prettyRaw(raw: string | null | undefined): string {
  if (!raw) return '';
  let text = raw;
  try { text = JSON.stringify(JSON.parse(raw), null, 2); } catch { /* show the raw text as it is */ }
  return text.split('\n').slice(0, MAX_TEXT_LINES).map(clipLine).join('\n');
}

export interface StoreComparison {
  name: string; earlierText: string; currentText: string;
  diff: DiffLine[]; added: number; removed: number; clockSkew: ClockSkewNote;
}

/** The kept earlier store copy beside the value stored now, for the store conflict screen. */
export async function compareStoreConflict(conflict: StoreConflict, now = Date.now()): Promise<StoreComparison> {
  const kept = (await listConflictCopies()).find((copy) => copy.id === conflict.id);
  let currentRaw = '';
  try { currentRaw = (await AsyncStorage.getItem(conflict.key)) ?? ''; } catch { currentRaw = ''; }
  const earlierText = prettyRaw(kept?.value);
  const currentText = prettyRaw(currentRaw);
  const diff = diffTextLines(earlierText ? earlierText.split('\n') : [], currentText ? currentText.split('\n') : []);
  return {
    name: conflict.name, earlierText, currentText, diff, ...countDiff(diff),
    clockSkew: clockSkewFor([conflict.replacedAt], now),
  };
}

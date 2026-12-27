/**
 * Big tool results kept aside. When a result is too large to send to the model in full, the whole text is kept
 * and the model gets the start plus an id it can search or page through with read_tool_output. This keeps long
 * web pages, logs and file listings out of the context without losing them.
 *
 * Results are written to durable device storage with explicit retention and encryption state. Sensitive results
 * require device encryption: when it is unavailable they are refused for durable storage and kept in memory only,
 * with a clear status and read note. Storage failures are recorded, never silently treated as saved. The 20 most
 * recent stay in memory; after a restart `hydrateOutputStash` loads saved entries back (all ids a recovered job
 * points at, plus recent ones) so a resumed job can read the exact result it needs. Retrieval is paged and bounded.
 */
import RNFS from 'react-native-fs';
import type { ToolDefinition } from './types';
import { classifyTool } from './toolPolicy';
import {
  isSealedLongRun, longRunEncryptionAvailable, openLongRun, sealLongRun,
} from '../../longrun/encryptedStorage';

interface Stashed { id: string; tool: string; text: string }
export type OutputEncryption = 'device' | 'none' | 'refused';
export type OutputRetention = 'durable' | 'session';

export interface OutputStashStatus {
  id: string;
  tool: string;
  chars: number;
  createdAt: number;
  callId?: string;
  jobId?: string;
  sensitive: boolean;
  durable: boolean;
  retention: OutputRetention;
  encryption: OutputEncryption;
  persistedAt?: number;
  persistError?: string;
  refusedReason?: string;
}

interface StoredMeta {
  id: string; tool: string; chars: number; createdAt: number; callId?: string; jobId?: string;
  sensitive: boolean; encryption: 'device' | 'none'; retention: 'durable'; persistedAt: number;
}
interface StoredEntry extends StoredMeta { text: string }
interface StoredIndex { version?: number; entries: StoredMeta[] }

const MAX_KEPT = 20;
const PAGE = 8000;
const MAX_MATCHES = 40;
const MAX_DURABLE = 80;
const MAX_RESTORED = 40;
const MAX_RESTORED_CHARS = 6_000_000;
const MAX_DURABLE_TEXT = 8_000_000;
const SENSITIVE_TOOLS = new Set(['my_location', 'read_receipt']);
const SENSITIVE_TEXT = /(api[_-]?key|secret|passphrase|password|bearer\s+[a-z0-9._-]{10,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|\b\d{3}-\d{2}-\d{4}\b|\b(?:\d[ -]?){13,19}\b|routing\s*(?:number|#)|account\s*(?:number|#)|iban\b|\bssn\b|medical record|diagnosis)/i;

const kept = new Map<string, Stashed>();
const byCall = new Map<string, string>();
const restored = new Map<string, Stashed>();
const hydratedCalls = new Map<string, string>();
const statusById = new Map<string, OutputStashStatus>();
let counter = 0;
let hydrated = false;
let currentJobId: string | undefined;
let persistTail: Promise<unknown> = Promise.resolve();

const dir = (): string => `${RNFS.DocumentDirectoryPath}/tool-outputs`;
const entryPath = (id: string): string => `${dir()}/${id}.vault`;
const indexPath = (): string => `${dir()}/index.vault`;

/** Ties new stash entries to the ledger job that produced them (so recovery can load exactly its results). */
export function bindOutputStashJob(jobId: string | undefined): void { currentJobId = jobId; }

function nextId(): string {
  counter += 1;
  return `out-${Date.now()}${String(counter % 1000).padStart(3, '0')}`;
}

/** True when a result may carry private, credential or financial data and must not be saved in plaintext. */
export function isSensitiveOutput(tool: string, text: string): boolean {
  if (SENSITIVE_TOOLS.has(tool)) return true;
  try { if (classifyTool(tool) === 'sensitive-read') return true; } catch { /* unknown tools fall through to text checks */ }
  return SENSITIVE_TEXT.test(text);
}

async function readIndex(): Promise<StoredIndex> {
  try {
    if (!(await RNFS.exists(indexPath()))) return { entries: [] };
    const raw = await openLongRun(indexPath(), await RNFS.readFile(indexPath(), 'utf8'), false);
    const parsed = JSON.parse(raw) as StoredIndex;
    return parsed && Array.isArray(parsed.entries) ? { version: parsed.version ?? 1, entries: parsed.entries.filter((e) => e && typeof e.id === 'string') } : { entries: [] };
  } catch { return { entries: [] }; }
}

async function writeIndex(index: StoredIndex): Promise<void> {
  await RNFS.mkdir(dir());
  await RNFS.writeFile(indexPath(), await sealLongRun(indexPath(), JSON.stringify({ version: 2, entries: index.entries }), false), 'utf8');
}

function statusFor(id: string): OutputStashStatus | undefined { return statusById.get(id); }

function notePersistenceFailure(id: string, error: unknown, sensitive: boolean): void {
  const previous = statusById.get(id);
  if (!previous) return;
  const persistError = error instanceof Error ? error.message : String(error);
  statusById.set(id, {
    ...previous, durable: false, retention: 'session', persistError,
    ...(sensitive ? { encryption: 'refused' as const, refusedReason: persistError } : {}),
  });
}

/** Writes one entry and its index to durable storage. A failure is recorded in the entry status, never hidden. */
function persistEntry(entry: StoredEntry): void {
  persistTail = persistTail.then(async () => {
    try {
      if (entry.sensitive && !longRunEncryptionAvailable()) throw new Error('Device encryption is unavailable, so this sensitive result was kept in memory only.');
      const index = await readIndex();
      const text = entry.text.length > MAX_DURABLE_TEXT ? `${entry.text.slice(0, MAX_DURABLE_TEXT)}\n[Remainder not stored: result was longer than ${MAX_DURABLE_TEXT} characters.]` : entry.text;
      const path = entryPath(entry.id);
      const blob = await sealLongRun(path, JSON.stringify({ ...entry, text }), entry.sensitive);
      const encryption = isSealedLongRun(blob) ? 'device' : 'none';
      if (entry.sensitive && encryption !== 'device') throw new Error('Device encryption is unavailable, so this sensitive result was kept in memory only.');
      await RNFS.mkdir(dir());
      await RNFS.writeFile(path, blob, 'utf8');
      const persistedAt = Date.now();
      const meta: StoredMeta = {
        id: entry.id, tool: entry.tool, chars: entry.text.length, createdAt: entry.createdAt, sensitive: entry.sensitive,
        encryption, retention: 'durable', persistedAt,
        ...(entry.callId ? { callId: entry.callId } : {}), ...(entry.jobId ? { jobId: entry.jobId } : {}),
      };
      const entries = [...index.entries.filter((e) => e.id !== entry.id), meta].slice(-MAX_DURABLE);
      await writeIndex({ entries });
      const live = new Set(entries.map((e) => e.id));
      for (const old of index.entries) if (!live.has(old.id) && old.id !== entry.id) await RNFS.unlink(entryPath(old.id)).catch(() => undefined);
      const previous = statusById.get(entry.id);
      if (previous) statusById.set(entry.id, { ...previous, durable: true, retention: 'durable', encryption, persistedAt, persistError: undefined });
    } catch (error) { notePersistenceFailure(entry.id, error, entry.sensitive); }
  }).catch(() => undefined);
}

function trimKept(): void {
  while (kept.size > MAX_KEPT) {
    const oldest = kept.keys().next().value as string;
    kept.delete(oldest);
    for (const [callId, stashed] of byCall) if (stashed === oldest) byCall.delete(callId);
  }
}

/** Keeps a result and returns its id. The same tool call always gets the same id while the entry is available. */
export function stashOutput(tool: string, text: string, callRef?: string | { callId?: string; sensitive?: boolean }): string {
  const callId = typeof callRef === 'string' ? callRef : callRef?.callId;
  const known = callId ? (byCall.get(callId) ?? hydratedCalls.get(callId)) : undefined;
  if (known && (kept.has(known) || restored.has(known))) return known;
  const id = nextId();
  const createdAt = Date.now();
  const sensitive = (typeof callRef === 'object' ? callRef?.sensitive : undefined) ?? isSensitiveOutput(tool, text);
  const encrypted = longRunEncryptionAvailable();
  const base: OutputStashStatus = {
    id, tool, chars: text.length, createdAt, sensitive, durable: false, retention: 'session', encryption: encrypted ? 'device' : 'none',
    ...(callId ? { callId } : {}), ...(currentJobId ? { jobId: currentJobId } : {}),
  };
  if (sensitive && !encrypted) {
    statusById.set(id, { ...base, encryption: 'refused', refusedReason: 'Device encryption is unavailable, so this sensitive result was kept in memory only and was not saved for recovery.' });
  } else {
    statusById.set(id, base);
    const meta: StoredEntry = { ...base, encryption: encrypted ? 'device' : 'none', retention: 'durable', persistedAt: 0, text };
    persistEntry(meta);
  }
  kept.set(id, { id, tool, text });
  if (callId) byCall.set(callId, id);
  trimKept();
  return id;
}

const findStashed = (id: string): Stashed | undefined => kept.get(id) ?? restored.get(id);
export const stashedOutput = (id: string): Stashed | undefined => findStashed(id);
/** Explicit retention, encryption and failure state for one result. */
export const outputStashStatus = (id: string): OutputStashStatus | undefined => statusFor(id);
/** True when this device can encrypt sensitive results before saving them. */
export const outputStashEncryptionAvailable = (): boolean => longRunEncryptionAvailable();
export function clearStash(): void { kept.clear(); byCall.clear(); restored.clear(); hydratedCalls.clear(); statusById.clear(); hydrated = false; }

/** Removes every saved result from durable storage. */
export async function clearDurableOutputs(): Promise<void> {
  await persistTail.catch(() => undefined);
  await RNFS.unlink(dir()).catch(() => undefined);
  clearStash();
}

function retentionNote(id: string): string {
  const status = statusFor(id);
  if (!status || status.durable) return '';
  const reason = status.refusedReason ?? status.persistError ?? 'This result was kept in memory only.';
  return `\n\n[Not saved for recovery: ${reason}]`;
}

function restoreEntry(input: { id: string; tool: string; text: string; meta: StoredMeta; raw: string; budget: number }): number {
  const { id, tool, text, meta, raw, budget } = input;
  if (meta.sensitive && (!isSealedLongRun(raw) || meta.encryption !== 'device')) return 0;
  if (meta.encryption === 'device' && !isSealedLongRun(raw)) return 0;
  if (text.length > budget) return 0;
  restored.set(id, { id, tool, text });
  if (meta.callId) hydratedCalls.set(meta.callId, id);
  statusById.set(id, {
    id, tool, chars: meta.chars ?? text.length, createdAt: meta.createdAt, sensitive: !!meta.sensitive, durable: true,
    retention: 'durable', encryption: isSealedLongRun(raw) ? 'device' : 'none', persistedAt: meta.persistedAt,
    ...(meta.callId ? { callId: meta.callId } : {}), ...(meta.jobId ? { jobId: meta.jobId } : {}),
  });
  return text.length;
}

/**
 * Loads saved results from durable storage into memory: the given ids first, else a job's results, else the
 * most recent ones. Bounded by count and total characters. Call at the start of a resumed job or chat turn.
 */
export async function hydrateOutputStash(options: { ids?: string[]; jobId?: string; maxEntries?: number } = {}): Promise<number> {
  await persistTail;
  hydrated = true;
  let loaded = 0;
  let budget = MAX_RESTORED_CHARS;
  try {
    const index = await readIndex();
    const wantedIds = new Set(options.ids ?? []);
    const sorted = [...index.entries].sort((a, b) => b.createdAt - a.createdAt);
    const chosen = sorted.filter((e) => {
      if (wantedIds.size > 0) return wantedIds.has(e.id);
      if (options.jobId) return e.jobId === options.jobId;
      return true;
    }).slice(0, options.maxEntries ?? MAX_RESTORED);
    for (const rawMeta of chosen) {
      if (loaded >= MAX_RESTORED) break;
      if (kept.has(rawMeta.id) || restored.has(rawMeta.id)) { if (rawMeta.callId) hydratedCalls.set(rawMeta.callId, rawMeta.id); continue; }
      try {
        const path = entryPath(rawMeta.id);
        if (!(await RNFS.exists(path))) continue;
        const raw = await RNFS.readFile(path, 'utf8');
        const meta: StoredMeta = { ...rawMeta, sensitive: !!rawMeta.sensitive, encryption: rawMeta.encryption ?? 'none', retention: 'durable', persistedAt: rawMeta.persistedAt ?? rawMeta.createdAt };
        const parsed = JSON.parse(await openLongRun(path, raw, false)) as Partial<StoredEntry>;
        if (parsed.id !== meta.id || typeof parsed.text !== 'string' || typeof parsed.tool !== 'string') continue;
        if (parsed.sensitive && !isSealedLongRun(raw)) continue;
        const used = restoreEntry({ id: parsed.id, tool: parsed.tool, text: parsed.text, meta, raw, budget });
        if (used > 0) { loaded += 1; budget -= used; }
      } catch { /* skip one damaged entry; others still load */ }
    }
  } catch { /* no durable store available */ }
  return loaded;
}

/** True after durable entries were loaded into a process; exposed for tests and diagnostics. */
export const outputStashHydrated = (): boolean => hydrated;

/** Lines that contain every word of the query (or any, when none has all), with one line around each. */
export function searchStashed(text: string, query: string): string {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const lines = text.split('\n');
  const has = (l: string, all: boolean) => (all ? words.every((w) => l.toLowerCase().includes(w)) : words.some((w) => l.toLowerCase().includes(w)));
  let idx = lines.map((l, i) => (has(l, true) ? i : -1)).filter((i) => i >= 0);
  if (!idx.length) idx = lines.map((l, i) => (has(l, false) ? i : -1)).filter((i) => i >= 0);
  if (!idx.length) return `Nothing in it matches "${query}".`;
  const out: string[] = [];
  let used = 0;
  for (const i of idx.slice(0, MAX_MATCHES)) {
    const block = `line ${i + 1}:\n${lines.slice(Math.max(0, i - 1), i + 2).join('\n')}`;
    if (used + block.length > PAGE) break;
    out.push(block);
    used += block.length;
  }
  return `${idx.length} matching ${idx.length === 1 ? 'line' : 'lines'}${idx.length > out.length ? `, showing ${out.length}` : ''}:\n\n${out.join('\n---\n')}`;
}

export function runReadToolOutput(args: Record<string, unknown>): string {
  const id = String(args.id ?? '').trim();
  const s = findStashed(id);
  if (!s) throw new Error(`No kept result called "${id}". Kept results may expire after the session ends; run the tool again or resume the job that produced it.`);
  const note = retentionNote(id);
  const query = typeof args.query === 'string' ? args.query.trim() : '';
  if (query) return `${searchStashed(s.text, query)}${note}`;
  const offset = Math.max(0, Math.floor(Number(args.offset) || 0));
  if (offset >= s.text.length) return `The result has ${s.text.length} characters; offset ${offset} is past the end.${note}`;
  const end = Math.min(s.text.length, offset + PAGE);
  return `${s.text.slice(offset, end)}\n\n[Characters ${offset} to ${end} of ${s.text.length}.${end < s.text.length ? ` Next: offset ${end}.` : ' This is the end.'}]${note}`;
}

export const READ_TOOL_OUTPUT_SPECS: ToolDefinition[] = [{
  id: 'read_tool_output',
  name: 'read_tool_output',
  displayName: 'Read a long result',
  description: 'Search or page through a tool result that was too long to show in full. Give its id (like out-3 or out-1766...) and either a query to find matching lines, or an offset to read the next part.',
  icon: 'file-text',
  parameters: {
    id: { type: 'string', description: 'The id given with the cut-off result, like out-3', required: true },
    query: { type: 'string', description: 'Words to find in the result' },
    offset: { type: 'number', description: 'Character to start reading from' },
  },
}];

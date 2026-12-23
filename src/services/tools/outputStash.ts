/**
 * Big tool results kept aside. When a result is too large to send to the model in full, the whole text is kept
 * and the model gets the start plus an id it can search or page through with read_tool_output. This keeps long
 * web pages, logs and file listings out of the context without losing them.
 *
 * Results are now written to durable device storage (encrypted when the device has encryption), under a content
 * id with the job that produced them. The 20 most recent stay in memory; after a restart `hydrateOutputStash`
 * loads saved entries back (all ids a recovered job points at, plus recent ones) so a resumed job can still read
 * exactly the result it needs. Retrieval is paged and bounded (8,000 characters per page, at most 40 matches).
 */
import RNFS from 'react-native-fs';
import type { ToolDefinition } from './types';
import { openLongRun, sealLongRun } from '../../longrun/encryptedStorage';

interface Stashed { id: string; tool: string; text: string }
interface StoredEntry extends Stashed { callId?: string; createdAt: number; jobId?: string; chars: number }
interface StoredIndex { entries: Array<{ id: string; tool: string; callId?: string; chars: number; createdAt: number; jobId?: string }> }

const MAX_KEPT = 20;
const PAGE = 8000;
const MAX_MATCHES = 40;
const MAX_DURABLE = 80;
const MAX_RESTORED = 40;
const MAX_RESTORED_CHARS = 6_000_000;
const MAX_DURABLE_TEXT = 8_000_000;

const kept = new Map<string, Stashed>();
const byCall = new Map<string, string>();
const restored = new Map<string, Stashed>();
const hydratedCalls = new Map<string, string>();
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

async function readIndex(): Promise<StoredIndex> {
  try {
    if (!(await RNFS.exists(indexPath()))) return { entries: [] };
    const raw = await openLongRun(indexPath(), await RNFS.readFile(indexPath(), 'utf8'), false);
    const parsed = JSON.parse(raw) as StoredIndex;
    return parsed && Array.isArray(parsed.entries) ? parsed : { entries: [] };
  } catch { return { entries: [] }; }
}

async function writeIndex(index: StoredIndex): Promise<void> {
  await RNFS.mkdir(dir());
  await RNFS.writeFile(indexPath(), await sealLongRun(indexPath(), JSON.stringify(index), false), 'utf8');
}

/** Writes one entry and its index to durable storage. Failures never break the tool call. */
function persistEntry(entry: StoredEntry): void {
  persistTail = persistTail.then(async () => {
    try {
      const index = await readIndex();
      const text = entry.text.length > MAX_DURABLE_TEXT ? `${entry.text.slice(0, MAX_DURABLE_TEXT)}\n[Remainder not stored: result was longer than ${MAX_DURABLE_TEXT} characters.]` : entry.text;
      const path = entryPath(entry.id);
      await RNFS.mkdir(dir());
      await RNFS.writeFile(path, await sealLongRun(path, JSON.stringify({ ...entry, text }), false), 'utf8');
      const meta = { id: entry.id, tool: entry.tool, chars: entry.text.length, createdAt: entry.createdAt, ...(entry.callId ? { callId: entry.callId } : {}), ...(entry.jobId ? { jobId: entry.jobId } : {}) };
      const entries = [...index.entries.filter((e) => e.id !== entry.id), meta].slice(-MAX_DURABLE);
      await writeIndex({ entries });
      const live = new Set(entries.map((e) => e.id));
      for (const old of index.entries) if (!live.has(old.id) && old.id !== entry.id) await RNFS.unlink(entryPath(old.id)).catch(() => undefined);
    } catch { /* durable copy is best-effort; the session copy stays available */ }
  }).catch(() => undefined);
}

/** Keeps a result and returns its id. The same tool call always gets the same id while the entry is available. */
export function stashOutput(tool: string, text: string, callId?: string): string {
  const known = callId ? (byCall.get(callId) ?? hydratedCalls.get(callId)) : undefined;
  if (known && (kept.has(known) || restored.has(known))) return known;
  const id = nextId();
  kept.set(id, { id, tool, text });
  if (callId) byCall.set(callId, id);
  persistEntry({ id, tool, text, createdAt: Date.now(), chars: text.length, ...(callId ? { callId } : {}), ...(currentJobId ? { jobId: currentJobId } : {}) });
  while (kept.size > MAX_KEPT) {
    const oldest = kept.keys().next().value as string;
    kept.delete(oldest);
    for (const [call, stashed] of byCall) if (stashed === oldest) byCall.delete(call);
  }
  return id;
}

const findStashed = (id: string): Stashed | undefined => kept.get(id) ?? restored.get(id);
export const stashedOutput = (id: string): Stashed | undefined => findStashed(id);
export function clearStash(): void { kept.clear(); byCall.clear(); restored.clear(); hydratedCalls.clear(); hydrated = false; }

/** Removes every saved result from durable storage. */
export async function clearDurableOutputs(): Promise<void> {
  await persistTail.catch(() => undefined);
  await RNFS.unlink(dir()).catch(() => undefined);
  clearStash();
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
    for (const meta of chosen) {
      if (loaded >= MAX_RESTORED) break;
      if (kept.has(meta.id) || restored.has(meta.id)) { if (meta.callId) hydratedCalls.set(meta.callId, meta.id); continue; }
      try {
        const path = entryPath(meta.id);
        if (!(await RNFS.exists(path))) continue;
        const parsed = JSON.parse(await openLongRun(path, await RNFS.readFile(path, 'utf8'), false)) as Partial<StoredEntry>;
        if (parsed.id !== meta.id || typeof parsed.text !== 'string' || typeof parsed.tool !== 'string') continue;
        if (parsed.text.length > budget) continue;
        budget -= parsed.text.length;
        restored.set(meta.id, { id: parsed.id, tool: parsed.tool, text: parsed.text });
        if (meta.callId) hydratedCalls.set(meta.callId, meta.id);
        loaded += 1;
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
  const query = typeof args.query === 'string' ? args.query.trim() : '';
  if (query) return searchStashed(s.text, query);
  const offset = Math.max(0, Math.floor(Number(args.offset) || 0));
  if (offset >= s.text.length) return `The result has ${s.text.length} characters; offset ${offset} is past the end.`;
  const end = Math.min(s.text.length, offset + PAGE);
  return `${s.text.slice(offset, end)}\n\n[Characters ${offset} to ${end} of ${s.text.length}.${end < s.text.length ? ` Next: offset ${end}.` : ' This is the end.'}]`;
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

/**
 * Big tool results kept aside. When a result is too large to send to the model in full, the whole text is kept here
 * (in memory, for this session only) and the model gets the start plus an id it can search or page through with
 * read_tool_output. This keeps long web pages, logs and file listings out of the context without losing them.
 */
import type { ToolDefinition } from './types';

interface Stashed { id: string; tool: string; text: string }

const MAX_KEPT = 20;
const PAGE = 8000;
const MAX_MATCHES = 40;
const kept = new Map<string, Stashed>();
const byCall = new Map<string, string>();
let counter = 0;

/** Keeps a result and returns its id. The same tool call always gets the same id. */
export function stashOutput(tool: string, text: string, callId?: string): string {
  const known = callId ? byCall.get(callId) : undefined;
  if (known && kept.has(known)) return known;
  counter += 1;
  const id = `out-${counter}`;
  kept.set(id, { id, tool, text });
  if (callId) byCall.set(callId, id);
  while (kept.size > MAX_KEPT) {
    const oldest = kept.keys().next().value as string;
    kept.delete(oldest);
    for (const [call, stashed] of byCall) if (stashed === oldest) byCall.delete(call);
  }
  return id;
}

export const stashedOutput = (id: string): Stashed | undefined => kept.get(id);
export function clearStash(): void { kept.clear(); byCall.clear(); }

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
  const s = kept.get(id);
  if (!s) throw new Error(`No kept result called "${id}". Kept results last for this session only; run the tool again.`);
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
  description: 'Search or page through a tool result that was too long to show in full. Give its id (like out-3) and either a query to find matching lines, or an offset to read the next part.',
  icon: 'file-text',
  parameters: {
    id: { type: 'string', description: 'The id given with the cut-off result, like out-3', required: true },
    query: { type: 'string', description: 'Words to find in the result' },
    offset: { type: 'number', description: 'Character to start reading from' },
  },
}];

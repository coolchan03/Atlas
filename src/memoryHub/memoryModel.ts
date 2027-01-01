/* eslint-disable no-control-regex -- control characters are stripped from memory text before display or export. */
/** Scoped, editable memory model for the Memory hub: add/edit/delete, provenance, expiry, search, import/export. */
import { redactSecrets } from '../utils/explainError';

export type MemoryScope = 'user' | 'project' | 'agent' | 'team';
export const MEMORY_SCOPES: readonly MemoryScope[] = ['user', 'project', 'agent', 'team'];
export const MEMORY_LIMITS = { maxEntries: 1000, maxText: 2000, maxTags: 12, maxTagLength: 32, maxScopeId: 120, maxSource: 160, maxImportBytes: 1_000_000 };

export class MemoryValidationError extends Error {
  constructor(message: string) { super(message); this.name = 'MemoryValidationError'; }
}

export interface MemoryEntry {
  id: string;
  scope: MemoryScope;
  /** Project, agent or team id. Null for user-scope memories. */
  scopeId: string | null;
  text: string;
  tags: string[];
  /** Where the memory came from, for example "chat", "user", "import". */
  source: string;
  /** Optional confidence from 0 to 1, null when not set. */
  confidence: number | null;
  createdAt: number;
  updatedAt: number;
  /** Epoch ms when the memory stops being used, or null when it never expires. */
  expiresAt: number | null;
}

let counter = 0;
const nextId = (): string => { counter += 1; return `mem-${Date.now().toString(36)}-${counter.toString(36)}`; };
const stripControls = (s: string): string => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '');
const cleanText = (s: unknown, what: string, max: number): string => {
  if (typeof s !== 'string') throw new MemoryValidationError(`${what} must be text.`);
  const value = stripControls(s).trim();
  if (!value) throw new MemoryValidationError(`${what} cannot be empty.`);
  if (value.length > max) throw new MemoryValidationError(`${what} is longer than ${max} characters.`);
  return value;
};
const cleanTags = (raw: unknown): string[] => {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) throw new MemoryValidationError('Tags must be a list.');
  const tags: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') throw new MemoryValidationError('Each tag must be text.');
    const tag = stripControls(item).trim().toLowerCase().slice(0, MEMORY_LIMITS.maxTagLength);
    if (tag && !tags.includes(tag)) tags.push(tag);
    if (tags.length >= MEMORY_LIMITS.maxTags) break;
  }
  return tags;
};
const cleanScope = (scope: unknown): MemoryScope => {
  if (scope !== 'user' && scope !== 'project' && scope !== 'agent' && scope !== 'team') throw new MemoryValidationError('Scope must be user, project, agent or team.');
  return scope;
};
const cleanScopeId = (scope: MemoryScope, raw: unknown): string | null => {
  if (scope === 'user') return null;
  if (typeof raw !== 'string' || !raw.trim()) throw new MemoryValidationError(`A ${scope} memory needs a ${scope} id.`);
  return stripControls(raw).trim().slice(0, MEMORY_LIMITS.maxScopeId);
};
const cleanConfidence = (raw: unknown): number | null => {
  if (raw === undefined || raw === null || raw === '') return null;
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n) || n < 0 || n > 1) throw new MemoryValidationError('Confidence must be a number from 0 to 1.');
  return Math.round(n * 100) / 100;
};
const cleanExpiry = (raw: unknown): number | null => {
  if (raw === undefined || raw === null) return null;
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n) || n < 0) throw new MemoryValidationError('Expiry must be a valid time or empty.');
  return n;
};

export function sanitizeMemoryText(text: string): string {
  return redactSecrets(stripControls(String(text ?? ''))).trim();
}

export interface CreateMemoryInput {
  text: string;
  scope?: MemoryScope;
  scopeId?: string | null;
  tags?: string[];
  source?: string;
  confidence?: number | null;
  expiresAt?: number | null;
  now?: number;
  id?: string;
}

export function createMemoryEntry(input: CreateMemoryInput): MemoryEntry {
  const now = input.now ?? Date.now();
  const scope = cleanScope(input.scope ?? 'user');
  const text = cleanText(sanitizeMemoryText(input.text), 'Memory text', MEMORY_LIMITS.maxText);
  const scopeId = cleanScopeId(scope, input.scopeId);
  const tags = cleanTags(input.tags);
  const source = stripControls(input.source ?? 'user').trim().slice(0, MEMORY_LIMITS.maxSource) || 'user';
  const confidence = cleanConfidence(input.confidence);
  const expiresAt = cleanExpiry(input.expiresAt);
  const id = input.id?.trim() || nextId();
  if (id.length > 120) throw new MemoryValidationError('Memory id is too long.');
  return { id, scope, scopeId, text, tags, source, confidence, createdAt: now, updatedAt: now, expiresAt };
}

export function updateMemoryEntry(entry: MemoryEntry, patch: Partial<Pick<MemoryEntry, 'text' | 'scope' | 'scopeId' | 'tags' | 'source' | 'confidence' | 'expiresAt'>>, now = Date.now()): MemoryEntry {
  const scope = patch.scope !== undefined ? cleanScope(patch.scope) : entry.scope;
  const text = patch.text !== undefined ? cleanText(sanitizeMemoryText(patch.text), 'Memory text', MEMORY_LIMITS.maxText) : entry.text;
  const scopeId = cleanScopeId(scope, patch.scopeId !== undefined ? patch.scopeId : entry.scopeId);
  const tags = patch.tags !== undefined ? cleanTags(patch.tags) : entry.tags;
  const source = patch.source !== undefined ? stripControls(patch.source).trim().slice(0, MEMORY_LIMITS.maxSource) || entry.source : entry.source;
  const confidence = patch.confidence !== undefined ? cleanConfidence(patch.confidence) : entry.confidence;
  const expiresAt = patch.expiresAt !== undefined ? cleanExpiry(patch.expiresAt) : entry.expiresAt;
  return { ...entry, scope, scopeId, text, tags, source, confidence, expiresAt, updatedAt: Math.max(now, entry.updatedAt) };
}

export function parseMemoryEntry(raw: unknown): MemoryEntry {
  if (!raw || typeof raw !== 'object') throw new MemoryValidationError('A memory must be an object.');
  const value = raw as Record<string, unknown>;
  if (typeof value.id !== 'string' || !value.id.trim()) throw new MemoryValidationError('Each memory needs an id.');
  if (typeof value.createdAt !== 'number' || !Number.isFinite(value.createdAt) || value.createdAt < 0) throw new MemoryValidationError('Memory createdAt must be a valid time.');
  if (typeof value.updatedAt !== 'number' || !Number.isFinite(value.updatedAt) || value.updatedAt < 0) throw new MemoryValidationError('Memory updatedAt must be a valid time.');
  const base = createMemoryEntry({
    id: value.id.trim(), scope: value.scope as MemoryScope, scopeId: (value.scopeId ?? null) as string | null,
    text: String(value.text ?? ''), tags: value.tags as string[] | undefined, source: typeof value.source === 'string' ? value.source : 'import',
    confidence: (value.confidence ?? null) as number | null, expiresAt: (value.expiresAt ?? null) as number | null, now: value.createdAt as number,
  });
  return { ...base, createdAt: value.createdAt as number, updatedAt: Math.max(value.createdAt as number, value.updatedAt as number) };
}

export function validateMemoryList(raw: unknown): MemoryEntry[] {
  const source = typeof raw === 'string' ? JSON.parse(raw) as unknown : raw;
  const list = Array.isArray(source) ? source : (source && typeof source === 'object' && Array.isArray((source as { memories?: unknown }).memories) ? (source as { memories: unknown[] }).memories : null);
  if (!list) throw new MemoryValidationError('Memory data must be a list or an object with a memories list.');
  if (list.length > MEMORY_LIMITS.maxEntries) throw new MemoryValidationError(`Too many memories. The limit is ${MEMORY_LIMITS.maxEntries}.`);
  const out: MemoryEntry[] = [];
  const ids = new Set<string>();
  for (const item of list) {
    const entry = parseMemoryEntry(item);
    if (ids.has(entry.id)) throw new MemoryValidationError(`Duplicate memory id: ${entry.id}.`);
    ids.add(entry.id);
    out.push(entry);
  }
  return out;
}

/** Exports JSON with secret-shaped values removed from text, tags and source; ids and dates stay intact. */
export function exportMemoriesJson(entries: MemoryEntry[], now = Date.now()): string {
  const list = entries.slice(0, MEMORY_LIMITS.maxEntries).map((entry) => ({
    ...entry,
    text: sanitizeMemoryText(entry.text),
    tags: entry.tags.map((tag) => sanitizeMemoryText(tag)).filter(Boolean),
    source: sanitizeMemoryText(entry.source) || 'user',
  }));
  return JSON.stringify({ version: 1, exportedAt: new Date(now).toISOString(), memories: list }, null, 2);
}

/** Imports validated memories, redacting secrets from their text. Rejects bad shapes or oversized files. */
export function importMemoriesJson(text: string, now = Date.now()): MemoryEntry[] {
  if (typeof text !== 'string' || !text.trim()) throw new MemoryValidationError('Paste memory JSON to import.');
  if (text.length > MEMORY_LIMITS.maxImportBytes) throw new MemoryValidationError('The memory file is too large to import.');
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { throw new MemoryValidationError('This is not valid JSON.'); }
  const list = validateMemoryList(parsed);
  return list.map((entry) => {
    const redacted = createMemoryEntry({
      id: entry.id, scope: entry.scope, scopeId: entry.scopeId, text: sanitizeMemoryText(entry.text), tags: entry.tags,
      source: sanitizeMemoryText(entry.source) || 'import', confidence: entry.confidence, expiresAt: entry.expiresAt, now,
    });
    return { ...redacted, createdAt: entry.createdAt, updatedAt: entry.updatedAt > entry.createdAt ? entry.updatedAt : entry.createdAt };
  });
}

export const memoryExpired = (entry: MemoryEntry, now = Date.now()): boolean => entry.expiresAt !== null && entry.expiresAt <= now;

export interface MemoryQuery {
  query?: string;
  scope?: MemoryScope | 'all';
  scopeId?: string | null;
  tags?: string[];
  includeExpired?: boolean;
  now?: number;
}
export type SemanticRanker = (entry: MemoryEntry, query: string) => number | Promise<number>;

export function keywordScore(entry: MemoryEntry, query: string): number {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return 0;
  const tokens = normalized.split(/\s+/).filter(Boolean);
  if (!tokens.length) return 0;
  const haystack = entry.text.toLowerCase();
  const tags = new Set(entry.tags.map((tag) => tag.toLowerCase()));
  let score = 0;
  for (const token of tokens) {
    if (tags.has(token)) score += 4;
    if (haystack === normalized) score += 10;
    if (haystack.includes(token)) score += 2;
    else if (haystack.split(/\W+/).some((word) => word.startsWith(token))) score += 1;
  }
  return score;
}

/** Filters and ranks memories. Keyword search is local; an optional semantic ranker can add relevance. */
export async function searchMemories(entries: MemoryEntry[], options: MemoryQuery & { semanticRanker?: SemanticRanker } = {}): Promise<MemoryEntry[]> {
  const now = options.now ?? Date.now();
  const query = (options.query ?? '').trim();
  const tags = (options.tags ?? []).map((tag) => tag.toLowerCase());
  const filtered = entries.filter((entry) => {
    if (!options.includeExpired && memoryExpired(entry, now)) return false;
    if (options.scope && options.scope !== 'all' && entry.scope !== options.scope) return false;
    if (options.scopeId !== undefined && entry.scopeId !== options.scopeId) return false;
    return !tags.length || tags.every((tag) => entry.tags.includes(tag));
  });
  if (!query) return [...filtered].sort((a, b) => b.updatedAt - a.updatedAt);
  const scored: Array<{ entry: MemoryEntry; score: number }> = [];
  for (const entry of filtered) {
    const keyword = keywordScore(entry, query);
    let semantic = 0;
    if (options.semanticRanker) {
      try { const value = await options.semanticRanker(entry, query); if (Number.isFinite(value) && value > 0) semantic = Number(value); } catch { semantic = 0; }
    }
    const score = keyword + semantic;
    if (score > 0) scored.push({ entry, score });
  }
  return scored.sort((a, b) => b.score - a.score || b.entry.updatedAt - a.entry.updatedAt).map((item) => item.entry);
}

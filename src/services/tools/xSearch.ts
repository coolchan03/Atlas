/**
 * X search through xAI's built-in `x_search` tool (the Responses API). Ported from Hermes Agent's
 * plugins/web/xai/x_search.py: same request shape, filter validation, response parsing and retry rule.
 *
 * Read-only: it searches public X posts that xAI cites. It never signs in to the person's X account and never posts,
 * replies, likes or sends messages. It needs an xAI API key (saved in the operating system keychain). The key is checked
 * against api.x.ai only when the person runs a search. There is no public-page fallback: if xAI cannot answer, the tool
 * says so instead of scraping X.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Keychain from 'react-native-keychain';
import type { ToolDefinition } from './types';
import { notifyAvailabilityChanged } from '../../platform/availabilityEvents';

export const DEFAULT_XAI_BASE_URL = 'https://api.x.ai/v1';
export const DEFAULT_X_SEARCH_MODEL = 'grok-4.5';
export const MAX_X_HANDLES = 10;
const KEYCHAIN_SERVICE = 'ai.offgridmobile.xai';
const REQUEST_TIMEOUT_MS = 60_000;
const MAX_QUERY_CHARS = 2000;

export type XKeySaveStatus = 'idle' | 'saving' | 'saved' | 'error';

interface XSearchSettingsState {
  model: string;
  apiKey: string;
  /** How the last secure-store write ended. */
  keyStatus: XKeySaveStatus;
  /** Plain sentence shown when the secure store refused the key. */
  keyError: string | null;
  setModel: (model: string) => void;
  setKey: (key: string) => void;
  /** Writes the current key again and resolves true when the secure store accepted it. */
  saveKey: () => Promise<boolean>;
  loadSecureKey: () => Promise<void>;
}

// One writer at a time: fast typing only queues the latest value, so an older write can never land after a newer one.
let keyRevision = 0;
let pendingKeyWrite: { value: string; revision: number } | null = null;
let keyWriting = false;
let keyWaiters: Array<{ revision: number; resolve: (ok: boolean) => void }> = [];

function persistXKey(value: string): Promise<void> {
  const operation = value
    ? Keychain.setGenericPassword('xai', value, { service: KEYCHAIN_SERVICE, accessible: Keychain.ACCESSIBLE.WHEN_UNLOCKED })
    : Keychain.resetGenericPassword({ service: KEYCHAIN_SERVICE });
  return Promise.resolve(operation).then(() => undefined);
}

function resolveKeyWaiters(upTo: number, ok: boolean): void {
  const done = keyWaiters.filter((waiter) => waiter.revision <= upTo);
  keyWaiters = keyWaiters.filter((waiter) => waiter.revision > upTo);
  done.forEach((waiter) => waiter.resolve(ok));
}

function pumpKeyWrites(): void {
  if (keyWriting) return;
  keyWriting = true;
  void (async () => {
    try {
      while (pendingKeyWrite) {
        const job = pendingKeyWrite;
        pendingKeyWrite = null;
        try {
          await persistXKey(job.value);
          if (!pendingKeyWrite) useXSearchSettings.setState({ keyStatus: 'saved', keyError: null });
          resolveKeyWaiters(job.revision, true);
        } catch (error) {
          const reason = error instanceof Error ? error.message : String(error);
          if (!pendingKeyWrite) {
            useXSearchSettings.setState({ keyStatus: 'error', keyError: `Could not save the key in the secure store: ${reason}` });
          }
          resolveKeyWaiters(job.revision, false);
        }
      }
    } finally {
      keyWriting = false;
      if (pendingKeyWrite) pumpKeyWrites();
    }
  })();
}

/** Settings for X search. The key lives in the OS keychain; only the model name is in AsyncStorage. */
export const useXSearchSettings = create<XSearchSettingsState>()(
  persist(
    (set) => ({
      model: DEFAULT_X_SEARCH_MODEL,
      apiKey: '',
      keyStatus: 'idle',
      keyError: null,
      setModel: (model) => set({ model: model.trim() || DEFAULT_X_SEARCH_MODEL }),
      setKey: (key) => {
        const value = key.trim();
        keyRevision += 1;
        pendingKeyWrite = { value, revision: keyRevision };
        set({ apiKey: value, keyStatus: 'saving', keyError: null });
        pumpKeyWrites();
      },
      saveKey: () => new Promise<boolean>((resolve) => {
        const value = useXSearchSettings.getState().apiKey.trim();
        keyRevision += 1;
        const revision = keyRevision;
        pendingKeyWrite = { value, revision };
        keyWaiters.push({ revision, resolve });
        useXSearchSettings.setState({ keyStatus: 'saving', keyError: null });
        pumpKeyWrites();
      }),
      loadSecureKey: async () => {
        const startRevision = keyRevision;
        try {
          const credentials = await Keychain.getGenericPassword({ service: KEYCHAIN_SERVICE });
          // A key typed while the old value was being read must not be replaced by that older value.
          if (keyRevision !== startRevision) return;
          if (credentials) set({ apiKey: credentials.password });
        } catch {
          /* Keychain unavailable: keep the key in memory if it was set this session. */
        }
      },
    }),
    {
      name: 'atlas-x-search-settings',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({ model: state.model }),
      onRehydrateStorage: () => (state) => { void state?.loadSecureKey(); },
    },
  ),
);

export interface XSearchOptions {
  allowedHandles?: string[];
  excludedHandles?: string[];
  fromDate?: string;
  toDate?: string;
  imageUnderstanding?: boolean;
  videoUnderstanding?: boolean;
}

export interface XCitation {
  url: string;
  title: string;
  handle: string;
  postId: string;
}

export interface XSearchResult {
  query: string;
  model: string;
  answer: string;
  citations: XCitation[];
  degraded: boolean;
  filters: string[];
}

export interface XSearchDeps {
  apiKey?: string;
  baseUrl?: string;
  model?: string;
  fetchImpl?: typeof fetch;
  now?: () => Date;
}

function normalizeHandles(handles: string[] | undefined, field: string, max = MAX_X_HANDLES): string[] {
  const cleaned = (handles ?? []).map((h) => String(h ?? '').trim().replace(/^@/, '')).filter(Boolean);
  if (cleaned.length > max) throw new Error(`${field} takes at most ${max} handles.`);
  if (cleaned.some((h) => !/^[A-Za-z0-9_]{1,50}$/.test(h))) throw new Error(`${field} holds a name that is not an X handle.`);
  return cleaned;
}

function parseDay(value: string | undefined, field: string): string {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) throw new Error(`${field} must be a date written YYYY-MM-DD.`);
  const date = new Date(`${raw}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== raw) throw new Error(`${field} is not a real date.`);
  return raw;
}

/** Checks the filters and returns the clean options, or throws a sentence the person can act on. */
export function cleanXSearchOptions(options: XSearchOptions, now = new Date()): Required<Pick<XSearchOptions, 'allowedHandles' | 'excludedHandles' | 'fromDate' | 'toDate'>> & Pick<XSearchOptions, 'imageUnderstanding' | 'videoUnderstanding'> {
  const allowedHandles = normalizeHandles(options.allowedHandles, 'allowed_x_handles');
  const excludedHandles = normalizeHandles(options.excludedHandles, 'excluded_x_handles');
  if (allowedHandles.length && excludedHandles.length) {
    throw new Error('Use either allowed_x_handles or excluded_x_handles, not both.');
  }
  const fromDate = parseDay(options.fromDate, 'from_date');
  const toDate = parseDay(options.toDate, 'to_date');
  if (fromDate && toDate && fromDate > toDate) throw new Error(`from_date (${fromDate}) must be on or before to_date (${toDate}).`);
  const todayUtc = now.toISOString().slice(0, 10);
  if (fromDate && fromDate > todayUtc) throw new Error(`from_date (${fromDate}) is in the future. X search only finds posts from the past (today is ${todayUtc}).`);
  return {
    allowedHandles, excludedHandles, fromDate, toDate,
    imageUnderstanding: options.imageUnderstanding === true, videoUnderstanding: options.videoUnderstanding === true,
  };
}

/** The xAI Responses API request body for an X search. */
export function buildXSearchRequest(query: string, options: XSearchOptions = {}, deps: { model?: string; now?: Date } = {}): Record<string, unknown> {
  const text = query.trim();
  if (!text) throw new Error('Give a question to search for on X.');
  if (text.length > MAX_QUERY_CHARS) throw new Error(`The X search query is too long (limit ${MAX_QUERY_CHARS} characters).`);
  const clean = cleanXSearchOptions(options, deps.now ?? new Date());
  const tool: Record<string, unknown> = { type: 'x_search' };
  if (clean.allowedHandles.length) tool.allowed_x_handles = clean.allowedHandles;
  if (clean.excludedHandles.length) tool.excluded_x_handles = clean.excludedHandles;
  if (clean.fromDate) tool.from_date = clean.fromDate;
  if (clean.toDate) tool.to_date = clean.toDate;
  if (clean.imageUnderstanding) tool.enable_image_understanding = true;
  if (clean.videoUnderstanding) tool.enable_video_understanding = true;
  return { model: deps.model || DEFAULT_X_SEARCH_MODEL, input: [{ role: 'user', content: text }], tools: [tool], store: false };
}

function activeFilters(tool: Record<string, unknown>): string[] {
  return Object.keys(tool).filter((k) => k !== 'type' && k !== 'enable_image_understanding' && k !== 'enable_video_understanding');
}

/** The text of the model's answer from the Responses API payload. */
export function extractAnswerText(payload: Record<string, unknown>): string {
  const direct = String(payload.output_text ?? '').trim();
  if (direct) return direct;
  const parts: string[] = [];
  for (const item of (payload.output as Array<Record<string, unknown>> | undefined) ?? []) {
    if (item?.type !== 'message') continue;
    for (const content of (item.content as Array<Record<string, unknown>> | undefined) ?? []) {
      if (content?.type === 'output_text' || content?.type === 'text') {
        const text = String(content.text ?? '').trim();
        if (text) parts.push(text);
      }
    }
  }
  return parts.join('\n\n').trim();
}

/** Turns a citation URL into a handle and post id when it points at an X post. */
export function parsePostUrl(url: string): { handle: string; postId: string } {
  const m = /^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]{1,50})\/status\/(\d+)/i.exec(url);
  return m ? { handle: m[1], postId: m[2] } : { handle: '', postId: '' };
}

function asCitation(raw: unknown): XCitation | null {
  let url = '';
  let title = '';
  if (typeof raw === 'string') url = raw.trim();
  else if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    url = String(obj.url ?? '').trim();
    title = String(obj.title ?? '').trim();
  }
  if (!/^https?:\/\//i.test(url)) return null;
  return { url, title, ...parsePostUrl(url) };
}

/** Reads the answer and its citations (top-level citations plus inline url_citation notes), removing repeats. */
export function parseXSearchResponse(payload: Record<string, unknown>, filters: string[] = []): XSearchResult {
  const seen = new Set<string>();
  const citations: XCitation[] = [];
  const add = (raw: unknown): void => {
    const citation = asCitation(raw);
    if (!citation || seen.has(citation.url)) return;
    seen.add(citation.url);
    citations.push(citation);
  };
  const top = (payload.citations as unknown[] | undefined) ?? [];
  top.forEach(add);
  for (const item of (payload.output as Array<Record<string, unknown>> | undefined) ?? []) {
    if (item?.type !== 'message') continue;
    for (const content of (item.content as Array<Record<string, unknown>> | undefined) ?? []) {
      for (const note of (content.annotations as Array<Record<string, unknown>> | undefined) ?? []) {
        if (note?.type === 'url_citation') add({ url: note.url, title: note.title });
      }
    }
  }
  const answer = extractAnswerText(payload);
  const degraded = filters.length > 0 && citations.length === 0;
  return { query: String((payload.metadata as { query?: string } | undefined)?.query ?? ''), model: String(payload.model ?? ''), answer, citations, degraded, filters };
}

function httpErrorText(status: number, body: string): string {
  let detail = body.trim().slice(0, 400);
  try {
    const parsed = JSON.parse(body) as { error?: unknown; code?: string };
    const err = parsed.error;
    if (typeof err === 'string' && err.trim()) detail = err.trim();
    else if (err && typeof err === 'object') {
      const message = (err as { message?: unknown }).message;
      if (typeof message === 'string' && message.trim()) detail = message.trim();
    }
    const code = String(parsed.code ?? '');
    if (code && detail && !detail.includes(code)) detail = `${code}: ${detail}`;
  } catch { /* not JSON: keep the start of the body */ }
  const suffix = detail ? `: ${detail}` : '.';
  return `X search failed (HTTP ${status})${suffix}`;
}

async function postXai(body: Record<string, unknown>, deps: XSearchDeps): Promise<Record<string, unknown>> {
  const key = (deps.apiKey ?? useXSearchSettings.getState().apiKey).trim();
  if (!key) {
    throw new Error('X search needs an xAI API key. Add one in X search settings (it is kept in the operating system keychain).');
  }
  const base = (deps.baseUrl ?? DEFAULT_XAI_BASE_URL).replace(/\/+$/, '');
  const fetchImpl = deps.fetchImpl ?? fetch;
  let lastError = '';
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const response = await fetchImpl(`${base}/responses`, {
        method: 'POST', signal: controller.signal,
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const text = await response.text();
      if (!response.ok) {
        if (response.status >= 500 && attempt === 0) { lastError = httpErrorText(response.status, text); continue; }
        throw new Error(httpErrorText(response.status, text));
      }
      try { return JSON.parse(text) as Record<string, unknown>; } catch { throw new Error('X search returned an answer that was not JSON.'); }
    } catch (error) {
      if (error instanceof Error && /^X search failed/.test(error.message)) throw error;
      const aborted = error instanceof Error && error.name === 'AbortError';
      lastError = aborted ? 'X search timed out after 60 seconds.' : `X search could not connect: ${error instanceof Error ? error.message : String(error)}`;
      if (attempt === 1) break;
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error(lastError || 'X search gave no answer.');
}

/** Runs one X search. Filter problems, a missing key and network errors all throw a sentence the model can relay. */
export async function xSearch(query: string, options: XSearchOptions = {}, deps: XSearchDeps = {}): Promise<XSearchResult> {
  const model = deps.model ?? useXSearchSettings.getState().model ?? DEFAULT_X_SEARCH_MODEL;
  const body = buildXSearchRequest(query, options, { model, now: deps.now?.() ?? new Date() });
  const tool = (body.tools as Array<Record<string, unknown>>)[0];
  const filters = activeFilters(tool);
  const payload = await postXai(body, { ...deps, model });
  return { ...parseXSearchResponse(payload, filters), query: query.trim(), model };
}

function listArg(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((v) => String(v));
  if (typeof value === 'string') return value.split(',').map((v) => v.trim()).filter(Boolean);
  return [];
}

/** What the model reads back: the answer, then each cited post with its handle and link. */
export function formatXSearchResult(result: XSearchResult): string {
  const lines: string[] = [];
  if (result.answer) lines.push(result.answer);
  if (result.citations.length) {
    lines.push('', 'Cited posts:');
    result.citations.forEach((c, i) => {
      const who = c.handle ? `@${c.handle}` : c.url;
      const name = c.handle && c.url !== who ? ` (${c.url})` : '';
      const title = c.title ? ` — ${c.title}` : '';
      lines.push(`${i + 1}. ${who}${name}${title}`);
    });
  }
  if (!lines.length) lines.push('X search returned no answer and no cited posts. Try a shorter question or remove filters.');
  if (result.degraded) {
    lines.push('', `Note: no posts were cited with these filters (${result.filters.join(', ')}). The answer may come from the model's own knowledge, not from X. Treat it as unconfirmed.`);
  }
  return lines.join('\n');
}

/** Runs the x_search tool call. */
export async function runXSearchTool(args: Record<string, unknown>, deps: XSearchDeps = {}): Promise<string> {
  const query = String(args.query ?? '').trim();
  if (!query) throw new Error('Missing required parameter: query');
  const result = await xSearch(query, {
    allowedHandles: listArg(args.allowed_x_handles), excludedHandles: listArg(args.excluded_x_handles),
    fromDate: String(args.from_date ?? ''), toDate: String(args.to_date ?? ''),
    imageUnderstanding: args.enable_image_understanding === true || args.enable_image_understanding === 'true',
    videoUnderstanding: args.enable_video_understanding === true || args.enable_video_understanding === 'true',
  }, deps);
  return formatXSearchResult(result);
}

/** Tools for X search, spread into the tool list by registry.ts. */
export const X_SEARCH_TOOL_IDS = new Set(['x_search']);

export const X_SEARCH_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'x_search', name: 'x_search', displayName: 'Search X', icon: 'search', requiresNetwork: true,
    description: 'Search public X (Twitter) posts, profiles and threads through xAI\'s built-in X search, for current discussion or claims on X rather than general web pages. Read-only: it never signs in to the person\'s X account and never posts, replies, likes or sends messages. Needs an xAI API key in the X search settings. Results come with the answer and links to the posts that were cited; when filters are on and no posts come back, say the answer is unconfirmed.',
    parameters: {
      query: { type: 'string', description: 'What to look up on X', required: true },
      allowed_x_handles: { type: 'string', description: 'Optional X handles to include only (up to 10, comma separated, no @ needed)' },
      excluded_x_handles: { type: 'string', description: 'Optional X handles to leave out (up to 10, comma separated). Not with allowed_x_handles' },
      from_date: { type: 'string', description: 'Optional start date, YYYY-MM-DD' },
      to_date: { type: 'string', description: 'Optional end date, YYYY-MM-DD' },
      enable_image_understanding: { type: 'string', description: 'true to let xAI look at images in matching posts' },
      enable_video_understanding: { type: 'string', description: 'true to let xAI look at videos in matching posts' },
    },
  },
];

// xAI API key changes refresh mounted gates that depend on X search.
let xSearchKeyReady = useXSearchSettings.getState().apiKey.trim().length > 0;
useXSearchSettings.subscribe((state) => {
  const next = state.apiKey.trim().length > 0;
  if (next === xSearchKeyReady) return;
  xSearchKeyReady = next;
  notifyAvailabilityChanged();
});

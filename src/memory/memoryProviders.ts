/**
 * External memory providers, based on Hermes Agent's memory provider plugins. A provider stores facts and finds them
 * again for a later question. "On this device" keeps facts in Atlantis memory; Mem0 and Supermemory use their hosted
 * services with an API key; "Custom HTTP memory" calls a server the person runs. API keys are kept in the device
 * keychain. Every call fails soft: a provider that cannot be reached returns a short note, never an error in the chat.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Keychain from 'react-native-keychain';
import { logIgnored } from '../utils/logIgnored';

export type MemoryProviderId = 'local' | 'mem0' | 'supermemory' | 'custom';
export const MEMORY_PROVIDER_IDS: MemoryProviderId[] = ['local', 'mem0', 'supermemory', 'custom'];
const KEY_PROVIDERS: MemoryProviderId[] = ['mem0', 'supermemory', 'custom'];

export interface MemoryProviderInfo {
  id: MemoryProviderId;
  name: string;
  needs: 'none' | 'key' | 'url';
  note: string;
  /** Page where the person can get the provider API key, when one exists. */
  keyUrl?: string;
  keyLabel?: string;
}

export const MEMORY_PROVIDERS: MemoryProviderInfo[] = [
  { id: 'local', name: 'On this device', needs: 'none', note: 'Facts stay in Atlantis memory on this device. Nothing is sent to another service.' },
  { id: 'mem0', name: 'Mem0', needs: 'key', note: 'Mem0 hosted memory. Each recall sends the question to Mem0.', keyUrl: 'https://app.mem0.ai/dashboard/api-keys', keyLabel: 'Get a Mem0 API key' },
  { id: 'supermemory', name: 'Supermemory', needs: 'key', note: 'Supermemory hosted memory. Each person id gets its own space.', keyUrl: 'https://console.supermemory.ai/keys', keyLabel: 'Get a Supermemory API key' },
  { id: 'custom', name: 'Custom HTTP memory', needs: 'url', note: 'Your own memory server. It receives JSON with action "search" or "add" and returns a results list.' },
];

export const MEMORY_PROVIDER_DEFAULT_USER = 'atlas-user';

/** True when a provider has the key or address it needs before it can be used. */
export function memoryProviderReady(provider: MemoryProviderId, keys: Partial<Record<MemoryProviderId, string>>, customUrl: string): boolean {
  if (provider === 'local') return true;
  if (provider === 'custom') return /^https?:\/\//i.test(customUrl.trim());
  return (keys[provider] ?? '').trim().length > 0;
}

/** One remembered item found by a provider. */
export interface ExternalMemoryHit { text: string; source: string; score?: number }

/** What a provider needs to reach its service. */
export interface MemoryProviderConfig {
  provider: MemoryProviderId;
  userId: string;
  key: string;
  customUrl: string;
}

/** A memory service: facts go in with remember, and come back with recall. */
export interface MemoryProvider {
  id: MemoryProviderId;
  name: string;
  recall: (query: string, limit: number) => Promise<ExternalMemoryHit[]>;
  /** Saves one fact. May return a short note (for example "Already remembered."). */
  remember: (fact: string) => Promise<string | void>;
}

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

/** Calls the global fetch when it is used, so tests can replace fetch after import. */
const baseFetch: FetchLike = (url, init) => fetch(url, init);

const infoFor = (id: MemoryProviderId) => MEMORY_PROVIDERS.find((p) => p.id === id) ?? MEMORY_PROVIDERS[0];
const clampLimit = (limit: number): number => Math.max(1, Math.min(50, Math.trunc(Number(limit)) || 5));
const trimSlash = (url: string): string => url.trim().replace(/\/+$/, '');
const keyService = (id: MemoryProviderId): string => `ai.offgridmobile.memory.${id}`;

/** A short readable error for a note. Pure. */
export function errorText(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  return text.replace(/\s+/g, ' ').trim().slice(0, 200) || 'unknown error';
}

const REQUEST_TIMEOUT_MS = 15000;

interface PostOptions { headers: Record<string, string>; body: unknown; provider: string }

async function postJson(fetchImpl: FetchLike, url: string, options: PostOptions): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetchImpl(url, {
      method: 'POST', headers: options.headers, body: JSON.stringify(options.body), signal: controller.signal,
    });
    if (!res.ok) throw new Error(`${options.provider} returned HTTP ${res.status}.`);
    try { return await res.json(); } catch { return {}; }
  } finally {
    clearTimeout(timer);
  }
}

/** The list inside a provider reply: a bare list, or the first known list field. Pure. */
function listFrom(json: any): any[] {
  if (Array.isArray(json)) return json;
  for (const key of ['results', 'memories', 'data', 'items']) {
    if (Array.isArray(json?.[key])) return json[key];
  }
  return [];
}

/** The text of one reply item, whichever field the provider uses. Pure. */
function hitText(item: any): string {
  if (typeof item === 'string') return item.trim();
  for (const key of ['memory', 'text', 'content', 'chunk', 'fact']) {
    if (typeof item?.[key] === 'string' && item[key].trim()) return item[key].trim();
  }
  return '';
}

function toHits(json: any, limit: number, source: string): ExternalMemoryHit[] {
  const out: ExternalMemoryHit[] = [];
  for (const item of listFrom(json)) {
    const text = hitText(item);
    if (!text) continue;
    const score = Number(item?.score ?? item?.similarity);
    out.push(Number.isFinite(score) ? { text, source, score } : { text, source });
    if (out.length >= limit) break;
  }
  return out;
}

function jsonHeaders(auth?: { scheme: 'Token' | 'Bearer'; key: string }): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/json' };
  if (auth) headers.Authorization = `${auth.scheme} ${auth.key}`;
  return headers;
}

/** Mem0 hosted memory: v3 search and add, with the person id as the filter. */
export function mem0Provider(config: MemoryProviderConfig, fetchImpl: FetchLike = baseFetch): MemoryProvider {
  const headers = (): Record<string, string> => {
    if (!config.key.trim()) throw new Error('No Mem0 API key is set.');
    return jsonHeaders({ scheme: 'Token', key: config.key.trim() });
  };
  const userId = config.userId.trim() || MEMORY_PROVIDER_DEFAULT_USER;
  return {
    id: 'mem0', name: 'Mem0',
    recall: async (query, limit) => {
      const n = clampLimit(limit);
      const json = await postJson(fetchImpl, 'https://api.mem0.ai/v3/memories/search/', {
        headers: headers(), body: { query, filters: { user_id: userId }, limit: n }, provider: 'Mem0',
      });
      return toHits(json, n, 'Mem0');
    },
    remember: async (fact) => {
      await postJson(fetchImpl, 'https://api.mem0.ai/v3/memories/add/', {
        headers: headers(), body: { messages: [{ role: 'user', content: fact }], user_id: userId, infer: false }, provider: 'Mem0',
      });
    },
  };
}

/** Supermemory v5 memory API: one namespace per person id. */
export function supermemoryProvider(config: MemoryProviderConfig, fetchImpl: FetchLike = baseFetch): MemoryProvider {
  const headers = (): Record<string, string> => {
    if (!config.key.trim()) throw new Error('No Supermemory API key is set.');
    return jsonHeaders({ scheme: 'Bearer', key: config.key.trim() });
  };
  const raw = config.userId.trim() || MEMORY_PROVIDER_DEFAULT_USER;
  const namespace = encodeURIComponent(raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || MEMORY_PROVIDER_DEFAULT_USER);
  return {
    id: 'supermemory', name: 'Supermemory',
    recall: async (query, limit) => {
      const n = clampLimit(limit);
      const json = await postJson(fetchImpl, `https://api.supermemory.ai/ns/${namespace}/search`, {
        headers: headers(), body: { query, searchMode: 'memories', limit: n }, provider: 'Supermemory',
      });
      return toHits(json, n, 'Supermemory');
    },
    remember: async (fact) => {
      await postJson(fetchImpl, `https://api.supermemory.ai/ns/${namespace}/document`, {
        headers: headers(), body: { content: fact, metadata: { source: 'atlas', kind: 'remembered-fact' } }, provider: 'Supermemory',
      });
    },
  };
}

/** A person's own memory server: one URL for search and add, optional bearer token. */
export function customProvider(config: MemoryProviderConfig, fetchImpl: FetchLike = baseFetch): MemoryProvider {
  const url = trimSlash(config.customUrl);
  const headers = (): Record<string, string> => {
    if (!/^https?:\/\//i.test(url)) throw new Error('Set the custom memory URL, starting with http:// or https://.');
    const key = config.key.trim();
    return jsonHeaders(key ? { scheme: 'Bearer', key } : undefined);
  };
  const userId = config.userId.trim() || MEMORY_PROVIDER_DEFAULT_USER;
  return {
    id: 'custom', name: 'Custom HTTP memory',
    recall: async (query, limit) => {
      const n = clampLimit(limit);
      const json = await postJson(fetchImpl, url, {
        headers: headers(), body: { action: 'search', query, limit: n, user_id: userId }, provider: 'Custom HTTP memory',
      });
      return toHits(json, n, 'Custom HTTP memory');
    },
    remember: async (fact) => {
      await postJson(fetchImpl, url, {
        headers: headers(), body: { action: 'add', fact, user_id: userId }, provider: 'Custom HTTP memory',
      });
    },
  };
}

export interface LocalMemoryDeps {
  /** The saved facts on this device. Defaults to the About you memory list. */
  memories?: () => string[];
  /** Saves one fact on this device. Defaults to the remember tool's device store. */
  remember?: (fact: string) => Promise<string | void>;
}

const wordsOf = (text: string): string[] => text.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2);

/** "On this device": keyword recall over the saved memories, and the same save as the remember tool. Pure parts in. */
export function localMemoryProvider(deps: LocalMemoryDeps = {}): MemoryProvider {
  const getMemories = deps.memories ?? (() => {
    const { useAboutMe } = require('../stores/aboutMeStore') as typeof import('../stores/aboutMeStore');
    return useAboutMe.getState().memories;
  });
  const remember = deps.remember ?? (async (fact: string) => {
    const { rememberFact } = require('../atlasTools/deviceTools') as typeof import('../atlasTools/deviceTools');
    return rememberFact(fact);
  });
  return {
    id: 'local', name: 'On this device',
    recall: async (query, limit) => {
      const n = clampLimit(limit);
      const wanted = Array.from(new Set(wordsOf(query)));
      const facts = getMemories().filter((f) => typeof f === 'string' && f.trim());
      if (wanted.length === 0) return facts.slice(-n).reverse().map((text) => ({ text, source: 'This device' }));
      const scored = facts.map((text, index) => {
        const have = new Set(wordsOf(text));
        const score = wanted.filter((w) => have.has(w)).length;
        return { text, index, score };
      }).filter((row) => row.score > 0).sort((a, b) => b.score - a.score || b.index - a.index);
      return scored.slice(0, n).map((row) => ({ text: row.text, source: 'This device' }));
    },
    remember: (fact) => remember(fact),
  };
}

async function writeProviderKey(provider: MemoryProviderId, value: string): Promise<void> {
  const service = keyService(provider);
  if (value) await Keychain.setGenericPassword(provider, value, { service, accessible: Keychain.ACCESSIBLE.WHEN_UNLOCKED });
  else await Keychain.resetGenericPassword({ service });
}

/** Saves or removes one provider's key in the secure store. Rejects with a clear error when the store fails. */
export async function saveMemoryProviderKey(provider: MemoryProviderId, key: string): Promise<void> {
  const value = key.trim();
  if (provider === 'local') return;
  await writeProviderKey(provider, value);
  useMemoryProviderSettings.setState((s) => ({ keys: { ...s.keys, [provider]: value } }));
}

interface MemoryProviderState {
  provider: MemoryProviderId;
  userId: string;
  customUrl: string;
  /** Keys loaded from the keychain; not written to plain storage. */
  keys: Partial<Record<MemoryProviderId, string>>;
  setProvider: (provider: MemoryProviderId) => void;
  setUserId: (userId: string) => void;
  setCustomUrl: (url: string) => void;
  setKey: (provider: MemoryProviderId, key: string) => void;
  loadSecureKeys: () => Promise<void>;
}

/** Where memories are stored, kept on this device. Keys live in the keychain. */
export const useMemoryProviderSettings = create<MemoryProviderState>()(persist((set) => ({
  provider: 'local',
  userId: MEMORY_PROVIDER_DEFAULT_USER,
  customUrl: '',
  keys: {},
  setProvider: (provider) => set((s) => {
    if (!MEMORY_PROVIDER_IDS.includes(provider)) return { provider: 'local' };
    // A hosted provider cannot become active until its API key is saved; a custom server needs its URL.
    if (!memoryProviderReady(provider, s.keys, s.customUrl)) return s;
    return { provider };
  }),
  setUserId: (userId) => set({ userId: userId.trim().slice(0, 64) || MEMORY_PROVIDER_DEFAULT_USER }),
  setCustomUrl: (url) => set({ customUrl: trimSlash(url) }),
  setKey: (provider, key) => {
    const value = key.trim();
    set((s) => ({ keys: { ...s.keys, [provider]: value } }));
    if (provider === 'local') return;
    void writeProviderKey(provider, value).catch(() => { /* A keychain failure shows on the next recall or save. */ });
  },
  loadSecureKeys: async () => {
    const current = useMemoryProviderSettings.getState().keys;
    const restored: Partial<Record<MemoryProviderId, string>> = {};
    for (const provider of KEY_PROVIDERS) {
      const service = keyService(provider);
      try {
        const credentials = await Keychain.getGenericPassword({ service });
        if (credentials) restored[provider] = credentials.password;
        else if (current[provider]) {
          await Keychain.setGenericPassword(provider, current[provider]!, { service, accessible: Keychain.ACCESSIBLE.WHEN_UNLOCKED });
          restored[provider] = current[provider];
        }
      } catch (error) { logIgnored('memoryProviders.ts keychain')(error); }
    }
    const nextKeys = { ...current, ...restored };
    const state = useMemoryProviderSettings.getState();
    // A saved provider whose key or URL is gone must not stay active.
    useMemoryProviderSettings.setState(memoryProviderReady(state.provider, nextKeys, state.customUrl)
      ? { keys: nextKeys }
      : { keys: nextKeys, provider: 'local' });
  },
}), {
  name: 'atlas-memory-provider-v1',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({ provider: s.provider, userId: s.userId, customUrl: s.customUrl }),
  onRehydrateStorage: () => (state) => { void state?.loadSecureKeys(); },
}));

/** Builds the chosen provider. Pure apart from the injected fetch and local deps. */
export function providerFor(config: MemoryProviderConfig, options: { fetchImpl?: FetchLike; local?: LocalMemoryDeps } = {}): MemoryProvider {
  const fetchImpl = options.fetchImpl ?? baseFetch;
  if (config.provider === 'mem0') return mem0Provider(config, fetchImpl);
  if (config.provider === 'supermemory') return supermemoryProvider(config, fetchImpl);
  if (config.provider === 'custom') return customProvider(config, fetchImpl);
  return localMemoryProvider(options.local);
}

export interface MemoryDeps {
  fetchImpl?: FetchLike;
  local?: LocalMemoryDeps;
  /** Replaces the saved settings, for a caller that holds them already. */
  settings?: MemoryProviderConfig;
}

function activeConfig(deps: MemoryDeps): MemoryProviderConfig {
  if (deps.settings) return deps.settings;
  const st = useMemoryProviderSettings.getState();
  return { provider: st.provider, userId: st.userId, customUrl: st.customUrl, key: st.keys[st.provider] ?? '' };
}

export interface RecallOutcome { hits: ExternalMemoryHit[]; notes: string[]; provider: string }
export interface RememberOutcome { ok: boolean; note: string }

/** Finds remembered facts for a question. Never throws: a failure comes back as a note with no hits. */
export async function recallExternal(query: string, limit = 5, deps: MemoryDeps = {}): Promise<RecallOutcome> {
  const clean = query.trim();
  const config = activeConfig(deps);
  const name = infoFor(config.provider).name;
  if (!clean) return { hits: [], notes: [], provider: name };
  try {
    const provider = providerFor(config, { fetchImpl: deps.fetchImpl, local: deps.local });
    const hits = await provider.recall(clean, clampLimit(limit));
    return { hits, notes: [], provider: provider.name };
  } catch (error) {
    return { hits: [], notes: [`${name} memory recall failed: ${errorText(error)}`], provider: name };
  }
}

/** Saves one fact in the chosen provider. Never throws: a failure comes back as a note. */
export async function rememberExternal(fact: string, deps: MemoryDeps = {}): Promise<RememberOutcome> {
  const clean = fact.trim();
  if (!clean) return { ok: false, note: 'Nothing was saved: the fact is empty.' };
  const config = activeConfig(deps);
  const name = infoFor(config.provider).name;
  try {
    const provider = providerFor(config, { fetchImpl: deps.fetchImpl, local: deps.local });
    const reply = await provider.remember(clean);
    if (typeof reply === 'string' && reply.trim()) return { ok: true, note: reply.trim() };
    return { ok: true, note: config.provider === 'local' ? `Remembered on this device: ${clean}` : `Saved to ${name}.` };
  } catch (error) {
    return { ok: false, note: `${name} did not save the fact: ${errorText(error)}` };
  }
}

/**
 * Recalled facts as a short block for the system prompt, or an empty string when there is nothing to add. A failed
 * lookup adds nothing, so a memory service that is down never fills the prompt with errors.
 */
export async function externalMemoryPrompt(query: string, limit = 4, deps: MemoryDeps = {}): Promise<string> {
  // The app's own local memory already goes into the prompt (agentPrompt.ts). Do not add the same facts twice.
  if (!deps.settings && useMemoryProviderSettings.getState().provider === 'local') return '';
  const outcome = await recallExternal(query, limit, deps);
  if (outcome.hits.length === 0) return '';
  const lines = outcome.hits.map((hit) => `- ${hit.text}`);
  return `MEMORY FROM ${outcome.provider.toUpperCase()} (found for this message; use only when it fits):\n${lines.join('\n')}`;
}

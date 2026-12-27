import { logIgnored } from '../../utils/logIgnored';
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Keychain from 'react-native-keychain';

/**
 * Atlas: choose where the web_search tool gets results from.
 * API keys use OS Keychain; non-secret settings use AsyncStorage. If the chosen provider fails,
 * the built-in metasearch, DuckDuckGo and then Brave are tried so search keeps working.
 */
export type SearchProvider = 'meta' | 'local' | 'brave' | 'duckduckgo' | 'searxng' | 'exa' | 'parallel' | 'tavily';

export interface SearchProviderInfo {
  id: SearchProvider;
  name: string;
  needs: 'none' | 'url' | 'key';
  note: string;
  /** Page where the person can make the API key. Only keyed providers have one. */
  keyUrl?: string;
  keyLabel?: string;
}

export const PROVIDERS: SearchProviderInfo[] = [
  { id: 'meta', name: 'Built-in metasearch', needs: 'none', note: 'Like SearXNG, but inside the app: asks Bing, Google News, DuckDuckGo, Brave, Mojeek and Wikipedia at the same time and merges the results. No server, no key.' },
  { id: 'local', name: 'Local SearXNG', needs: 'none', note: 'SearXNG running on this PC (Windows app). Set it up once below; Atlantis starts it when you search and uses the built-in metasearch when it is off.' },
  { id: 'searxng', name: 'SearXNG server', needs: 'url', note: 'Your own or a public SearXNG server. JSON output must be enabled on the server (search.formats: json).' },
  { id: 'duckduckgo', name: 'DuckDuckGo', needs: 'none', note: 'Free, no key.' },
  { id: 'brave', name: 'Brave (web page)', needs: 'none', note: 'Free, no key. The original built-in search.' },
  { id: 'exa', name: 'Exa (AI search)', needs: 'key', note: 'Returns page text, good for AI answers.', keyUrl: 'https://dashboard.exa.ai', keyLabel: 'Get Exa API key' },
  { id: 'parallel', name: 'Parallel (AI search)', needs: 'key', note: 'Returns relevant excerpts.', keyUrl: 'https://platform.parallel.ai', keyLabel: 'Get Parallel API key' },
  { id: 'tavily', name: 'Tavily (AI search)', needs: 'key', note: 'Returns page content from the Tavily search API.', keyUrl: 'https://app.tavily.com', keyLabel: 'Get Tavily API key' },
];

/** True when the provider can only run with an API key. */
export function searchProviderNeedsKey(provider: SearchProvider): boolean {
  return PROVIDERS.some((item) => item.id === provider && item.needs === 'key');
}

/** True when the provider is free or its key is saved. */
export function searchProviderReady(provider: SearchProvider, keys: Partial<Record<SearchProvider, string>> = useSearchSettings.getState().keys): boolean {
  return !searchProviderNeedsKey(provider) || !!keys[provider]?.trim();
}

interface SearchSettings {
  provider: SearchProvider;
  searxngUrl: string;
  keys: Partial<Record<SearchProvider, string>>;
  results: number;
  /** Chooses a provider. Returns false when a keyed provider has no key yet. */
  setProvider: (p: SearchProvider) => boolean;
  setSearxngUrl: (u: string) => void;
  setKey: (p: SearchProvider, k: string) => void;
  loadSecureKeys: () => Promise<void>;
  setResults: (n: number) => void;
}

export const useSearchSettings = create<SearchSettings>()(
  persist(
    (set) => ({
      provider: 'meta',
      searxngUrl: '',
      keys: {},
      results: 5,
      setProvider: (provider) => {
        if (!PROVIDERS.some((item) => item.id === provider)) return false;
        if (!searchProviderReady(provider)) return false;
        set({ provider });
        return true;
      },
      setSearxngUrl: (searxngUrl) => set({ searxngUrl: searxngUrl.trim().replace(/\/+$/, '') }),
      setKey: (p, k) => {
        const value = k.trim();
        set((s) => ({
          keys: { ...s.keys, [p]: value },
          // Clearing the key of the chosen provider turns it off and returns to the free built-in search.
          provider: s.provider === p && !value ? 'meta' : s.provider,
        }));
        const service = `ai.offgridmobile.search.${p}`;
        const operation = value
          ? Keychain.setGenericPassword(p, value, { service, accessible: Keychain.ACCESSIBLE.WHEN_UNLOCKED })
          : Keychain.resetGenericPassword({ service });
        operation.catch(() => { /* Secure storage failure is surfaced on next search. */ });
      },
      loadSecureKeys: async () => {
        const current = useSearchSettings.getState().keys;
        const restored: Partial<Record<SearchProvider, string>> = {};
        for (const p of ['exa', 'parallel', 'tavily'] as SearchProvider[]) {
          const service = `ai.offgridmobile.search.${p}`;
          try {
            const credentials = await Keychain.getGenericPassword({ service });
            if (credentials) restored[p] = credentials.password;
            else if (current[p]) {
              await Keychain.setGenericPassword(p, current[p]!, { service, accessible: Keychain.ACCESSIBLE.WHEN_UNLOCKED });
              restored[p] = current[p];
            }
          } catch (_error) { /* Avoid losing existing credentials if Keychain is unavailable. */ logIgnored('webSearchProviders.ts line 65')(_error); }
        }
        const keys = { ...current, ...restored };
        const selected = useSearchSettings.getState().provider;
        useSearchSettings.setState({ keys, ...(searchProviderReady(selected, keys) ? {} : { provider: 'meta' as SearchProvider }) });
      },
      setResults: (results) => set({ results }),
    }),
    { name: 'atlas-search-settings', storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({ provider: state.provider, searxngUrl: state.searxngUrl, results: state.results }),
      onRehydrateStorage: () => (state) => { void state?.loadSecureKeys(); },
    },
  ),
);

export type WebResult = { title: string; snippet: string; url?: string };

const UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';

async function timed(url: string, init: RequestInit = {}, ms = 12000): Promise<Response> {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), ms);
  try {
    const r = await fetch(url, { ...init, signal: c.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r;
  } finally {
    clearTimeout(t);
  }
}

const decode = (s: string) =>
  s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&nbsp;/g, ' ');
const strip = (s: string) => decode(s.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
const cut = (s: string, n = 600) => (s.length > n ? `${s.slice(0, n)}…` : s);

async function searxng(q: string, n: number, address?: string): Promise<WebResult[]> {
  const base = address ?? useSearchSettings.getState().searxngUrl;
  if (!base) throw new Error('No SearXNG address set (Tools screen).');
  const r = await timed(`${base}/search?q=${encodeURIComponent(q)}&format=json`, { headers: { Accept: 'application/json', 'User-Agent': UA } });
  const j: any = await r.json();
  return (j.results || []).slice(0, n).map((x: any) => ({ title: x.title || x.url, url: x.url, snippet: cut(x.content || '') }));
}

/** A bot check or captcha page instead of results (DuckDuckGo and Mojeek now show these to many apps). */
const BLOCKED_PAGE = /\banomaly\b|<title>\s*(?:captcha|challenge)|challenge-form|captcha__|verify you are human|unusual traffic/i;

async function duckduckgo(q: string, n: number): Promise<WebResult[]> {
  const r = await timed(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}`, { headers: { 'User-Agent': UA, Accept: 'text/html' } });
  const html = await r.text();
  const out: WebResult[] = [];
  const blocks = html.split(/class="result__body"|class="result results_links/).slice(1);
  for (const b of blocks) {
    if (out.length >= n) break;
    const a = b.match(/class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/);
    if (!a) continue;
    let url = decode(a[1]);
    const ud = url.match(/[?&]uddg=([^&]+)/);
    if (ud) url = decodeURIComponent(ud[1]);
    if (url.startsWith('//')) url = `https:${url}`;
    if (/duckduckgo\.com\/y\.js/.test(url)) continue; // ads
    const sn = b.match(/class="result__snippet"[^>]*>([\s\S]*?)<\/a>/);
    out.push({ title: strip(a[2]), url, snippet: sn ? strip(sn[1]) : '' });
  }
  if (out.length === 0 && BLOCKED_PAGE.test(html)) throw new Error('DuckDuckGo blocked the request (bot check)');
  return out;
}

/** Clean text from an RSS title or description (Google News wraps its description in escaped HTML). */
const rssText = (s: string) => strip(decode(s));

/** One RSS feed as search results (the first `n` items with a web link). */
async function rssSearch(url: string, n: number): Promise<WebResult[]> {
  const r = await timed(url, { headers: { 'User-Agent': UA, Accept: 'application/rss+xml, application/xml, text/xml' } });
  const xml = await r.text();
  const out: WebResult[] = [];
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    if (out.length >= n) break;
    const body = m[1];
    const field = (tag: string) => body.match(new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`))?.[1] ?? '';
    const link = decode(field('link').trim());
    const title = rssText(field('title'));
    if (!/^https?:\/\//.test(link) || !title) continue;
    out.push({ title, url: link, snippet: cut(rssText(field('description'))) });
  }
  return out;
}

/** Bing's own RSS results page: the general web engine that still answers without a key or a captcha. */
const bing = (q: string, n: number) => rssSearch(`https://www.bing.com/search?format=rss&q=${encodeURIComponent(q)}`, n);

/** Questions about something happening now (news, weather, prices, scores) also ask Google News. */
const ASKS_NEWS = /\b(today|tonight|tomorrow|yesterday|latest|news|breaking|current|currently|now|live|update|updates|weather|forecast|storm|storms|hurricane|tornado|flood|warning|watch|alert|price|prices|stock|market|score|game|match|election|vote|2025|2026|2027|this (week|month|year))\b/i;
const googleNews = (q: string, n: number) => rssSearch(`https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=en-US&gl=US&ceid=US:en`, n);

async function exa(q: string, n: number): Promise<WebResult[]> {
  const key = useSearchSettings.getState().keys.exa;
  if (!key) throw new Error('No Exa API key set.');
  const r = await timed('https://api.exa.ai/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': key },
    body: JSON.stringify({ query: q, numResults: n, contents: { text: { maxCharacters: 800 } } }),
  }, 20000);
  const j: any = await r.json();
  return (j.results || []).map((x: any) => ({ title: x.title || x.url, url: x.url, snippet: cut(x.text || (x.highlights || []).join(' ') || '') }));
}

async function parallel(q: string, n: number): Promise<WebResult[]> {
  const key = useSearchSettings.getState().keys.parallel;
  if (!key) throw new Error('No Parallel API key set.');
  const r = await timed('https://api.parallel.ai/v1/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': key },
    body: JSON.stringify({ objective: q, search_queries: [q], mode: 'fast' }),
  }, 20000);
  const j: any = await r.json();
  return (j.results || []).slice(0, n).map((x: any) => ({ title: x.title || x.url, url: x.url, snippet: cut((x.excerpts || []).join(' ')) }));
}

async function tavily(q: string, n: number): Promise<WebResult[]> {
  const key = useSearchSettings.getState().keys.tavily;
  if (!key) throw new Error('No Tavily API key set.');
  const r = await timed('https://api.tavily.com/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({ query: q, max_results: n }),
  }, 20000);
  const j: any = await r.json();
  return (j.results || []).map((x: any) => ({ title: x.title || x.url, url: x.url, snippet: cut(x.content || '') }));
}

async function mojeek(q: string, n: number): Promise<WebResult[]> {
  const r = await timed(`https://www.mojeek.com/search?q=${encodeURIComponent(q)}`, { headers: { 'User-Agent': UA, Accept: 'text/html' } });
  const html = await r.text();
  const out: WebResult[] = [];
  const blocks = html.split(/<li class="r\d*"|<li class="r /).slice(1);
  for (const b of blocks) {
    if (out.length >= n) break;
    const a = b.match(/<a[^>]*class="title"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/) || b.match(/<h2>\s*<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/);
    if (!a) continue;
    const sn = b.match(/<p class="s">([\s\S]*?)<\/p>/);
    out.push({ title: strip(a[2]), url: decode(a[1]), snippet: sn ? strip(sn[1]) : '' });
  }
  if (out.length === 0 && BLOCKED_PAGE.test(html)) throw new Error('Mojeek blocked the request (bot check)');
  return out;
}

async function wikipedia(q: string, n: number): Promise<WebResult[]> {
  const r = await timed(`https://en.wikipedia.org/w/api.php?action=query&list=search&format=json&srlimit=${Math.min(n, 3)}&srsearch=${encodeURIComponent(q)}`, { headers: { 'User-Agent': 'OffGridAtlas/1.0' } });
  const j: any = await r.json();
  return (j.query?.search || []).map((x: any) => ({
    title: `${x.title} - Wikipedia`,
    url: `https://en.wikipedia.org/wiki/${encodeURIComponent(String(x.title).replace(/ /g, '_'))}`,
    snippet: strip(x.snippet || ''),
  }));
}

const norm = (u?: string) =>
  (u || '').toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/[?#].*$/, '').replace(/\/+$/, '');

/** SearXNG-style: query several engines in parallel, merge, dedupe, rank by agreement. */
async function meta(q: string, n: number, braveFallback?: (q: string) => Promise<WebResult[]>): Promise<WebResult[]> {
  const engines: [string, Promise<WebResult[]>][] = [];
  // News questions put Google News first: its headlines are dated and on topic, where a web engine may match a single word.
  if (ASKS_NEWS.test(q)) engines.push(['Google News', googleNews(q, 8)]);
  engines.push(['Bing', bing(q, 8)], ['DuckDuckGo', duckduckgo(q, 8)], ['Mojeek', mojeek(q, 8)], ['Wikipedia', wikipedia(q, 3)]);
  if (braveFallback) engines.push(['Brave', braveFallback(q)]);
  const settled = await Promise.allSettled(engines.map((e) => e[1]));
  // Every engine failed (offline, blocked): report the failure instead of "no results".
  if (settled.every((r) => r.status === 'rejected')) {
    const first = settled[0] as PromiseRejectedResult;
    throw new Error(String(first.reason?.message || first.reason || 'all search engines failed'));
  }
  const merged = new Map<string, WebResult & { score: number; engines: string[] }>();
  settled.forEach((res, ei) => {
    if (res.status !== 'fulfilled' || !Array.isArray(res.value)) return;
    res.value.forEach((r, rank) => {
      const key = norm(r.url) || r.title.toLowerCase();
      const cur = merged.get(key);
      const add = 1 / (rank + 1);
      if (cur) {
        cur.score += add + 0.5; // found by more than one engine = more trustworthy
        cur.engines.push(engines[ei][0]);
        if (r.snippet.length > cur.snippet.length) cur.snippet = r.snippet;
      } else {
        merged.set(key, { ...r, score: add, engines: [engines[ei][0]] });
      }
    });
  });
  return [...merged.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, n)
    .map((r) => ({ title: r.title, url: r.url, snippet: `${r.snippet}${r.snippet ? ' ' : ''}(found by ${r.engines.join(', ')})` }));
}

/** SearXNG on this PC: the Windows app starts it if needed (desktop/lib/searxng.cjs), then it is asked like any SearXNG server. */
async function local(q: string, n: number): Promise<WebResult[]> {
  const { callDesktop } = require('../../windowsHost/host') as typeof import('../../windowsHost/host');
  type LocalStatus = { url: string; running: boolean; installed?: boolean; installing?: boolean };
  // Setup installs Python and SearXNG and can take several minutes, which is longer than one search may wait.
  // Say so at once, so the search falls back to the built-in metasearch instead of timing out.
  const status = await callDesktop<LocalStatus>('searxng:status');
  if (status?.installing) throw new Error('Local SearXNG is still being set up. Try again in a few minutes.');
  if (status && status.installed === false) throw new Error('Local SearXNG is not set up yet. Set it up under Web search.');
  const ready = status?.running ? status : await callDesktop<LocalStatus>('searxng:start');
  return searxng(q, n, ready.url);
}

const RUNNERS: Partial<Record<SearchProvider, (q: string, n: number) => Promise<WebResult[]>>> = {
  searxng: (q, n) => searxng(q, n), local, duckduckgo, exa, parallel, tavily,
};

/**
 * Search with the chosen provider; on failure or no results fall back to DuckDuckGo,
 * then to the built-in Brave page search (`braveFallback`).
 */
export async function searchWeb(q: string, braveFallback: (q: string) => Promise<WebResult[]>): Promise<{ results: WebResult[]; provider: string; notes: string[] }> {
  const { provider, results: n, keys } = useSearchSettings.getState();
  const notes: string[] = [];
  // A keyed provider cannot run without its key. Never call it; use the free built-in search and say why.
  const keyMissing = searchProviderNeedsKey(provider) && !searchProviderReady(provider, keys);
  const chosen: SearchProvider = keyMissing ? 'meta' : provider;
  if (keyMissing) {
    const item = PROVIDERS.find((entry) => entry.id === provider);
    notes.push(`${item?.name ?? provider}: no ${item?.keyLabel?.replace(/^Get /, '').replace(/ API key$/, '') || 'API'} key saved, so Atlantis used Built-in metasearch instead.`);
  }
  // Privacy: a provider you chose on purpose (your own SearXNG, or a keyed AI search) never silently
  // hands the query to someone else. The free public engines back each other up.
  const order: SearchProvider[] = (
    chosen === 'meta' ? ['meta']
      : chosen === 'local' ? ['local', 'meta'] // both stay on engines the person already chose: SearXNG's own, then the same kind inside the app
      : chosen === 'duckduckgo' ? ['duckduckgo', 'brave', 'meta']
        : chosen === 'brave' ? ['brave', 'duckduckgo', 'meta']
          : [chosen]
  ) as SearchProvider[];
  for (const p of order) {
    try {
      const res = p === 'brave' ? await braveFallback(q) : p === 'meta' ? await meta(q, n, braveFallback) : await RUNNERS[p]!(q, n);
      if (res.length) return { results: res.slice(0, n), provider: p, notes };
      notes.push(`${p}: no results`);
    } catch (e: any) {
      notes.push(`${p}: ${String(e?.message || e).slice(0, 80)}`);
    }
  }
  return { results: [], provider: chosen, notes };
}

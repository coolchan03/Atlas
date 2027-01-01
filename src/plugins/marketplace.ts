/** Plugin marketplace catalog model: parse, search, filter, show install/update states and permission summaries. */
import { compareSemver } from './semver';
import { manifestPermissionLabels, validatePluginManifest } from './manifest';
import type { PluginRegistry, PluginOperationOptions, PluginOperationResult } from './registry';
import type { InstalledPlugin, PluginKind, PluginManifest } from './types';

export type MarketplaceSource = 'builtin' | 'local' | 'remote';
export const MARKETPLACE_SOURCES: readonly MarketplaceSource[] = ['builtin', 'local', 'remote'];

export interface MarketplaceEntry {
  manifest: PluginManifest;
  category: string;
  source: MarketplaceSource;
  author?: string;
  homepage?: string;
  tags: string[];
  publishedAt?: string;
  packageBytes?: string;
}

export interface MarketplaceRejected {
  index: number;
  reason: string;
}

export interface MarketplaceCatalog {
  entries: MarketplaceEntry[];
  rejected: MarketplaceRejected[];
  warnings: string[];
}

export interface MarketplaceSummary {
  id: string;
  manifest: PluginManifest;
  category: string;
  source: MarketplaceSource;
  author?: string;
  homepage?: string;
  tags: string[];
  state: 'not-installed' | 'installed' | 'update-available';
  installedVersion?: string;
  enabled?: boolean;
  permissions: string[];
  permissionLine: string;
  secretCount: number;
  toolCount: number;
  eventCount: number;
  signed: boolean;
  trustNote: string;
}

const SOURCES = new Set<string>(MARKETPLACE_SOURCES);
const KINDS: PluginKind[] = ['tool', 'skill', 'channel', 'connector', 'workflow', 'ui'];
const MAX_ENTRIES = 200;

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function clean(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function httpUrl(value: unknown): string | undefined {
  const url = clean(value, 500);
  return /^https?:\/\/[^\s]+$/i.test(url) ? url : undefined;
}

function parseEntry(raw: unknown, index: number, fallbackSource: MarketplaceSource): MarketplaceEntry | MarketplaceRejected {
  if (!isRecord(raw)) return { index, reason: 'Entry must be an object.' };
  const manifestSource = raw.manifest ?? raw;
  const validated = validatePluginManifest(manifestSource);
  if (!validated.ok) return { index, reason: validated.errors[0] ?? 'Invalid manifest.' };
  const source = fallbackSource === 'remote' ? 'remote'
    : typeof raw.source === 'string' && SOURCES.has(raw.source) ? raw.source as MarketplaceSource : fallbackSource;
  const tags = Array.isArray(raw.tags) ? Array.from(new Set(raw.tags.map((tag) => clean(tag, 24)).filter(Boolean))).slice(0, 12) : [];
  return {
    manifest: validated.manifest,
    category: clean(raw.category, 40).toLowerCase() || 'uncategorized',
    source,
    tags,
    ...(clean(raw.author, 80) ? { author: clean(raw.author, 80) } : {}),
    ...(httpUrl(raw.homepage) ? { homepage: httpUrl(raw.homepage) } : {}),
    ...(raw.publishedAt && Number.isFinite(Date.parse(String(raw.publishedAt))) ? { publishedAt: String(raw.publishedAt) } : {}),
    ...(typeof raw.packageBytes === 'string' && raw.packageBytes.length <= 200_000 ? { packageBytes: raw.packageBytes } : {}),
  };
}

/** Reads a local or fetched catalog. Invalid entries are rejected with a reason instead of being half-installed. */
export function parseMarketplaceCatalog(raw: unknown, options: { source?: MarketplaceSource } = {}): MarketplaceCatalog {
  const fallbackSource = options.source ?? 'local';
  const list = Array.isArray(raw) ? raw : isRecord(raw) && Array.isArray(raw.entries) ? raw.entries
    : isRecord(raw) && Array.isArray(raw.plugins) ? raw.plugins : null;
  if (!list) return { entries: [], rejected: [], warnings: ['The marketplace catalog must be a list of plugins.'] };
  const entries: MarketplaceEntry[] = [];
  const rejected: MarketplaceRejected[] = [];
  const warnings: string[] = [];
  const seen = new Set<string>();
  list.forEach((item, index) => {
    if (entries.length >= MAX_ENTRIES) return;
    const result = parseEntry(item, index, fallbackSource);
    if ('reason' in result) { rejected.push(result); return; }
    if (seen.has(result.manifest.id)) { warnings.push(`Duplicate listing skipped: ${result.manifest.id}`); return; }
    seen.add(result.manifest.id);
    entries.push(result);
  });
  if (list.length > MAX_ENTRIES) warnings.push(`Only the first ${MAX_ENTRIES} marketplace entries were kept.`);
  if (rejected.length) warnings.push(`${rejected.length} marketplace entr${rejected.length === 1 ? 'y was' : 'ies were'} skipped.`);
  return { entries, rejected, warnings };
}

export interface MarketplaceFetcherResult {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}

export type MarketplaceFetcher = (url: string, init?: { headers?: Record<string, string>; signal?: AbortSignal }) => Promise<MarketplaceFetcherResult>;

/** Fetches a remote catalog with an injectable fetch, so tests never touch the network. */
export async function fetchMarketplaceCatalog(url: string, fetcher: MarketplaceFetcher, options: { signal?: AbortSignal } = {}): Promise<MarketplaceCatalog> {
  const cleanUrl = url.trim();
  if (!/^https?:\/\/[^\s]+$/i.test(cleanUrl)) throw new Error('The marketplace address must start with https:// or http://.');
  let response: MarketplaceFetcherResult;
  try {
    response = await fetcher(cleanUrl, { headers: { accept: 'application/json' }, ...(options.signal ? { signal: options.signal } : {}) });
  } catch (error) {
    throw new Error(`Could not reach the marketplace: ${error instanceof Error ? error.message : 'network error'}`);
  }
  if (!response.ok) throw new Error(`The marketplace answered HTTP ${response.status}.`);
  let body: unknown;
  try { body = await response.json(); } catch { throw new Error('The marketplace sent an invalid JSON catalog.'); }
  return parseMarketplaceCatalog(body, { source: 'remote' });
}

export interface MarketplaceFilters {
  query?: string;
  category?: string;
  kind?: PluginKind;
  source?: MarketplaceSource;
}

export function marketplaceEntriesFor(entries: readonly MarketplaceEntry[], installed: readonly InstalledPlugin[], filters: MarketplaceFilters = {}): MarketplaceSummary[] {
  const query = (filters.query ?? '').trim().toLowerCase();
  const byId = new Map(installed.map((plugin) => [plugin.manifest.id, plugin]));
  return entries
    .filter((entry) => {
      if (filters.kind && entry.manifest.kind !== filters.kind) return false;
      if (filters.source && entry.source !== filters.source) return false;
      if (filters.category && entry.category !== filters.category.toLowerCase()) return false;
      if (!query) return true;
      const haystack = [entry.manifest.id, entry.manifest.name, entry.manifest.description, entry.category, entry.author ?? '', ...entry.tags].join(' ').toLowerCase();
      return query.split(/\s+/).every((word) => haystack.includes(word));
    })
    .map((entry) => summarizeMarketplaceEntry(entry, byId.get(entry.manifest.id)));
}

export function summarizeMarketplaceEntry(entry: MarketplaceEntry, installed?: InstalledPlugin): MarketplaceSummary {
  let state: MarketplaceSummary['state'] = 'not-installed';
  if (installed) {
    let newer = false;
    try { newer = compareSemver(entry.manifest.version, installed.manifest.version) > 0; } catch { newer = false; }
    state = newer ? 'update-available' : 'installed';
  }
  const signed = !!entry.manifest.signature;
  const permissions = manifestPermissionLabels(entry.manifest);
  return {
    id: entry.manifest.id, manifest: entry.manifest, category: entry.category, source: entry.source,
    ...(entry.author ? { author: entry.author } : {}), ...(entry.homepage ? { homepage: entry.homepage } : {}),
    tags: [...entry.tags], state,
    ...(installed ? { installedVersion: installed.manifest.version, enabled: installed.enabled } : {}),
    permissions, permissionLine: permissions.join(' · ') || 'No extra permissions',
    secretCount: entry.manifest.secrets.length, toolCount: entry.manifest.tools.length, eventCount: entry.manifest.events.length,
    signed,
    trustNote: signed ? 'Signature present. It is checked on install; a package is never assumed verified.' : 'Unsigned package. Install is rejected when signatures are required.',
  };
}

/** Installs or updates one marketplace entry through the plugin registry. Consent and signature rules still apply. */
export async function installMarketplaceEntry(entry: MarketplaceEntry, registry: PluginRegistry, options: PluginOperationOptions = {}): Promise<PluginOperationResult> {
  const packageBytes = options.packageBytes ?? entry.packageBytes;
  const nextOptions: PluginOperationOptions = { ...options, ...(packageBytes !== undefined ? { packageBytes } : {}) };
  return registry.get(entry.manifest.id)
    ? registry.updatePlugin(entry.manifest, nextOptions)
    : registry.installPlugin(entry.manifest, nextOptions);
}

export const DEFAULT_MARKETPLACE_CATALOG: readonly MarketplaceEntry[] = [];
export { KINDS as MARKETPLACE_KINDS };

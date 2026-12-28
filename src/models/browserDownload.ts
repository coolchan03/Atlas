/**
 * MODEL-05 · Browser download escape route — pure rules, no React Native imports.
 *
 * The catalog, the active queue, dependency views and failure views share this module so
 * every surface shows the same file facts, opens public links only, never copies tokens,
 * and checks an imported file before it can be registered.
 */
import { formatBytes } from '../utils/formatBytes';
import type { ModelFile } from '../types';
import type { DownloadEntry } from '../utils/downloadStatus';

export type SourceRole = 'main' | 'shard' | 'vision' | 'encoder' | 'decoder' | 'support';
export type SourceModelType = 'text' | 'image' | 'tts' | 'stt';

export interface SourceShard {
  name: string;
  sizeBytes: number;
  downloadUrl: string;
  sha256?: string;
}

export interface DownloadSourceInfo {
  /** Stable row key. */
  key: string;
  modelId: string;
  modelType: SourceModelType;
  fileName: string;
  publisher: string;
  host: string;
  revision: string;
  sizeBytes: number;
  /** Public publisher/model page. */
  pageUrl: string;
  /** Public page for the exact file, when known. */
  sourceUrl: string;
  /** Public direct download link, with tokens removed. */
  downloadUrl: string;
  gated: boolean;
  sha256?: string;
  role: SourceRole;
  quantization?: string;
  shards?: SourceShard[];
}

export interface ParsedHuggingFaceLink {
  repoId: string;
  revision: string;
  path: string;
  kind: 'root' | 'tree' | 'resolve' | 'blob' | 'raw';
  direct: boolean;
}

const HF_HOSTS = new Set(['huggingface.co', 'www.huggingface.co', 'hf.co']);
const SENSITIVE_QUERY = /^(token|access_token|auth|authorization|sig|signature|expires|exp|key|api_key|apikey|download_token|policy|key-pair-id|x-amz-.*|x-goog-.*)$/i;

function safeDecode(part: string): string {
  try { return decodeURIComponent(part); } catch { return part; }
}

export function isHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url.trim());
    return (parsed.protocol === 'https:' || parsed.protocol === 'http:') && !!parsed.hostname;
  } catch { return false; }
}

export function hostOf(url: string): string {
  const text = (url || '').trim();
  if (!text) return '';
  try {
    const parsed = new URL(text);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    return parsed.hostname.toLowerCase().replace(/^www\./, '');
  } catch { return ''; }
}

/** True for a Hugging Face gated flag (`true`, `'auto'`, `'manual'`) and false for public ones. */
export function isGatedValue(value: unknown): boolean {
  if (value === true) return true;
  if (typeof value === 'string') {
    const text = value.trim().toLowerCase();
    return text !== '' && text !== 'false' && text !== 'no' && text !== 'none';
  }
  return false;
}

/** Parses huggingface.co (or hf.co) model, tree, blob, raw and resolve links. */
export function parseHuggingFaceLink(url: string): ParsedHuggingFaceLink | null {
  const text = (url || '').trim();
  if (!text) return null;
  let parsed: URL;
  try { parsed = new URL(text); } catch { return null; }
  if (!HF_HOSTS.has(parsed.hostname.toLowerCase())) return null;
  const segments = parsed.pathname.split('/').filter(Boolean).map(safeDecode);
  if (segments.length < 2) return null;
  const repoId = `${segments[0]}/${segments[1]}`;
  if (segments.length === 2) return { repoId, revision: 'main', path: '', kind: 'root', direct: false };
  const kind = segments[2];
  if (kind === 'tree' || kind === 'commits') {
    return { repoId, revision: segments[3] || 'main', path: '', kind: 'tree', direct: false };
  }
  if (kind === 'resolve' || kind === 'blob' || kind === 'raw') {
    const revision = segments[3] || 'main';
    const path = segments.slice(4).join('/');
    return { repoId, revision, path, kind, direct: kind !== 'blob' };
  }
  return { repoId, revision: 'main', path: '', kind: 'root', direct: false };
}

export function hfResolveUrl(repoId: string, revision: string, path: string): string {
  const encoded = path.split('/').filter(Boolean).map(encodeURIComponent).join('/');
  return `https://huggingface.co/${repoId}/resolve/${encodeURIComponent(revision || 'main')}/${encoded}`;
}

export function hfFilePageUrl(repoId: string, revision: string, path: string): string {
  const encoded = (path || '').split('/').filter(Boolean).map(encodeURIComponent).join('/');
  if (!encoded) return `https://huggingface.co/${repoId}`;
  return `https://huggingface.co/${repoId}/blob/${encodeURIComponent(revision || 'main')}/${encoded}`;
}

/**
 * A public link with no credentials: user info and token/signature query parameters are removed.
 * Hugging Face links are rebuilt from repo, revision and path so temporary query strings never leak.
 */
export function toPublicLink(url: string): string {
  const text = (url || '').trim();
  if (!text) return '';
  const hf = parseHuggingFaceLink(text);
  if (hf) {
    if (!hf.path) return `https://huggingface.co/${hf.repoId}`;
    return hf.direct
      ? hfResolveUrl(hf.repoId, hf.revision, hf.path)
      : hfFilePageUrl(hf.repoId, hf.revision, hf.path);
  }
  let parsed: URL;
  try { parsed = new URL(text); } catch { return ''; }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
  parsed.username = '';
  parsed.password = '';
  parsed.hash = '';
  const keep: string[] = [];
  parsed.searchParams.forEach((value, key) => {
    if (!SENSITIVE_QUERY.test(key)) keep.push(`${encodeURIComponent(key)}=${encodeURIComponent(value)}`);
  });
  parsed.search = keep.length ? `?${keep.join('&')}` : '';
  return parsed.toString();
}

export interface SourceInput {
  modelId?: string;
  modelType?: SourceModelType;
  fileName: string;
  publisher?: string;
  revision?: string;
  sizeBytes?: number;
  downloadUrl?: string;
  pageUrl?: string;
  gated?: unknown;
  sha256?: string;
  role?: SourceRole;
  quantization?: string;
  shards?: SourceShard[];
}

function hfDownloadFor(input: SourceInput, repoId: string): string {
  const parsed = parseHuggingFaceLink(input.downloadUrl ?? '');
  if (parsed) return parsed.direct && parsed.path ? hfResolveUrl(repoId, parsed.revision, parsed.path) : '';
  return input.downloadUrl ? toPublicLink(input.downloadUrl) : '';
}

function looksLikeRepoId(value?: string): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(value);
}

function resolveRepoId(
  input: SourceInput,
  downloadParsed: ParsedHuggingFaceLink | null,
  pageParsed: ParsedHuggingFaceLink | null,
): string {
  const fromLinks = downloadParsed?.repoId || pageParsed?.repoId;
  if (fromLinks) return fromLinks;
  return looksLikeRepoId(input.modelId) ? input.modelId : '';
}

function resolveHostAndPublisher(
  input: SourceInput,
  repoId: string,
  urls: { downloadUrl: string; pageUrl: string },
): { host: string; publisher: string } {
  const host = hostOf(urls.downloadUrl) || hostOf(urls.pageUrl) || (repoId ? 'huggingface.co' : '');
  const publisher = input.publisher || (repoId ? repoId.split('/')[0] : '') || host || 'Unknown';
  return { host, publisher };
}

function resolveSourceUrls(input: SourceInput, repoId: string, revision: string): { downloadUrl: string; pageUrl: string; sourceUrl: string } {
  if (!repoId) {
    const downloadUrl = toPublicLink(input.downloadUrl ?? '');
    const pageUrl = (input.pageUrl ? toPublicLink(input.pageUrl) : '') || downloadUrl;
    return { downloadUrl, pageUrl, sourceUrl: pageUrl };
  }
  const pageUrl = (input.pageUrl ? toPublicLink(input.pageUrl) : '') || `https://huggingface.co/${repoId}`;
  const sourceUrl = hfFilePageUrl(repoId, revision, input.fileName);
  const downloaded = hfDownloadFor(input, repoId);
  const downloadUrl = downloaded || (input.fileName ? hfResolveUrl(repoId, revision, input.fileName) : '');
  return { downloadUrl, pageUrl, sourceUrl };
}

/** Builds the single source record every model surface uses. */
export function buildSourceInfo(input: SourceInput): DownloadSourceInfo {
  const downloadParsed = parseHuggingFaceLink(input.downloadUrl ?? '');
  const pageParsed = parseHuggingFaceLink(input.pageUrl ?? '');
  const repoId = resolveRepoId(input, downloadParsed, pageParsed);
  const revision = input.revision || downloadParsed?.revision || 'main';
  const urls = resolveSourceUrls(input, repoId, revision);
  const { host, publisher } = resolveHostAndPublisher(input, repoId, urls);
  const modelType = input.modelType ?? 'text';
  return {
    key: `${modelType}:${input.modelId || repoId || 'file'}/${input.fileName}`,
    modelId: input.modelId || repoId,
    modelType,
    fileName: input.fileName,
    publisher,
    host,
    revision,
    sizeBytes: Math.max(0, Number(input.sizeBytes) || 0),
    ...urls,
    gated: isGatedValue(input.gated),
    sha256: input.sha256,
    role: input.role ?? 'main',
    quantization: input.quantization,
    shards: input.shards,
  };
}

type TextModelLike = { id: string; author?: string; gated?: unknown };

export function textFileSource(model: TextModelLike, file: ModelFile | { name: string; size?: number; downloadUrl?: string; sha256?: string; quantization?: string }): DownloadSourceInfo {
  return buildSourceInfo({
    modelType: 'text',
    modelId: model.id,
    publisher: model.author,
    fileName: file.name,
    sizeBytes: file.size,
    downloadUrl: file.downloadUrl,
    sha256: file.sha256,
    gated: model.gated,
    quantization: (file as { quantization?: string }).quantization,
    role: 'main',
  });
}

export function companionSource(
  model: TextModelLike,
  companion: { name: string; size?: number; downloadUrl?: string; sha256?: string },
  role: SourceRole,
): DownloadSourceInfo {
  return buildSourceInfo({
    modelType: 'text',
    modelId: model.id,
    publisher: model.author,
    fileName: companion.name,
    sizeBytes: companion.size,
    downloadUrl: companion.downloadUrl,
    sha256: companion.sha256,
    gated: model.gated,
    role,
  });
}

export interface ImageSourceInput {
  id: string;
  fileName?: string;
  downloadUrl?: string;
  size?: number;
  repo?: string;
  gated?: unknown;
  revision?: string;
  _coremlFiles?: Array<{ path?: string; relativePath?: string; downloadUrl: string; size?: number }>;
}

export function imageModelSource(model: ImageSourceInput): DownloadSourceInfo {
  const firstCoreml = model._coremlFiles?.[0];
  const fileName = model.fileName || firstCoreml?.relativePath || firstCoreml?.path?.split('/').pop() || model.id;
  const downloadUrl = model.downloadUrl || firstCoreml?.downloadUrl || '';
  const repo = model.repo || (parseHuggingFaceLink(downloadUrl)?.repoId ?? '');
  return buildSourceInfo({
    modelType: 'image',
    modelId: repo || model.id,
    fileName,
    publisher: repo.split('/')[0] || undefined,
    sizeBytes: model.size ?? firstCoreml?.size ?? 0,
    downloadUrl,
    pageUrl: repo ? `https://huggingface.co/${repo}` : '',
    gated: model.gated,
    revision: model.revision,
  });
}

function parseMetadata(entry: DownloadEntry): Record<string, any> {
  if (!entry.metadataJson) return {};
  try {
    const parsed = JSON.parse(entry.metadataJson);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch { return {}; }
}

/** Source facts for a queue row (active or failed). Returns null when no public source can be derived. */
export function entrySource(entry: DownloadEntry): DownloadSourceInfo | null {
  const meta = parseMetadata(entry);
  const isImage = entry.modelType === 'image';
  const stripped = entry.modelId.startsWith('image:') ? entry.modelId.slice('image:'.length) : entry.modelId;
  const modelId = isImage ? String(meta.imageModelRepo || stripped) : entry.modelId;
  const fileName = isImage ? String(meta.imageModelName || entry.fileName) : entry.fileName;
  const coreml = Array.isArray(meta.imageModelCoremlFiles) ? meta.imageModelCoremlFiles[0] : undefined;
  const rawDownload = String(meta.imageModelDownloadUrl || meta.downloadUrl || meta.url || coreml?.downloadUrl || '');
  const sizeBytes = Number(meta.imageModelSize || entry.combinedTotalBytes || entry.totalBytes) || 0;
  const hasRepo = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(modelId);
  if (!rawDownload && !hasRepo) return null;
  return buildSourceInfo({
    modelType: entry.modelType,
    modelId,
    fileName: fileName || entry.fileName,
    publisher: meta.publisher,
    revision: meta.revision,
    sizeBytes,
    downloadUrl: rawDownload,
    pageUrl: meta.pageUrl,
    gated: meta.gated,
    sha256: meta.sha256,
    quantization: entry.quantization,
  });
}

export function dependencySource(input: {
  label: string;
  fileName?: string;
  downloadUrl?: string;
  sizeBytes?: number;
  role: SourceRole;
  publisher?: string;
}): DownloadSourceInfo | null {
  if (!input.downloadUrl) return null;
  const parsed = parseHuggingFaceLink(input.downloadUrl);
  const fileName = input.fileName || parsed?.path.split('/').pop() || safeDecode(input.downloadUrl.split('/').pop()?.split('?')[0] || '') || input.label;
  return buildSourceInfo({
    modelType: 'image',
    modelId: parsed?.repoId || '',
    fileName,
    publisher: input.publisher,
    sizeBytes: input.sizeBytes,
    downloadUrl: input.downloadUrl,
    gated: false,
    role: input.role,
  });
}

export interface BrowserPlan {
  url: string;
  gated: boolean;
  note: string;
}

/** The link `Open download in browser` uses: the direct file, or the publisher page when gated. */
export function browserOpenPlan(source: DownloadSourceInfo): BrowserPlan {
  if (source.gated) {
    return {
      url: source.pageUrl || source.sourceUrl,
      gated: true,
      note: 'This file is gated. Sign in on the publisher page, accept the terms, download the file, then import it here.',
    };
  }
  return { url: source.downloadUrl || source.pageUrl || source.sourceUrl, gated: false, note: '' };
}

export function viewPageUrl(source: DownloadSourceInfo): string {
  return source.pageUrl || source.sourceUrl;
}

/** What `Copy public link` copies: never a token or signed query string. */
export function copyLinkFor(source: DownloadSourceInfo): string {
  const chosen = source.gated ? (source.pageUrl || source.sourceUrl) : (source.downloadUrl || source.sourceUrl || source.pageUrl);
  return toPublicLink(chosen);
}

export async function openInBrowser(url: string, open: (url: string) => Promise<unknown>): Promise<{ ok: boolean; message?: string }> {
  const safe = toPublicLink(url);
  if (!isHttpUrl(safe)) return { ok: false, message: 'No public link is known for this file.' };
  try {
    const result = await open(safe);
    if (result === false) return { ok: false, message: 'Could not open the browser. Copy the public link and open it yourself.' };
    return { ok: true };
  } catch {
    return { ok: false, message: 'Could not open the browser. Copy the public link and open it yourself.' };
  }
}

export interface SourceFact { label: string; value: string }

export function sourceFacts(source: DownloadSourceInfo): SourceFact[] {
  return [
    { label: 'File', value: source.fileName || 'Unknown' },
    { label: 'Publisher', value: source.publisher || 'Unknown' },
    { label: 'Host', value: source.host || 'Unknown' },
    { label: 'Revision', value: source.revision || 'main' },
    { label: 'Size', value: source.sizeBytes > 0 ? formatBytes(source.sizeBytes) : 'Unknown' },
  ];
}

export interface PendingBrowserImport {
  key: string;
  modelId: string;
  modelType: SourceModelType;
  fileName: string;
  publisher: string;
  host: string;
  revision: string;
  sizeBytes: number;
  sha256?: string;
  downloadUrl: string;
  pageUrl: string;
  sourceUrl: string;
  gated: boolean;
  role: SourceRole;
  createdAt: number;
}

export function pendingFromSource(source: DownloadSourceInfo, now = Date.now()): PendingBrowserImport {
  return {
    key: source.key,
    modelId: source.modelId,
    modelType: source.modelType,
    fileName: source.fileName,
    publisher: source.publisher,
    host: source.host,
    revision: source.revision,
    sizeBytes: source.sizeBytes,
    sha256: source.sha256,
    downloadUrl: source.downloadUrl,
    pageUrl: source.pageUrl,
    sourceUrl: source.sourceUrl,
    gated: source.gated,
    role: source.role,
    createdAt: now,
  };
}

export function sourceFromPending(pending: PendingBrowserImport): DownloadSourceInfo {
  return { ...pending, quantization: undefined, shards: undefined };
}

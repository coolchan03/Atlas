import type { SpaceSnapshot } from './types';
import { isSpaceSnapshot } from './sharedSpaceService';

export interface SyncPushResult {
  ok: boolean;
  revision?: string;
}

export interface SyncPullResult extends SyncPushResult {
  snapshot?: SpaceSnapshot;
}

/** Contract for an optional shared-space server. The app still works without one. */
export interface ServerSyncClient {
  push(snapshot: SpaceSnapshot): Promise<SyncPushResult>;
  pull(spaceId?: string): Promise<SyncPullResult>;
}

export interface SyncClientOptions {
  baseUrl: string;
  getAccessToken: () => string | Promise<string>;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

function checkedBaseUrl(raw: string): string {
  const url = raw.trim().replace(/\/+$/, '');
  if (!/^https:\/\/[^/]+/i.test(url) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(url)) {
    throw new Error('Use an HTTPS server address for shared-space sync (plain HTTP is allowed only for localhost).');
  }
  if (/^https?:\/\/[^/]*@/i.test(url)) throw new Error('Do not put credentials in the shared-space server address.');
  if (/[?#]/.test(url)) throw new Error('The shared-space server address cannot contain a query or fragment.');
  return url;
}

interface FetchRequest {
  fetchImpl: typeof fetch;
  url: string;
  init: RequestInit;
  timeoutMs: number;
}

async function runFetch({ fetchImpl, url, init, timeoutMs }: FetchRequest): Promise<Response> {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) return fetchImpl(url, init);
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    return await fetchImpl(url, { ...init, ...(controller ? { signal: controller.signal } : {}) });
  } catch (error) {
    if (controller?.signal.aborted) throw new Error('Shared-space sync timed out.');
    throw new Error(`Could not reach the shared-space server: ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function readJson(response: Response): Promise<Record<string, unknown>> {
  try {
    const data = await response.json();
    return data && typeof data === 'object' && !Array.isArray(data) ? data as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

/**
 * Small fetch-based client for an optional shared-space server. Tokens are read at call time and never logged.
 * The server is never required; local features keep working when it is absent.
 */
export function createServerSyncClient(options: SyncClientOptions): ServerSyncClient {
  const baseUrl = checkedBaseUrl(options.baseUrl);
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 30_000;
  if (typeof fetchImpl !== 'function') throw new Error('Shared-space sync needs a fetch implementation on this platform.');
  const authHeaders = async (): Promise<Record<string, string>> => {
    const token = String(await options.getAccessToken()).trim();
    if (/[\r\n]/.test(token)) throw new Error('The shared-space access token is not valid.');
    return token ? { Authorization: `Bearer ${token}` } : {};
  };

  return {
    async push(snapshot) {
      if (!isSpaceSnapshot(snapshot)) throw new Error('Refusing to push an invalid shared-space snapshot.');
      const response = await runFetch({
        fetchImpl, url: `${baseUrl}/spaces/sync/push`, timeoutMs,
        init: { method: 'POST', headers: { 'Content-Type': 'application/json', ...(await authHeaders()) }, body: JSON.stringify({ snapshot }) },
      });
      const data = await readJson(response);
      if (!response.ok) throw new Error(`Shared-space sync failed (HTTP ${response.status}).`);
      if (data.ok !== true) throw new Error('Shared-space sync was not confirmed by the server.');
      return { ok: true, ...(typeof data.revision === 'string' ? { revision: data.revision } : {}) };
    },

    async pull(spaceId) {
      const query = spaceId ? `?spaceId=${encodeURIComponent(spaceId)}` : '';
      const response = await runFetch({
        fetchImpl, url: `${baseUrl}/spaces/sync/pull${query}`, timeoutMs,
        init: { method: 'GET', headers: { Accept: 'application/json', ...(await authHeaders()) } },
      });
      const data = await readJson(response);
      if (!response.ok) throw new Error(`Shared-space sync failed (HTTP ${response.status}).`);
      if (!isSpaceSnapshot(data.snapshot)) throw new Error('Shared-space sync returned an invalid snapshot.');
      return { ok: true, snapshot: data.snapshot, ...(typeof data.revision === 'string' ? { revision: data.revision } : {}) };
    },
  };
}

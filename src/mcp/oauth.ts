/* eslint-disable no-bitwise -- the base64url encoder works on bits. */
/**
 * Sign in to an MCP server that uses OAuth 2.1: read the server's sign-in notes, register this app,
 * open the browser with a PKCE challenge, then trade the returned code for an access token.
 * Many hosted servers (notes, issues, design and docs apps) use this instead of a fixed token.
 */
import { sha256 } from 'js-sha256';
import { fetchWithDeadline } from '../utils/fetchWithDeadline';

export const MCP_OAUTH_REDIRECT = 'atlas://mcp/oauth';
const MAX_PENDING = 8;

export interface McpOAuthInfo {
  clientId: string;
  /** Some sign-in servers give the app a client secret; it is sent with the token requests when present. */
  clientSecret?: string;
  tokenEndpoint: string;
  authorizationEndpoint?: string;
  resource?: string;
  refreshToken?: string;
  expiresAt?: number;
}

interface PendingOAuth {
  serverId: string;
  verifier: string;
  tokenEndpoint: string;
  authorizationEndpoint: string;
  clientId: string;
  clientSecret?: string;
  resource?: string;
  createdAt: number;
}

interface OAuthMetadata {
  authorizationEndpoint: string;
  tokenEndpoint: string;
  registrationEndpoint?: string;
  resource?: string;
  scope?: string;
}

const pending = new Map<string, PendingOAuth>();
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

function randomBytes(length: number): Uint8Array {
  const out = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) { crypto.getRandomValues(out); return out; }
  for (let i = 0; i < length; i++) out[i] = Math.floor(Math.random() * 256);
  return out;
}

/** URL-safe base64 without padding, built by hand so it needs no btoa on a phone. */
function base64Url(bytes: Uint8Array | number[]): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const hasB = i + 1 < bytes.length;
    const hasC = i + 2 < bytes.length;
    const b = hasB ? bytes[i + 1] : 0;
    const c = hasC ? bytes[i + 2] : 0;
    out += B64[a >> 2] + B64[((a & 3) << 4) | (b >> 4)];
    if (hasB) out += B64[((b & 15) << 2) | (c >> 6)];
    if (hasC) out += B64[c & 63];
  }
  return out;
}

/** A PKCE verifier and its S256 challenge. Pass a fixed byte source in tests. */
export function createPkce(random: (length: number) => Uint8Array = randomBytes): { verifier: string; challenge: string } {
  const verifier = base64Url(random(32));
  const digest = new Uint8Array(sha256.arrayBuffer(verifier));
  return { verifier, challenge: base64Url(digest) };
}

function parseJson(text: string): any {
  try { return JSON.parse(text); } catch { return null; }
}

async function fetchJson(url: string, init?: RequestInit): Promise<any | null> {
  try {
    const res = await fetchWithDeadline(url, init);
    if (!res.ok) return null;
    const text = await res.text();
    return text.trim() ? parseJson(text) : null;
  } catch { return null; }
}

function withoutTrailingSlash(value: string): string {
  return value.replace(/\/+$/, '');
}

/** Where to look for the protected-resource and sign-in server notes. */
function metadataCandidates(serverUrl: string): string[] {
  const url = new URL(serverUrl);
  const path = withoutTrailingSlash(url.pathname);
  const resourcePath = path && path !== '' ? path : '';
  const resources = [
    `${url.origin}/.well-known/oauth-protected-resource${resourcePath}`,
    `${url.origin}/.well-known/oauth-protected-resource`,
  ];
  return [...new Set(resources)];
}

function authorizationCandidates(authBase: string): string[] {
  const url = new URL(authBase);
  const path = withoutTrailingSlash(url.pathname);
  const direct = withoutTrailingSlash(authBase);
  const list = path
    ? [`${url.origin}/.well-known/oauth-authorization-server${path}`, `${url.origin}/.well-known/openid-configuration${path}`, `${direct}/.well-known/openid-configuration`]
    : [`${url.origin}/.well-known/oauth-authorization-server`, `${url.origin}/.well-known/openid-configuration`];
  return [...new Set(list)];
}

function scopeText(meta: any): string | undefined {
  const scopes = Array.isArray(meta?.scopes_supported) ? meta.scopes_supported.filter((s: unknown): s is string => typeof s === 'string' && !!s) : [];
  return scopes.length && scopes.length <= 30 ? scopes.join(' ') : undefined;
}

/** Finds the sign-in endpoints a server advertises, and its registration endpoint when it has one. */
export async function discoverOAuth(serverUrl: string): Promise<OAuthMetadata> {
  const resources = metadataCandidates(serverUrl);
  let resourceMeta: any = null;
  for (const url of resources) {
    resourceMeta = await fetchJson(url, { headers: { accept: 'application/json' } });
    if (resourceMeta) break;
  }
  const server = new URL(serverUrl);
  const authServers = Array.isArray(resourceMeta?.authorization_servers) ? resourceMeta.authorization_servers : [];
  const authBase = typeof authServers[0] === 'string' && /^https?:\/\//i.test(authServers[0]) ? authServers[0] : server.origin;
  let authMeta: any = null;
  for (const url of authorizationCandidates(authBase)) {
    authMeta = await fetchJson(url, { headers: { accept: 'application/json' } });
    if (authMeta) break;
  }
  const authorizationEndpoint = authMeta?.authorization_endpoint;
  const tokenEndpoint = authMeta?.token_endpoint;
  if (typeof authorizationEndpoint !== 'string' || typeof tokenEndpoint !== 'string') {
    throw new Error('This server did not share browser sign-in details. Paste an access token instead, or check its address.');
  }
  return {
    authorizationEndpoint,
    tokenEndpoint,
    registrationEndpoint: typeof authMeta.registration_endpoint === 'string' ? authMeta.registration_endpoint : undefined,
    resource: typeof resourceMeta?.resource === 'string' ? resourceMeta.resource : serverUrl,
    scope: scopeText(resourceMeta) ?? scopeText(authMeta),
  };
}

async function registerClient(endpoint: string, redirectUri: string): Promise<{ clientId: string; clientSecret?: string }> {
  const body = {
    client_name: 'Atlantis',
    redirect_uris: [redirectUri],
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
  };
  const res = await fetchWithDeadline(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify(body),
  });
  const data = parseJson(await res.text());
  if (!res.ok || typeof data?.client_id !== 'string') {
    throw new Error('This server did not allow the app to sign in. Paste an access token instead.');
  }
  return { clientId: data.client_id, ...(typeof data.client_secret === 'string' && data.client_secret ? { clientSecret: data.client_secret } : {}) };
}

function formBody(fields: Array<[string, string | undefined]>): string {
  return fields
    .filter((entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1].length > 0)
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join('&');
}

/** Starts browser sign-in for one saved server and returns the web address to open. */
export async function startMcpOAuth(input: { serverId: string; name: string; url: string }): Promise<string> {
  const meta = await discoverOAuth(input.url);
  if (!meta.registrationEndpoint) {
    throw new Error('This server does not offer automatic sign-in. Paste an access token instead.');
  }
  const registered = await registerClient(meta.registrationEndpoint, MCP_OAUTH_REDIRECT);
  const clientId = registered.clientId;
  const { verifier, challenge } = createPkce();
  const state = base64Url(randomBytes(24));
  pending.set(state, {
    serverId: input.serverId,
    verifier,
    tokenEndpoint: meta.tokenEndpoint,
    authorizationEndpoint: meta.authorizationEndpoint,
    clientId,
    ...(registered.clientSecret ? { clientSecret: registered.clientSecret } : {}),
    resource: meta.resource,
    createdAt: Date.now(),
  });
  while (pending.size > MAX_PENDING) {
    const oldest = pending.keys().next().value;
    if (oldest === undefined) break;
    pending.delete(oldest);
  }
  const authorize = new URL(meta.authorizationEndpoint);
  authorize.searchParams.set('response_type', 'code');
  authorize.searchParams.set('client_id', clientId);
  authorize.searchParams.set('redirect_uri', MCP_OAUTH_REDIRECT);
  authorize.searchParams.set('code_challenge', challenge);
  authorize.searchParams.set('code_challenge_method', 'S256');
  authorize.searchParams.set('state', state);
  if (meta.resource) authorize.searchParams.set('resource', meta.resource);
  if (meta.scope) authorize.searchParams.set('scope', meta.scope);
  return authorize.toString();
}

/** The access token and sign-in details from a token endpoint reply. */
function tokenReply(data: any, base: { clientId: string; clientSecret?: string; tokenEndpoint: string; authorizationEndpoint?: string; resource?: string }): { token: string; oauth: McpOAuthInfo } {
  if (typeof data?.access_token !== 'string' || !data.access_token) throw new Error('The server did not send an access token.');
  return {
    token: data.access_token,
    oauth: {
      ...base,
      refreshToken: typeof data.refresh_token === 'string' ? data.refresh_token : undefined,
      expiresAt: typeof data.expires_in === 'number' && data.expires_in > 0 ? Date.now() + data.expires_in * 1000 : undefined,
    },
  };
}

/** Finishes browser sign-in from the atlas://mcp/oauth link the browser returns to. */
export async function completeMcpOAuth(callbackUrl: string): Promise<{ serverId: string; token: string; oauth: McpOAuthInfo }> {
  let url: URL;
  try { url = new URL(callbackUrl); } catch { throw new Error('That sign-in link is not valid.'); }
  if (url.protocol !== 'atlas:' || url.hostname !== 'mcp' || url.pathname !== '/oauth') throw new Error('That link is not an MCP sign-in reply.');
  const error = url.searchParams.get('error');
  if (error) throw new Error(url.searchParams.get('error_description') || `Sign-in was refused (${error}).`);
  const state = url.searchParams.get('state');
  const code = url.searchParams.get('code');
  if (!state || !code) throw new Error('The sign-in reply is missing its code.');
  const item = pending.get(state);
  if (!item) throw new Error('That sign-in link has expired or was already used. Start sign-in again.');
  pending.delete(state);
  const body = formBody([
    ['grant_type', 'authorization_code'],
    ['code', code],
    ['redirect_uri', MCP_OAUTH_REDIRECT],
    ['client_id', item.clientId],
    ['client_secret', item.clientSecret],
    ['code_verifier', item.verifier],
    ['resource', item.resource],
  ]);
  const res = await fetchWithDeadline(item.tokenEndpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
    body,
  });
  if (!res.ok) throw new Error(`Sign-in failed at the last step (status ${res.status}). Try again.`);
  const data = parseJson(await res.text());
  const result = tokenReply(data, {
    clientId: item.clientId,
    ...(item.clientSecret ? { clientSecret: item.clientSecret } : {}),
    tokenEndpoint: item.tokenEndpoint,
    authorizationEndpoint: item.authorizationEndpoint,
    resource: item.resource,
  });
  return { serverId: item.serverId, ...result };
}

/** Gets a fresh access token when the saved sign-in details include a refresh token. */
export async function refreshOAuthAccessToken(oauth: McpOAuthInfo): Promise<{ token: string; oauth: McpOAuthInfo }> {
  if (!oauth.refreshToken) throw new Error('The sign-in has ended. Sign in again.');
  const body = formBody([
    ['grant_type', 'refresh_token'],
    ['refresh_token', oauth.refreshToken],
    ['client_id', oauth.clientId],
    ['client_secret', oauth.clientSecret],
    ['resource', oauth.resource],
  ]);
  const res = await fetchWithDeadline(oauth.tokenEndpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
    body,
  });
  if (!res.ok) throw new Error('The sign-in has ended. Sign in again.');
  const data = parseJson(await res.text());
  const result = tokenReply(data, {
    clientId: oauth.clientId,
    ...(oauth.clientSecret ? { clientSecret: oauth.clientSecret } : {}),
    tokenEndpoint: oauth.tokenEndpoint,
    authorizationEndpoint: oauth.authorizationEndpoint,
    resource: oauth.resource,
  });
  return { token: result.token, oauth: { ...oauth, ...result.oauth, refreshToken: result.oauth.refreshToken ?? oauth.refreshToken } };
}

/** Only for tests: forget pending sign-ins so one test cannot see another's state. */
export function _clearPendingOAuthForTesting(): void {
  pending.clear();
}

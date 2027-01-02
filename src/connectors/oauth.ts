import { redactText } from '../channelPlugins/security';
import { base64Encode } from './base64';
import { ConnectorError, type ConnectorTokenSet, type OAuthConfig } from './types';
import { isUnknownRecord, withQuery } from './http';

export interface AuthorizeParams {
  clientId: string;
  redirectUri: string;
  state: string;
  codeChallenge?: string;
  extra?: Record<string, string>;
}

export interface TokenRequestParams {
  clientId: string;
  clientSecret?: string;
  code?: string;
  redirectUri?: string;
  codeVerifier?: string;
  refreshToken?: string;
}

export interface OAuthCallOptions {
  fetchImpl?: typeof fetch;
  now?: () => number;
}

export interface OAuthRequest {
  provider: string;
  config: OAuthConfig;
  params: TokenRequestParams;
  options?: OAuthCallOptions;
}

export interface FreshTokenRequest extends OAuthRequest {
  tokens: ConnectorTokenSet;
}

/** Builds the provider sign-in address with state and optional PKCE. */
export function buildAuthorizationUrl(config: OAuthConfig, params: AuthorizeParams): string {
  if (!params.clientId.trim()) throw new ConnectorError('oauth', 'OAuth client id is missing.');
  if (!params.state.trim()) throw new ConnectorError('oauth', 'OAuth state is missing.');
  return withQuery(config.authorizeUrl, {
    response_type: 'code',
    client_id: params.clientId,
    redirect_uri: params.redirectUri,
    scope: config.scopes.join(' '),
    state: params.state,
    ...(config.extraAuthParams ?? {}),
    ...(config.pkce && params.codeChallenge ? { code_challenge: params.codeChallenge, code_challenge_method: 'S256' } : {}),
    ...(params.extra ?? {}),
  });
}

function tokenBody(config: OAuthConfig, params: TokenRequestParams, includeRefresh: boolean): Record<string, string> {
  const body: Record<string, string> = { client_id: params.clientId };
  if (includeRefresh) {
    body.grant_type = 'refresh_token';
    if (params.refreshToken) body.refresh_token = params.refreshToken;
  } else {
    body.grant_type = 'authorization_code';
    if (params.code) body.code = params.code;
    if (params.redirectUri) body.redirect_uri = params.redirectUri;
    if (config.pkce && params.codeVerifier) body.code_verifier = params.codeVerifier;
  }
  if (params.clientSecret) body.client_secret = params.clientSecret;
  return body;
}

function encodeForm(values: Record<string, string>): string {
  return Object.entries(values).map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`).join('&');
}

function parseTokenResponse(input: { provider: string; payload: unknown; now: number; previousRefresh?: string }): ConnectorTokenSet {
  const { provider, payload, now, previousRefresh } = input;
  if (!isUnknownRecord(payload) || typeof payload.access_token !== 'string' || !payload.access_token.trim()) {
    const detail = isUnknownRecord(payload) && typeof payload.error === 'string'
      ? ` ${redactText(payload.error, [payload.access_token as string | undefined])}` : '';
    throw new ConnectorError(provider, `${provider} did not return an access token.${detail}`);
  }
  const expiresIn = Number(payload.expires_in);
  const refreshToken = typeof payload.refresh_token === 'string' && payload.refresh_token ? payload.refresh_token : previousRefresh;
  return {
    accessToken: payload.access_token,
    ...(refreshToken ? { refreshToken } : {}),
    ...(Number.isFinite(expiresIn) && expiresIn > 0 ? { expiresAt: now + expiresIn * 1000 } : {}),
    ...(typeof payload.token_type === 'string' ? { tokenType: payload.token_type } : {}),
    ...(typeof payload.scope === 'string' ? { scope: payload.scope } : {}),
  };
}

interface RequestTokenInput extends OAuthRequest {
  includeRefresh: boolean;
  fetchImpl: typeof fetch;
  now: number;
}

async function requestToken(input: RequestTokenInput): Promise<ConnectorTokenSet> {
  const { provider, config, params, includeRefresh, fetchImpl, now } = input;
  const url = includeRefresh ? (config.refreshUrl ?? config.tokenUrl) : config.tokenUrl;
  const body = tokenBody(config, params, includeRefresh);
  const headers: Record<string, string> = { Accept: 'application/json', ...(config.tokenHeaders ?? {}) };
  let bodyText: string;
  if (config.tokenRequestFormat === 'json') {
    headers['Content-Type'] = 'application/json';
    bodyText = JSON.stringify(body);
  } else {
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    bodyText = encodeForm(body);
  }
  if (config.tokenAuthStyle === 'basic') {
    const secret = params.clientSecret ?? '';
    const pair = `${params.clientId}:${secret}`;
    headers.Authorization = `Basic ${base64Encode(pair)}`;
  }
  let response: Response;
  try { response = await fetchImpl(url, { method: 'POST', headers, body: bodyText }); }
  catch {
    const safe = redactText(`${provider} sign-in could not reach the token service.`, [params.clientSecret, params.code, params.refreshToken]);
    throw new ConnectorError(provider, safe);
  }
  const text = await response.text().catch(() => '');
  let payload: unknown = null;
  try { payload = text ? JSON.parse(text) : null; } catch { payload = null; }
  const secrets = [params.clientSecret, params.code, params.refreshToken].filter((item): item is string => !!item);
  if (!response.ok) {
    const rawCode = isUnknownRecord(payload) && typeof payload.error === 'string' ? payload.error.slice(0, 80) : '';
    const code = rawCode ? ` (${redactText(rawCode, secrets)})` : '';
    throw new ConnectorError(provider, `${provider} token request failed with HTTP ${response.status}${code}.`, response.status);
  }
  try {
    return parseTokenResponse({ provider, payload, now, previousRefresh: includeRefresh ? params.refreshToken : undefined });
  } catch (error) {
    const message = redactText(error instanceof Error ? error.message : String(error), secrets);
    throw error instanceof ConnectorError ? new ConnectorError(error.provider, message, error.status) : new ConnectorError(provider, message);
  }
}

export async function exchangeAuthorizationCode(input: OAuthRequest): Promise<ConnectorTokenSet> {
  if (!input.params.code?.trim()) throw new ConnectorError(input.provider, 'The sign-in code is missing.');
  if (!input.params.clientId.trim()) throw new ConnectorError(input.provider, 'OAuth client id is missing.');
  const options = input.options ?? {};
  return requestToken({ ...input, includeRefresh: false, fetchImpl: options.fetchImpl ?? fetch, now: (options.now ?? Date.now)() });
}

export async function refreshAccessToken(input: OAuthRequest): Promise<ConnectorTokenSet> {
  if (!input.params.refreshToken?.trim()) throw new ConnectorError(input.provider, 'No refresh token is saved for this connection.');
  if (!input.params.clientId.trim()) throw new ConnectorError(input.provider, 'OAuth client id is missing.');
  const options = input.options ?? {};
  return requestToken({ ...input, includeRefresh: true, fetchImpl: options.fetchImpl ?? fetch, now: (options.now ?? Date.now)() });
}

/** Calls the protected resource after refreshing shortly before expiry. */
export async function ensureFreshToken(input: FreshTokenRequest): Promise<ConnectorTokenSet> {
  const options = input.options ?? {};
  const now = (options.now ?? Date.now)();
  if (!input.tokens.expiresAt || input.tokens.expiresAt - now > 60_000) return input.tokens;
  if (!input.tokens.refreshToken) throw new ConnectorError(input.provider, 'The connection expired. Sign in again.');
  const fresh = await refreshAccessToken({ ...input, params: { ...input.params, refreshToken: input.tokens.refreshToken } });
  return { ...fresh, refreshToken: fresh.refreshToken ?? input.tokens.refreshToken };
}

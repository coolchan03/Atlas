import { base64Decode, base64Encode, base64UrlEncode } from '../../../src/connectors/base64';
import { fetchJson, withQuery } from '../../../src/connectors/http';
import { buildAuthorizationUrl, ensureFreshToken, exchangeAuthorizationCode, refreshAccessToken } from '../../../src/connectors/oauth';
import { ConnectorError, requireConnectorScopes } from '../../../src/connectors/types';
import { CONNECTORS, CONNECTOR_CATALOG, connectorAction, connectorDefinition, grantedScopes } from '../../../src/connectors/catalog';
import { normalizeAdminPolicy } from '../../../src/admin/policy';

function response(body: unknown, status = 200, ok = status < 400) {
  return { ok, status, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) } as Response;
}

it('encodes and decodes base64, URL-safe base64 and queries', () => {
  const text = 'Hello ✓ world';
  expect(base64Decode(base64Encode(text))).toBe(text);
  expect(base64Decode(base64UrlEncode(text))).toBe(text);
  expect(base64UrlEncode('a+b/c')).not.toMatch(/[+/=]/);
  expect(withQuery('https://example.test/path', { q: 'one two', empty: '', skip: undefined, n: 2 })).toBe('https://example.test/path?q=one%20two&n=2');
  expect(withQuery('https://example.test/path?x=1', { y: 'z' })).toBe('https://example.test/path?x=1&y=z');
});

it('builds authorization URLs with scopes, state and PKCE', () => {
  const google = connectorDefinition('google');
  const url = buildAuthorizationUrl(google.oauth, { clientId: 'client-1', redirectUri: 'atlas://oauth', state: 'state-1', codeChallenge: 'challenge-1' });
  const parsed = new URL(url);
  expect(parsed.searchParams.get('client_id')).toBe('client-1');
  expect(parsed.searchParams.get('redirect_uri')).toBe('atlas://oauth');
  expect(parsed.searchParams.get('state')).toBe('state-1');
  expect(parsed.searchParams.get('code_challenge')).toBe('challenge-1');
  expect(parsed.searchParams.get('code_challenge_method')).toBe('S256');
  expect(parsed.searchParams.get('scope')).toContain('gmail.send');
  expect(parsed.searchParams.get('access_type')).toBe('offline');
  expect(() => buildAuthorizationUrl(google.oauth, { clientId: '', redirectUri: 'x', state: 's' })).toThrow(ConnectorError);
  expect(() => buildAuthorizationUrl(google.oauth, { clientId: 'c', redirectUri: 'x', state: '' })).toThrow(ConnectorError);
});

describe('OAuth code exchange and refresh', () => {
  const google = connectorDefinition('google');

  it('exchanges a code with form encoding and stores expiry', async () => {
    const fetchMock = jest.fn(async () => response({ access_token: 'access-1', refresh_token: 'refresh-1', expires_in: 3600, token_type: 'Bearer', scope: 'openid gmail.send' }));
    const tokens = await exchangeAuthorizationCode({
      provider: 'Google', config: google.oauth, params: {
        clientId: 'client-1', clientSecret: 'secret-1', code: 'code-1', redirectUri: 'atlas://oauth', codeVerifier: 'verifier-1',
      }, options: { fetchImpl: fetchMock as any, now: () => 1_000 },
    });
    expect(tokens).toEqual({ accessToken: 'access-1', refreshToken: 'refresh-1', expiresAt: 3_601_000, tokenType: 'Bearer', scope: 'openid gmail.send' });
    const call = (fetchMock as jest.Mock).mock.calls[0] as [string, RequestInit];
    expect(call[0]).toBe(google.oauth.tokenUrl);
    expect(call[1].headers).toMatchObject({ 'Content-Type': 'application/x-www-form-urlencoded' });
    const form = new URLSearchParams(String(call[1].body));
    expect(form.get('grant_type')).toBe('authorization_code');
    expect(form.get('code')).toBe('code-1');
    expect(form.get('code_verifier')).toBe('verifier-1');
    expect(form.get('client_secret')).toBe('secret-1');
  });

  it('uses Basic auth and a JSON body for Notion', async () => {
    const notion = connectorDefinition('notion');
    const fetchMock = jest.fn(async () => response({ access_token: 'notion-token' }));
    const tokens = await exchangeAuthorizationCode({
      provider: 'Notion', config: notion.oauth,
      params: { clientId: 'client-1', clientSecret: 'secret-1', code: 'code-1', redirectUri: 'atlas://oauth' },
      options: { fetchImpl: fetchMock as any, now: () => 5_000 },
    });
    expect(tokens.accessToken).toBe('notion-token');
    expect(tokens.expiresAt).toBeUndefined();
    const call = (fetchMock as jest.Mock).mock.calls[0] as [string, RequestInit];
    expect((call[1].headers as Record<string, string>).Authorization).toBe(`Basic ${base64Encode('client-1:secret-1')}`);
    expect((call[1].headers as Record<string, string>)['Content-Type']).toBe('application/json');
    expect(JSON.parse(String(call[1].body))).toMatchObject({ grant_type: 'authorization_code', code: 'code-1', redirect_uri: 'atlas://oauth' });
  });

  it('refreshes tokens, keeps the old refresh token when needed and refuses missing refresh tokens', async () => {
    const fetchMock = jest.fn(async () => response({ access_token: 'access-2', expires_in: 100 }));
    const fresh = await refreshAccessToken({
      provider: 'Google', config: google.oauth,
      params: { clientId: 'client-1', clientSecret: 'secret-1', refreshToken: 'refresh-1' },
      options: { fetchImpl: fetchMock as any, now: () => 10_000 },
    });
    expect(fresh).toEqual({ accessToken: 'access-2', refreshToken: 'refresh-1', expiresAt: 110_000 });
    const call = (fetchMock as jest.Mock).mock.calls[0] as [string, RequestInit];
    expect(new URLSearchParams(String(call[1].body)).get('grant_type')).toBe('refresh_token');
    await expect(refreshAccessToken({ provider: 'Google', config: google.oauth, params: { clientId: 'client-1' } })).rejects.toThrow(/refresh token/i);
  });

  it('only refreshes shortly before expiry', async () => {
    const fetchMock = jest.fn(async () => response({ access_token: 'access-2', expires_in: 3600 }));
    const current = { accessToken: 'access-1', refreshToken: 'refresh-1', expiresAt: 1_000_000 };
    await expect(ensureFreshToken({
      provider: 'Google', config: google.oauth, tokens: current, params: { clientId: 'client-1' },
      options: { fetchImpl: fetchMock as any, now: () => 500_000 },
    })).resolves.toBe(current);
    expect(fetchMock).not.toHaveBeenCalled();
    const renewed = await ensureFreshToken({
      provider: 'Google', config: google.oauth, tokens: current, params: { clientId: 'client-1' },
      options: { fetchImpl: fetchMock as any, now: () => 999_000 },
    });
    expect(renewed.accessToken).toBe('access-2');
    expect(renewed.refreshToken).toBe('refresh-1');
    await expect(ensureFreshToken({
      provider: 'Google', config: google.oauth, tokens: { accessToken: 'old', expiresAt: 10 }, params: { clientId: 'client-1' },
      options: { fetchImpl: fetchMock as any, now: () => 100 },
    })).rejects.toThrow(/expired/i);
  });

  it('reports safe token errors without leaking codes or secrets', async () => {
    const failing = jest.fn(async () => response({ error: 'invalid_grant' }, 400, false));
    const error: any = await exchangeAuthorizationCode({
      provider: 'Google', config: google.oauth,
      params: { clientId: 'c', clientSecret: 'top-secret', code: 'code-xyz', redirectUri: 'atlas://oauth' },
      options: { fetchImpl: failing as any },
    }).catch((e) => e);
    expect(error).toBeInstanceOf(ConnectorError);
    expect(error.message).toContain('HTTP 400');
    expect(error.message).toContain('invalid_grant');
    expect(error.message).not.toContain('top-secret');
    expect(error.message).not.toContain('code-xyz');

    const network = jest.fn(async () => { throw new Error('connect failed for top-secret and code-xyz'); });
    const networkError: any = await exchangeAuthorizationCode({
      provider: 'Google', config: google.oauth,
      params: { clientId: 'c', clientSecret: 'top-secret', code: 'code-xyz', redirectUri: 'atlas://oauth' },
      options: { fetchImpl: network as any },
    }).catch((e) => e);
    expect(networkError.message).not.toContain('top-secret');
    expect(networkError.message).not.toContain('code-xyz');

    const echoed = jest.fn(async () => response({ error: 'invalid_grant top-secret code-xyz' }, 400, false));
    const echoedError: any = await exchangeAuthorizationCode({
      provider: 'Google', config: google.oauth,
      params: { clientId: 'c', clientSecret: 'top-secret', code: 'code-xyz', redirectUri: 'atlas://oauth' },
      options: { fetchImpl: echoed as any },
    }).catch((e) => e);
    expect(echoedError.message).not.toContain('top-secret');
    expect(echoedError.message).not.toContain('code-xyz');
    await expect(exchangeAuthorizationCode({
      provider: 'Google', config: google.oauth, params: { clientId: 'c', code: '   ', redirectUri: 'atlas://oauth' },
      options: { fetchImpl: jest.fn() as any },
    })).rejects.toThrow(/code is missing/i);
    await expect(refreshAccessToken({ provider: 'Google', config: google.oauth, params: { clientId: 'c', refreshToken: '   ' } })).rejects.toThrow(/refresh token/i);
  });
});

describe('connector catalog and request helpers', () => {
  it('defines every connector with unique actions and honest scopes', () => {
    expect(CONNECTORS.map((item) => item.id).sort()).toEqual(['github', 'gitlab', 'google', 'jira', 'linear', 'microsoft', 'notion', 'slack']);
    for (const connector of CONNECTORS) {
      expect(connector.actions.length).toBeGreaterThan(0);
      expect(new Set(connector.actions.map((action) => action.id)).size).toBe(connector.actions.length);
      expect(connector.dataNote.length).toBeGreaterThan(10);
      expect(connector.oauth.authorizeUrl).toMatch(/^https:\/\//);
      expect(connector.oauth.tokenUrl).toMatch(/^https:\/\//);
    }
    expect(CONNECTOR_CATALOG.find((item) => item.id === 'google')?.actions.map((a) => a.id)).toContain('gmail.send');
    expect(grantedScopes('a b  c')).toEqual(['a', 'b', 'c']);
    expect(grantedScopes('')).toBeUndefined();
    expect(() => connectorAction('google', 'missing')).toThrow(/No action/);
  });

  it('refuses missing scopes and returns safe HTTP and network errors', async () => {
    const fetchMock = jest.fn(async () => response({}));
    const context = { fetch: fetchMock as any, accessToken: 'token-secret', grantedScopes: ['read'] };
    expect(() => requireConnectorScopes(context, 'Test', ['write'])).toThrow(/missing permission/i);
    expect(() => requireConnectorScopes({ ...context, grantedScopes: undefined }, 'Test', ['write'])).not.toThrow();

    const failed = jest.fn(async () => response('bad token-secret', 401, false));
    const error: any = await fetchJson({ fetch: failed as any, accessToken: 'token-secret' }, 'Test', 'https://example.test').catch((e) => e);
    expect(error).toBeInstanceOf(ConnectorError);
    expect(error.status).toBe(401);
    expect(error.message).not.toContain('token-secret');
    expect(error.message).toContain('[secret]');

    const network = jest.fn(async () => { throw new Error('lost connection for token-secret'); });
    const netError: any = await fetchJson({ fetch: network as any, accessToken: 'token-secret' }, 'Test', 'https://example.test').catch((e) => e);
    expect(netError.message).not.toContain('token-secret');
  });

  it('enforces admin policy before connector network requests', async () => {
    const fetchMock = jest.fn(async () => response({}));
    const baseContext = { fetch: fetchMock as any, accessToken: 'token-secret', grantedScopes: ['read'] };
    await expect(fetchJson({ ...baseContext, adminPolicy: normalizeAdminPolicy({ offlineOnly: true }) }, 'Test', 'https://example.test')).rejects.toThrow(/offline/i);
    await expect(fetchJson({ ...baseContext, adminPolicy: normalizeAdminPolicy({ blockedConnectors: ['test'] }) }, 'Test', 'https://example.test')).rejects.toThrow(/blocked/i);
    await expect(fetchJson({ ...baseContext, adminPolicy: normalizeAdminPolicy({ allowedConnectors: ['slack'] }) }, 'Test', 'https://example.test')).rejects.toThrow(/allowed list/i);
    expect(fetchMock).not.toHaveBeenCalled();

    const slackFetch = jest.fn(async () => response({ ok: true, ts: '1' }));
    const slackContext = { fetch: slackFetch as any, accessToken: 'token-secret', grantedScopes: [...connectorDefinition('slack').oauth.scopes], adminPolicy: normalizeAdminPolicy({ blockedConnectors: ['slack'] }) };
    await expect(connectorAction('slack', 'chat.postMessage').run({ channelId: 'C1', text: 'Hi' }, slackContext)).rejects.toThrow(/blocked/i);
    expect(slackFetch).not.toHaveBeenCalled();
  });
});

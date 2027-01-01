/** OAuth token exchange, granted scope check and token refresh drive a real connector action with mocked network only. */
import { grantedScopes } from '../../../src/connectors/catalog';
import { connectorAction, connectorDefinition } from '../../../src/connectors/catalog';
import { exchangeAuthorizationCode, ensureFreshToken } from '../../../src/connectors/oauth';
import type { ConnectorActionContext } from '../../../src/connectors/types';

function response(body: unknown, status = 200, ok = status < 400) {
  return { ok, status, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) } as Response;
}

it('signs in, runs an action with the granted scopes, and refreshes an expiring token', async () => {
  const google = connectorDefinition('google');
  const tokenFetch = jest.fn(async () => response({
    access_token: 'access-1', refresh_token: 'refresh-1', expires_in: 3600,
    scope: 'https://www.googleapis.com/auth/gmail.readonly',
  }));
  const tokens = await exchangeAuthorizationCode({
    provider: 'Google', config: google.oauth,
    params: { clientId: 'client-1', clientSecret: 'client-secret', code: 'code-1', redirectUri: 'atlas://oauth', codeVerifier: 'verifier-1' },
    options: { fetchImpl: tokenFetch as any, now: () => 1_000 },
  });
  const scopes = grantedScopes(tokens.scope);
  expect(scopes).toEqual(['https://www.googleapis.com/auth/gmail.readonly']);

  const actionFetch = jest.fn(async () => response({ messages: [{ id: 'm1', threadId: 't1' }] }));
  const context: ConnectorActionContext = { fetch: actionFetch as any, accessToken: tokens.accessToken, grantedScopes: scopes };
  const search = await connectorAction('google', 'gmail.search').run({ query: 'hello' }, context);
  expect(search).toEqual({ messages: [{ id: 'm1', threadId: 't1' }] });
  await expect(connectorAction('google', 'gmail.send').run({ to: 'a@b.c', subject: 'Hi', body: 'Body' }, context)).rejects.toThrow(/missing permission/i);
  expect(actionFetch).toHaveBeenCalledTimes(1);

  const refreshFetch = jest.fn(async () => response({ access_token: 'access-2', expires_in: 3600, scope: tokens.scope }));
  const fresh = await ensureFreshToken({
    provider: 'Google', config: google.oauth, tokens, params: { clientId: 'client-1', clientSecret: 'client-secret' },
    options: { fetchImpl: refreshFetch as any, now: () => 3_600_000 },
  });
  expect(fresh.accessToken).toBe('access-2');
  expect(fresh.refreshToken).toBe('refresh-1');
  const call = (refreshFetch as jest.Mock).mock.calls[0] as [string, RequestInit];
  expect(new URLSearchParams(String(call[1].body)).get('refresh_token')).toBe('refresh-1');
});

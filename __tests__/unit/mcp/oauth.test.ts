/** OAuth 2.1 browser sign-in for MCP servers: discovery, app registration, PKCE, callback and refresh. */
import { sha256 } from 'js-sha256';
import { _clearPendingOAuthForTesting, completeMcpOAuth, createPkce, discoverOAuth, refreshOAuthAccessToken, startMcpOAuth } from '../../../src/mcp/oauth';

const response = (body: unknown, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: (name: string) => (name.toLowerCase() === 'content-type' ? 'application/json' : null) },
  text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
});

const authMeta = {
  authorization_endpoint: 'https://auth.example.com/authorize',
  token_endpoint: 'https://auth.example.com/token',
  registration_endpoint: 'https://auth.example.com/register',
  scopes_supported: ['read', 'write'],
};

describe('MCP OAuth sign-in', () => {
  const fetchMock = jest.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    (global as any).fetch = fetchMock;
    _clearPendingOAuthForTesting();
  });

  it('builds a PKCE verifier and S256 challenge from random bytes', () => {
    const bytes = Uint8Array.from({ length: 32 }, (_, i) => i + 1);
    const pair = createPkce(() => bytes);
    expect(pair.verifier.length).toBe(43);
    const expected = Buffer.from(sha256.arrayBuffer(pair.verifier)).toString('base64url');
    expect(pair.challenge).toBe(expected);
  });

  it('finds the sign-in server, registers the app, and returns an authorize link', async () => {
    fetchMock.mockImplementation(async (url: string, init?: { method?: string }) => {
      if (url === 'https://tools.example.com/.well-known/oauth-protected-resource/mcp') {
        return response({ authorization_servers: ['https://auth.example.com'], resource: 'https://tools.example.com/mcp', scopes_supported: ['read'] });
      }
      if (url === 'https://auth.example.com/.well-known/oauth-authorization-server') return response(authMeta);
      if (url === 'https://auth.example.com/register' && init?.method === 'POST') return response({ client_id: 'client-1' });
      return response('missing', 404);
    });
    const link = await startMcpOAuth({ serverId: 's1', name: 'Notes', url: 'https://tools.example.com/mcp' });
    const parsed = new URL(link);
    expect(parsed.origin + parsed.pathname).toBe('https://auth.example.com/authorize');
    expect(parsed.searchParams.get('response_type')).toBe('code');
    expect(parsed.searchParams.get('client_id')).toBe('client-1');
    expect(parsed.searchParams.get('redirect_uri')).toBe('atlas://mcp/oauth');
    expect(parsed.searchParams.get('code_challenge_method')).toBe('S256');
    expect(parsed.searchParams.get('code_challenge')?.length).toBeGreaterThan(20);
    expect(parsed.searchParams.get('state')?.length).toBeGreaterThan(10);
    expect(parsed.searchParams.get('resource')).toBe('https://tools.example.com/mcp');
    expect(parsed.searchParams.get('scope')).toBe('read');
    const registration = JSON.parse(fetchMock.mock.calls[2][1].body);
    expect(registration.redirect_uris).toEqual(['atlas://mcp/oauth']);
    expect(registration.token_endpoint_auth_method).toBe('none');
  });

  it('trades the callback code for a token and refreshes it later', async () => {
    fetchMock.mockImplementation(async (url: string, init?: { method?: string; body?: string }) => {
      if (url.endsWith('/.well-known/oauth-protected-resource/mcp')) return response({ authorization_servers: ['https://auth.example.com'], resource: 'https://tools.example.com/mcp' });
      if (url.endsWith('/.well-known/oauth-authorization-server')) return response(authMeta);
      if (url.endsWith('/register')) return response({ client_id: 'client-1' });
      if (url.endsWith('/token')) {
        const form = String(init?.body || '');
        if (form.includes('grant_type=authorization_code')) return response({ access_token: 'tok-1', refresh_token: 'ref-1', expires_in: 3600 });
        if (form.includes('grant_type=refresh_token')) return response({ access_token: 'tok-2', expires_in: 3600 });
      }
      return response('missing', 404);
    });
    const link = await startMcpOAuth({ serverId: 's1', name: 'Notes', url: 'https://tools.example.com/mcp' });
    const state = new URL(link).searchParams.get('state');
    const done = await completeMcpOAuth(`atlas://mcp/oauth?code=code-1&state=${state}`);
    expect(done.serverId).toBe('s1');
    expect(done.token).toBe('tok-1');
    expect(done.oauth).toMatchObject({ clientId: 'client-1', tokenEndpoint: 'https://auth.example.com/token', refreshToken: 'ref-1' });
    const tokenCall = fetchMock.mock.calls.find(([url]: any[]) => String(url).endsWith('/token'));
    expect(tokenCall[1].headers['content-type']).toBe('application/x-www-form-urlencoded');
    expect(tokenCall[1].body).toContain('redirect_uri=atlas%3A%2F%2Fmcp%2Foauth');
    expect(tokenCall[1].body).toContain('code_verifier=');
    const fresh = await refreshOAuthAccessToken(done.oauth);
    expect(fresh.token).toBe('tok-2');
    expect(fresh.oauth.refreshToken).toBe('ref-1');
  });

  it('rejects a server without app registration, a bad state and a refused sign-in', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url.includes('protected-resource')) return response({ authorization_servers: ['https://auth.example.com'] });
      if (url.endsWith('oauth-authorization-server')) return response({ authorization_endpoint: authMeta.authorization_endpoint, token_endpoint: authMeta.token_endpoint });
      return response('missing', 404);
    });
    await expect(discoverOAuth('https://tools.example.com/mcp')).resolves.toMatchObject({ tokenEndpoint: authMeta.token_endpoint });
    await expect(startMcpOAuth({ serverId: 's1', name: 'Notes', url: 'https://tools.example.com/mcp' })).rejects.toThrow(/does not offer automatic sign-in/);
    await expect(completeMcpOAuth('atlas://mcp/oauth?code=abc&state=wrong')).rejects.toThrow(/expired or was already used/);
    await expect(completeMcpOAuth('atlas://mcp/oauth?error=access_denied&error_description=No')).rejects.toThrow('No');
    await expect(completeMcpOAuth('https://example.com/other')).rejects.toThrow(/not an MCP sign-in reply/);
  });
});

/** MCP connector health, actionable errors, token renewal failure, client auth and platform limits (audit C14). */
import {
  callServerTool, httpStatusError, listServerTools, mcpHealthSnapshot, mcpServerHealth, mcpServerHealthLine, resetMcpHealth,
} from '../../../src/mcp/client';
import { _clearPendingOAuthForTesting, completeMcpOAuth, refreshOAuthAccessToken, startMcpOAuth } from '../../../src/mcp/oauth';
import { desktopStdioAvailable, stdioRpc } from '../../../src/mcp/stdio';

const reply = (body: unknown, contentType = 'application/json', status = 200) => ({
  ok: status >= 200 && status < 300, status, url: 'https://example.com/mcp',
  headers: { get: (name: string) => (name.toLowerCase() === 'content-type' ? contentType : null) },
  text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
});

const echo = (result: unknown, init: { body?: string }) => reply({ jsonrpc: '2.0', id: JSON.parse(String(init.body)).id, result });

describe('MCP connector health and actionable errors', () => {
  const fetchMock = jest.fn();
  const connection = { url: 'https://example.com/mcp', serverId: 'notes' };

  beforeEach(() => {
    fetchMock.mockReset();
    (global as any).fetch = fetchMock;
    resetMcpHealth();
    _clearPendingOAuthForTesting();
  });

  it('records a successful call, an error and then recovery', async () => {
    fetchMock.mockImplementationOnce(async (_url: string, init: { body?: string }) => echo({ tools: [{ name: 'a' }] }, init));
    await listServerTools(connection);
    expect(mcpServerHealth(connection)).toMatchObject({ ok: true, transport: 'http', auth: 'ok' });
    expect(mcpServerHealth(connection)?.lastOkAt).toBeGreaterThan(0);
    expect(mcpServerHealthLine(connection)).toMatch(/^Connected \(http\); last success /);

    fetchMock.mockResolvedValueOnce(reply('broken', 'text/plain', 503));
    await expect(listServerTools(connection)).rejects.toThrow(/status 503.*internal error/);
    const failed = mcpServerHealth(connection);
    expect(failed).toMatchObject({ ok: false, auth: 'ok' });
    expect(failed?.error).toMatch(/status 503/);
    expect(mcpServerHealthLine(connection)).toMatch(/^Unavailable \(http\): The server answered with status 503/);
    expect(mcpHealthSnapshot()).toHaveLength(1);

    fetchMock.mockImplementationOnce(async (_url: string, init: { body?: string }) => echo({ tools: [{ name: 'b' }] }, init));
    await listServerTools(connection);
    expect(mcpServerHealth(connection)).toMatchObject({ ok: true });
    expect(mcpServerHealth(connection)?.error).toBeUndefined();
  });

  it('marks a 401 as needing sign-in and explains a failed renewal', async () => {
    const oauth = { clientId: 'client-oauth', tokenEndpoint: 'https://auth.example.com/token', refreshToken: 'refresh-1' };
    fetchMock
      .mockResolvedValueOnce(reply('no', 'application/json', 401))
      .mockResolvedValueOnce(reply('invalid_grant', 'application/json', 400));
    await expect(callServerTool({ ...connection, oauth }, { name: 'list_notes', arguments: {} }))
      .rejects.toThrow(/status 401 and the sign-in could not be renewed: The sign-in has ended\. Sign in again\./);
    expect(fetchMock.mock.calls[1][0]).toBe('https://auth.example.com/token');
    expect(String(fetchMock.mock.calls[1][1].body)).toContain('grant_type=refresh_token');
    expect(mcpServerHealth({ ...connection, oauth })).toMatchObject({ ok: false, auth: 'needs-sign-in' });
    expect(mcpServerHealthLine({ ...connection, oauth })).toMatch(/^Needs sign-in \(http\)/);

    fetchMock.mockResolvedValueOnce(reply('no', 'application/json', 401));
    await expect(listServerTools(connection)).rejects.toThrow(/status 401.*sign in again/);
    expect(mcpServerHealth(connection)?.auth).toBe('needs-sign-in');
  });

  it('gives a specific action for each HTTP status', () => {
    expect(httpStatusError(401)).toMatch(/status 401.*sign in again/);
    expect(httpStatusError(403)).toMatch(/status 403.*permission/);
    expect(httpStatusError(404)).toMatch(/status 404.*address/);
    expect(httpStatusError(429)).toMatch(/status 429.*limiting/);
    expect(httpStatusError(500)).toMatch(/status 500.*internal error/);
    expect(httpStatusError(418)).toMatch(/status 418.*address and the token/);
  });

  it('keeps local stdio servers limited to the Windows host and reports the platform limit', async () => {
    const g = globalThis as { atlasHost?: { ext?: (name: string, req?: unknown) => Promise<unknown> } };
    delete g.atlasHost;
    expect(desktopStdioAvailable()).toBe(false);
    await expect(stdioRpc({ command: 'node', args: ['server.js'] }, { jsonrpc: '2.0', id: 1, method: 'tools/list' }))
      .rejects.toThrow(/run only in the Windows app/);
    const ext = jest.fn(async () => ({ result: { tools: [] } }));
    g.atlasHost = { ext };
    expect(desktopStdioAvailable()).toBe(true);
    await expect(stdioRpc({ command: 'node', args: ['server.js'] }, { jsonrpc: '2.0', id: 2, method: 'tools/list' }))
      .resolves.toEqual({ result: { tools: [] } });
    expect(ext).toHaveBeenCalledWith('mcp:request', { server: { command: 'node', args: ['server.js'] }, payload: { jsonrpc: '2.0', id: 2, method: 'tools/list' } });
    delete g.atlasHost;
  });
});

describe('MCP OAuth client authentication', () => {
  const fetchMock = jest.fn();
  const authMeta = {
    authorization_endpoint: 'https://auth.example.com/authorize', token_endpoint: 'https://auth.example.com/token',
    registration_endpoint: 'https://auth.example.com/register',
  };
  beforeEach(() => {
    fetchMock.mockReset();
    (global as any).fetch = fetchMock;
    _clearPendingOAuthForTesting();
  });

  it('sends the issued client secret with the code exchange and with refresh', async () => {
    fetchMock.mockImplementation(async (url: string, init?: { body?: string }) => {
      if (url.includes('protected-resource')) return reply({ authorization_servers: ['https://auth.example.com'], resource: 'https://server.example.com/mcp' });
      if (url.endsWith('oauth-authorization-server')) return reply(authMeta);
      if (url.endsWith('/register')) return reply({ client_id: 'client-secret-id', client_secret: 'sec-123' });
      if (url.endsWith('/token')) {
        const form = String(init?.body || '');
        if (form.includes('grant_type=authorization_code')) return reply({ access_token: 'tok-1', refresh_token: 'ref-1' });
        if (form.includes('grant_type=refresh_token')) return reply({ access_token: 'tok-2' });
      }
      return reply('missing', 'application/json', 404);
    });
    const link = await startMcpOAuth({ serverId: 'secure', name: 'Secure', url: 'https://server.example.com/mcp' });
    const state = new URL(link).searchParams.get('state');
    const done = await completeMcpOAuth(`atlas://mcp/oauth?code=code-1&state=${state}`);
    expect(done.token).toBe('tok-1');
    expect(done.oauth.clientSecret).toBe('sec-123');
    const tokenCalls = fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/token'));
    expect(String(tokenCalls[0][1].body)).toContain('client_secret=sec-123');
    expect(String(tokenCalls[0][1].body)).toContain('client_id=client-secret-id');
    const fresh = await refreshOAuthAccessToken(done.oauth);
    expect(fresh.token).toBe('tok-2');
    const refreshCall = fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/token'))[1];
    expect(String(refreshCall[1].body)).toContain('client_secret=sec-123');
    expect(fresh.oauth.clientSecret).toBe('sec-123');
  });

  it('fails with an actionable message when refresh has no token or is refused', async () => {
    await expect(refreshOAuthAccessToken({ clientId: 'c', tokenEndpoint: 'https://auth.example.com/token' })).rejects.toThrow(/sign-in has ended\. Sign in again/);
    fetchMock.mockResolvedValueOnce(reply({ error: 'invalid_grant' }, 'application/json', 400));
    await expect(refreshOAuthAccessToken({ clientId: 'c', tokenEndpoint: 'https://auth.example.com/token', refreshToken: 'r' })).rejects.toThrow(/sign-in has ended\. Sign in again/);
  });
});

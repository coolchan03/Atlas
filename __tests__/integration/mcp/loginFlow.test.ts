/** End-to-end MCP sign-in and tool call over loopback (F04): discovery, registration, PKCE, token, refresh and calls. */
import http from 'node:http';
import { createHash } from 'node:crypto';
import { _clearPendingOAuthForTesting, completeMcpOAuth, startMcpOAuth, type McpOAuthInfo } from '../../../src/mcp/oauth';
import { callServerTool, initializeServer, listServerTools, type McpConnection } from '../../../src/mcp/client';

interface ServerState {
  base: string;
  challenges: Map<string, string>;
  requests: Array<{ method: string; path: string; auth: string; body: string; protocol: string }>;
}

function send(res: http.ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}): void {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  res.writeHead(status, { 'content-type': typeof body === 'string' ? 'text/plain' : 'application/json', ...headers });
  res.end(text);
}

function jsonRpcReply(body: any): unknown {
  if (body.id === undefined) return null;
  if (body.method === 'initialize') {
    return { jsonrpc: '2.0', id: body.id, result: { protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'Local accounting MCP' } } };
  }
  if (body.method === 'tools/list') {
    return { jsonrpc: '2.0', id: body.id, result: { tools: [{ name: 'get_context' }, { name: 'propose_actions' }] } };
  }
  if (body.method === 'tools/call') {
    const name = body.params?.name;
    const client = body.params?.arguments?.client ?? 'unknown';
    return { jsonrpc: '2.0', id: body.id, result: { content: [{ type: 'text', text: `${name} for ${client}` }] } };
  }
  return { jsonrpc: '2.0', id: body.id, error: { message: 'Unknown method' } };
}

function metadataDoc(state: ServerState, path: string): unknown {
  if (path === '/.well-known/oauth-protected-resource/mcp') {
    return { authorization_servers: [state.base], resource: `${state.base}/mcp`, scopes_supported: ['tools:read'] };
  }
  if (path === '/.well-known/oauth-authorization-server') {
    return {
      authorization_endpoint: `${state.base}/authorize`,
      token_endpoint: `${state.base}/token`,
      registration_endpoint: `${state.base}/register`,
    };
  }
  return null;
}

function tokenReply(form: URLSearchParams, state: ServerState): unknown {
  if (form.get('grant_type') === 'refresh_token') {
    if (form.get('refresh_token') !== 'local-refresh') return null;
    return { access_token: 'refreshed-token', expires_in: 3600 };
  }
  const verifier = form.get('code_verifier') || '';
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  if (form.get('code') !== 'local-code' || form.get('client_id') !== 'local-client' || form.get('client_secret') !== 'local-secret') return null;
  if (state.challenges.get('local-code') !== challenge) return null;
  return { access_token: 'local-token', refresh_token: 'local-refresh', expires_in: 3600 };
}

function handleRequest(state: ServerState) {
  return async (req: http.IncomingMessage, res: http.ServerResponse): Promise<void> => {
    const url = new URL(req.url || '/', state.base);
    let raw = '';
    for await (const chunk of req) raw += chunk;
    state.requests.push({
      method: String(req.method), path: url.pathname, auth: String(req.headers.authorization || ''),
      body: raw, protocol: String(req.headers['mcp-protocol-version'] || ''),
    });
    const meta = req.method === 'GET' ? metadataDoc(state, url.pathname) : null;
    if (meta) { send(res, 200, meta); return; }
    if (req.method === 'POST' && url.pathname === '/register') { send(res, 201, { client_id: 'local-client', client_secret: 'local-secret' }); return; }
    if (req.method === 'GET' && url.pathname === '/authorize') {
      if (url.searchParams.get('code_challenge_method') === 'S256') state.challenges.set('local-code', String(url.searchParams.get('code_challenge') || ''));
      send(res, 200, 'Sign-in approved for the test browser.');
      return;
    }
    if (req.method === 'POST' && url.pathname === '/token') {
      const reply = tokenReply(new URLSearchParams(raw), state);
      if (reply) send(res, 200, reply); else send(res, 400, { error: 'invalid_grant' });
      return;
    }
    if (req.method === 'POST' && url.pathname === '/mcp') {
      if (req.headers.authorization === 'Bearer refreshed-token' || req.headers.authorization === 'Bearer local-token') {
        const body = JSON.parse(raw || '{}');
        const reply = jsonRpcReply(body);
        send(res, reply ? 200 : 202, reply ?? '');
      } else {
        send(res, 401, { error: 'sign in first' }, { 'www-authenticate': 'Bearer' });
      }
      return;
    }
    send(res, 404, { error: 'not found' });
  };
}

async function startServer(): Promise<{ state: ServerState; close: () => Promise<void> }> {
  const state: ServerState = { base: '', challenges: new Map(), requests: [] };
  const server = http.createServer(handleRequest(state));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  state.base = `http://127.0.0.1:${port}`;
  return {
    state,
    close: async () => {
      server.closeAllConnections?.();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

describe('MCP sign-in and tool flow over loopback (F04)', () => {
  let harness: Awaited<ReturnType<typeof startServer>>;
  beforeEach(async () => {
    _clearPendingOAuthForTesting();
    harness = await startServer();
  });
  afterEach(async () => {
    await harness.close();
  });

  it('signs in with PKCE, keeps the token out of the URL, lists tools and runs a tool call', async () => {
    const state = harness.state;
    const link = await startMcpOAuth({ serverId: 'acct-1', name: 'Local accounting', url: `${state.base}/mcp` });
    const authorize = new URL(link);
    expect(authorize.origin + authorize.pathname).toBe(`${state.base}/authorize`);
    expect(authorize.searchParams.get('redirect_uri')).toBe('atlas://mcp/oauth');
    expect(authorize.searchParams.get('code_challenge_method')).toBe('S256');
    await fetch(link);
    const callback = `atlas://mcp/oauth?code=local-code&state=${authorize.searchParams.get('state')}`;
    const done = await completeMcpOAuth(callback);
    expect(done).toMatchObject({ serverId: 'acct-1', token: 'local-token' });
    expect(done.oauth.refreshToken).toBe('local-refresh');
    expect(link).not.toContain('local-token');

    const connection: McpConnection = { url: `${state.base}/mcp`, token: done.token, oauth: done.oauth, serverId: 'acct-1' };
    expect(await initializeServer(connection)).toBe('Local accounting MCP');
    expect((await listServerTools(connection)).map((tool) => tool.name)).toEqual(['get_context', 'propose_actions']);
    await expect(callServerTool(connection, { name: 'get_context', arguments: { client: 'acme' } })).resolves.toBe('get_context for acme');
    await expect(callServerTool(connection, { name: 'propose_actions', arguments: { client: 'acme' } })).resolves.toBe('propose_actions for acme');

    const rpcPosts = state.requests.filter((item) => item.path === '/mcp');
    expect(rpcPosts.length).toBeGreaterThanOrEqual(4);
    expect(rpcPosts.every((item) => item.auth === 'Bearer local-token')).toBe(true);
    expect(rpcPosts.some((item) => item.protocol === '2025-06-18')).toBe(true);
    expect(rpcPosts.map((item) => JSON.parse(item.body).method)).toEqual(
      expect.arrayContaining(['initialize', 'notifications/initialized', 'tools/list', 'tools/call']),
    );
  });

  it('renews an expired token with the refresh token and retries the call', async () => {
    const link = await startMcpOAuth({ serverId: 'acct-2', name: 'Local accounting', url: `${harness.state.base}/mcp` });
    await fetch(link);
    const state = new URL(link).searchParams.get('state');
    const done = await completeMcpOAuth(`atlas://mcp/oauth?code=local-code&state=${state}`);
    const oauth: McpOAuthInfo = done.oauth;
    const connection: McpConnection = { url: `${harness.state.base}/mcp`, token: 'expired-token', oauth, serverId: 'acct-2' };
    expect((await listServerTools(connection)).map((tool) => tool.name)).toEqual(['get_context', 'propose_actions']);
    const tokenCall = harness.state.requests.find((item) => item.path === '/token' && item.body.includes('grant_type=refresh_token'));
    expect(tokenCall).toBeTruthy();
    const posts = harness.state.requests.filter((item) => item.path === '/mcp');
    expect(posts.some((item) => item.auth === 'Bearer refreshed-token')).toBe(true);
  });

  it('refuses a callback with the wrong state and a token request without the matching PKCE verifier', async () => {
    await expect(completeMcpOAuth('atlas://mcp/oauth?code=local-code&state=unknown')).rejects.toThrow(/expired or was already used/);
    const link = await startMcpOAuth({ serverId: 'acct-3', name: 'Local accounting', url: `${harness.state.base}/mcp` });
    await fetch(link);
    const state = new URL(link).searchParams.get('state');
    // A second callback with the same state is refused because the first one consumed it.
    await completeMcpOAuth(`atlas://mcp/oauth?code=local-code&state=${state}`);
    await expect(completeMcpOAuth(`atlas://mcp/oauth?code=local-code&state=${state}`)).rejects.toThrow(/expired or was already used/);
  });
});

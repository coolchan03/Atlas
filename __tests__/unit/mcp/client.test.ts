/** The MCP client over HTTP: JSON-RPC calls, SSE replies, tool calls and config import. Fetch is faked. */
import { callServerTool, checkServerUrl, getServerPrompt, initializeServer, listServerPrompts, listServerResources, listServerTools, mcpModelToolName, mcpServerToolPrefix, modelSchema, parseMcpConfig, readServerResource, validateToolArguments } from '../../../src/mcp/client';

const reply = (body: unknown, contentType = 'application/json', status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: (name: string) => (name.toLowerCase() === 'content-type' ? contentType : null) },
  text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
});

describe('MCP client', () => {
  const fetchMock = jest.fn();
  beforeEach(() => { fetchMock.mockReset(); (global as any).fetch = fetchMock; });

  it('only accepts http(s) server addresses', () => {
    expect(checkServerUrl(' https://example.com/mcp ')).toBe('https://example.com/mcp');
    expect(() => checkServerUrl('example.com/mcp')).toThrow(/https:\/\//);
    expect(() => checkServerUrl('ftp://example.com')).toThrow(/https:\/\//);
  });

  it('opens a session: initialize, then the initialized notice, then lists tools with the token', async () => {
    fetchMock
      .mockResolvedValueOnce(reply({ jsonrpc: '2.0', id: 1, result: { serverInfo: { name: 'Notes server' } } }))
      .mockResolvedValueOnce(reply('', 'application/json', 202))
      .mockResolvedValueOnce(reply({ jsonrpc: '2.0', id: 2, result: { tools: [{ name: 'list_notes', description: 'List notes', inputSchema: { type: 'object', properties: { tag: { type: 'string' } }, required: ['tag'] } }] } }));

    await expect(initializeServer({ url: 'https://example.com/mcp', token: 'secret' })).resolves.toBe('Notes server');
    const tools = await listServerTools({ url: 'https://example.com/mcp', token: 'secret' });

    expect(tools).toEqual([{ name: 'list_notes', description: 'List notes', inputSchema: expect.objectContaining({ type: 'object' }) }]);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://example.com/mcp');
    expect(init.headers.authorization).toBe('Bearer secret');
    expect(JSON.parse(init.body).method).toBe('initialize');
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).method).toBe('notifications/initialized');
    expect(JSON.parse(fetchMock.mock.calls[2][1].body).method).toBe('tools/list');
  });

  it('reads a server-sent-event reply and follows a next page', async () => {
    // The stream carries the request's own id, and a notification without an id that must be skipped first.
    fetchMock
      .mockImplementationOnce(async (_url: string, init: { body: string }) => {
        const id = JSON.parse(init.body).id;
        const sse = `event: message\ndata: {"jsonrpc":"2.0","method":"notifications/progress"}\n\nevent: message\ndata: {"jsonrpc":"2.0","id":${id},"result":{"tools":[{"name":"a"}],"nextCursor":"page2"}}\n\n`;
        return reply(sse, 'text/event-stream');
      })
      .mockImplementationOnce(async (_url: string, init: { body: string }) => reply({ jsonrpc: '2.0', id: JSON.parse(init.body).id, result: { tools: [{ name: 'b' }] } }));
    const tools = await listServerTools({ url: 'https://example.com/mcp' });
    expect(tools.map((t) => t.name)).toEqual(['a', 'b']);
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).params).toEqual({ cursor: 'page2' });
  });

  it('runs a tool and joins its text parts; a server error becomes a thrown error', async () => {
    fetchMock.mockResolvedValueOnce(reply({ jsonrpc: '2.0', id: 1, result: { content: [{ type: 'text', text: 'Note one' }, { type: 'text', text: 'Note two' }] } }));
    await expect(callServerTool({ url: 'https://example.com/mcp' }, { name: 'list_notes', arguments: { tag: 'work' } })).resolves.toBe('Note one\nNote two');
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body).toMatchObject({ method: 'tools/call', params: { name: 'list_notes', arguments: { tag: 'work' } } });

    fetchMock.mockResolvedValueOnce(reply({ jsonrpc: '2.0', id: 2, result: { isError: true, content: [{ type: 'text', text: 'Tag not found' }] } }));
    await expect(callServerTool({ url: 'https://example.com/mcp' }, { name: 'list_notes', arguments: { tag: 'x' } })).rejects.toThrow('Tag not found');
  });

  it('reports a failed status and an unreachable server in plain words', async () => {
    fetchMock.mockResolvedValueOnce(reply('nope', 'text/plain', 401));
    await expect(listServerTools({ url: 'https://example.com/mcp' })).rejects.toThrow(/status 401/);
    fetchMock.mockRejectedValueOnce(new TypeError('Network request failed'));
    await expect(listServerTools({ url: 'https://example.com/mcp' })).rejects.toThrow(/Could not reach the server/);
  });

  it('imports a Claude/OpenClaw style config: web servers added, local command servers skipped', () => {
    const parsed = parseMcpConfig(JSON.stringify({
      mcpServers: {
        notes: { url: 'https://notes.example.com/mcp', headers: { Authorization: 'Bearer abc' } },
        local: { command: 'npx', args: ['-y', 'some-server'] },
        bad: { url: 'not-a-url' },
      },
    }));
    expect(parsed.servers).toEqual([{ name: 'notes', url: 'https://notes.example.com/mcp', token: 'abc' }]);
    expect(parsed.skipped).toEqual(['local', 'bad']);
    expect(() => parseMcpConfig('not json')).toThrow(/not valid JSON/);
    expect(() => parseMcpConfig('{"foo":1}')).toThrow(/No MCP servers/);
  });

  it('takes local command servers when allowed, and skips bad entries', () => {
    const text = JSON.stringify({ mcpServers: {
      local: { command: 'npx', args: ['-y', 'some-server'], env: { API_KEY: 'x' } },
      empty: { command: '  ' },
    } });
    expect(parseMcpConfig(text).servers).toEqual([]);
    const parsed = parseMcpConfig(text, { allowLocal: true });
    expect(parsed.servers).toEqual([{ name: 'local', command: 'npx', args: ['-y', 'some-server'], env: { API_KEY: 'x' } }]);
    expect(parsed.skipped).toEqual(['empty']);
  });

  it('sends custom config headers and lets a Bearer token win over an Authorization header', async () => {
    fetchMock.mockResolvedValueOnce(reply({ jsonrpc: '2.0', id: 1, result: { tools: [] } }));
    await listServerTools({ url: 'https://headers.example.com/mcp', token: 'secret', headers: { 'X-Api-Key': 'key-1' } });
    const init = fetchMock.mock.calls[0][1];
    expect(init.headers['X-Api-Key']).toBe('key-1');
    expect(init.headers.authorization).toBe('Bearer secret');
  });

  it('imports custom headers and keeps a non-Bearer Authorization header', () => {
    const parsed = parseMcpConfig(JSON.stringify({
      mcpServers: {
        notes: { url: 'https://notes.example.com/mcp', headers: { 'X-Api-Key': 'abc', Authorization: 'Basic xyz' } },
      },
    }));
    expect(parsed.servers[0]).toMatchObject({
      name: 'notes', url: 'https://notes.example.com/mcp',
      headers: { 'X-Api-Key': 'abc', Authorization: 'Basic xyz' },
    });
    expect(parsed.servers[0].token).toBeUndefined();
  });

  it('keeps the session id and agreed protocol version for later calls', async () => {
    const withHeader = (body: unknown, headers: Record<string, string>, status = 200) => ({
      ...reply(body, 'application/json', status),
      headers: { get: (name: string) => headers[name.toLowerCase()] ?? (name.toLowerCase() === 'content-type' ? 'application/json' : null) },
    });
    fetchMock
      .mockResolvedValueOnce(withHeader({ jsonrpc: '2.0', id: 1, result: { serverInfo: { name: 'Modern' }, protocolVersion: '2025-03-26' } }, { 'mcp-session-id': 'sess-1' }))
      .mockResolvedValueOnce(reply('', 'application/json', 202))
      .mockResolvedValueOnce(reply({ jsonrpc: '2.0', id: 2, result: { tools: [{ name: 'list_notes' }] } }));
    const conn = { url: 'https://modern.example.com/mcp', serverId: 'modern' };
    await initializeServer(conn);
    await listServerTools(conn);
    const initCall = fetchMock.mock.calls[0][1];
    expect(JSON.parse(initCall.body).params.protocolVersion).toBe('2025-06-18');
    const toolsCall = fetchMock.mock.calls[2][1];
    expect(toolsCall.headers['mcp-session-id']).toBe('sess-1');
    expect(toolsCall.headers['mcp-protocol-version']).toBe('2025-03-26');
  });

  it('opens a new session and replays once when a server forgets the old session', async () => {
    const withSession = (body: unknown, status: number, sessionId?: string) => ({
      ...reply(body, 'application/json', status),
      headers: { get: (name: string) => (name.toLowerCase() === 'mcp-session-id' ? sessionId ?? null : name.toLowerCase() === 'content-type' ? 'application/json' : null) },
    });
    fetchMock
      .mockResolvedValueOnce(withSession({ jsonrpc: '2.0', id: 1, result: { serverInfo: { name: 'Modern' } } }, 200, 'old-session'))
      .mockResolvedValueOnce(reply('', 'application/json', 202))
      .mockResolvedValueOnce(withSession('gone', 404))
      .mockResolvedValueOnce(withSession({ jsonrpc: '2.0', id: 2, result: { serverInfo: { name: 'Modern' } } }, 200, 'new-session'))
      .mockResolvedValueOnce(reply('', 'application/json', 202))
      .mockResolvedValueOnce(reply({ jsonrpc: '2.0', id: 3, result: { tools: [{ name: 'list_notes' }] } }));
    const conn = { url: 'https://reconnect.example.com/mcp', serverId: 'reconnect' };
    await initializeServer(conn);
    await expect(listServerTools(conn)).resolves.toEqual([{ name: 'list_notes', description: undefined, inputSchema: undefined }]);
    const replay = fetchMock.mock.calls[5][1];
    expect(replay.headers['mcp-session-id']).toBe('new-session');
  });

  it('opens a session and replays when a stateful server refuses a call after an app restart', async () => {
    fetchMock
      .mockResolvedValueOnce(reply({ jsonrpc: '2.0', error: { code: -32000, message: 'Missing session' } }, 'application/json', 400))
      .mockResolvedValueOnce(reply({ jsonrpc: '2.0', id: 1, result: { serverInfo: { name: 'Modern' } } }))
      .mockResolvedValueOnce(reply('', 'application/json', 202))
      .mockResolvedValueOnce(reply({ jsonrpc: '2.0', id: 2, result: { content: [{ type: 'text', text: 'done' }] } }));
    const conn = { url: 'https://stateful.example.com/mcp', serverId: 'stateful' };
    await expect(callServerTool(conn, { name: 'list_notes', arguments: {} })).resolves.toBe('done');
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).method).toBe('initialize');
    expect(JSON.parse(fetchMock.mock.calls[3][1].body).method).toBe('tools/call');
  });

  it('renews an OAuth token once when a tool call answers 401', async () => {
    fetchMock
      .mockResolvedValueOnce(reply('no', 'application/json', 401))
      .mockResolvedValueOnce(reply({ access_token: 'fresh-token', expires_in: 3600 }))
      .mockResolvedValueOnce(reply({ jsonrpc: '2.0', id: 1, result: { tools: [{ name: 'list_notes' }] } }));
    const conn = {
      url: 'https://oauth.example.com/mcp', serverId: 'oauth', token: 'stale',
      oauth: { clientId: 'client-oauth', tokenEndpoint: 'https://auth.example.com/token', refreshToken: 'refresh-1' },
    };
    await expect(listServerTools(conn)).resolves.toHaveLength(1);
    const refreshBody = fetchMock.mock.calls[1][1].body;
    expect(refreshBody).toContain('grant_type=refresh_token');
    expect(fetchMock.mock.calls[2][1].headers.authorization).toBe('Bearer fresh-token');
  });

  it('lists and reads resources and gets prompts; a server without them gives empty lists', async () => {
    fetchMock
      .mockResolvedValueOnce(reply({ jsonrpc: '2.0', id: 1, result: { resources: [{ uri: 'note://1', name: 'Note 1', mimeType: 'text/plain' }] } }))
      .mockResolvedValueOnce(reply({ jsonrpc: '2.0', id: 2, result: { contents: [{ uri: 'note://1', text: 'Hello from the note' }] } }))
      .mockResolvedValueOnce(reply({ jsonrpc: '2.0', id: 3, result: { prompts: [{ name: 'weekly', description: 'Weekly review', arguments: [{ name: 'topic', required: true }] }] } }))
      .mockResolvedValueOnce(reply({ jsonrpc: '2.0', id: 4, result: { messages: [{ role: 'user', content: { type: 'text', text: 'Summarize this week' } }] } }))
      .mockResolvedValueOnce(reply({ jsonrpc: '2.0', error: { code: -32601, message: 'Method not found' } }))
      .mockResolvedValueOnce(reply({ jsonrpc: '2.0', error: { code: -32601, message: 'Method not found' } }));
    const conn = { url: 'https://example.com/mcp' };
    expect(await listServerResources(conn)).toEqual([{ uri: 'note://1', name: 'Note 1', description: undefined, mimeType: 'text/plain' }]);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ method: 'resources/list' });
    await expect(readServerResource(conn, 'note://1')).resolves.toBe('Hello from the note');
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toMatchObject({ method: 'resources/read', params: { uri: 'note://1' } });
    expect(await listServerPrompts(conn)).toEqual([{ name: 'weekly', description: 'Weekly review', arguments: [{ name: 'topic', description: undefined, required: true }] }]);
    await expect(getServerPrompt(conn, { name: 'weekly', arguments: { topic: 'tax' } })).resolves.toBe('Summarize this week');
    expect(JSON.parse(fetchMock.mock.calls[3][1].body)).toMatchObject({ method: 'prompts/get', params: { name: 'weekly', arguments: { topic: 'tax' } } });
    expect(await listServerResources(conn)).toEqual([]);
    expect(await listServerPrompts(conn)).toEqual([]);
  });

  it('checks tool arguments against the server schema before a call', () => {
    const schema = {
      type: 'object',
      properties: {
        tag: { type: 'string' },
        limit: { type: 'integer' },
        mode: { type: 'string', enum: ['fast', 'full'] },
        ids: { type: 'array', items: { type: 'string' } },
      },
      required: ['tag'],
    };
    expect(validateToolArguments(schema, { tag: 'work', limit: 2, mode: 'fast', ids: ['a'] })).toBeNull();
    expect(validateToolArguments(schema, {})).toBe('tag is required');
    expect(validateToolArguments(schema, { tag: 5 })).toBe('tag has the wrong type');
    expect(validateToolArguments(schema, { tag: 'x', limit: 1.5 })).toBe('limit has the wrong type');
    expect(validateToolArguments(schema, { tag: 'x', mode: 'bad' })).toBe('mode must be one of: fast, full');
    expect(validateToolArguments(schema, { tag: 'x', ids: [1] })).toBe('ids[0] has the wrong type');
    expect(validateToolArguments(schema, 'nope')).toBe('The arguments must be an object.');
    expect(validateToolArguments(undefined, { anything: true })).toBeNull();
  });

  it('builds safe tool names and always gives the model an object schema', () => {
    expect(mcpServerToolPrefix('Home Notes!')).toBe('mcp__home_notes__');
    expect(mcpModelToolName('Home Notes!', 'list.notes/2026')).toBe('mcp__home_notes__list_notes_2026');
    expect(mcpModelToolName('x'.repeat(40), 'y'.repeat(40)).length).toBeLessThanOrEqual(64);
    expect(modelSchema(undefined)).toEqual({ type: 'object', properties: {} });
    expect(modelSchema({ type: 'object', properties: { q: { type: 'string' } }, required: ['q', 3] })).toEqual({ type: 'object', properties: { q: { type: 'string' } }, required: ['q'] });
  });
});

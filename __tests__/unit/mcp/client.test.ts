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

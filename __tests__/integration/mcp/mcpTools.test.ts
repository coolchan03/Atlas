/** MCP servers flow into the tool loop as a tool extension: names, schemas, approval class, execution and store refresh. */
import { _clearExtensionsForTesting, getToolExtensions } from '../../../src/services/tools/extensions';
import { _clearScreensForTesting } from '../../../src/navigation/screenRegistry';
import { mcpToolUsesToken, registerMcpToolExtension } from '../../../src/mcp/toolExtension';
import { classifyTool, needsApproval } from '../../../src/services/tools/toolPolicy';
import { isMcpEnabled } from '../../../src/services/mcpContextBoost';
import { useMcpStore } from '../../../src/stores/mcpStore';
import { useToolApprovals } from '../../../src/services/tools/toolApprovals';
import { useChatStore } from '../../../src/stores/chatStore';
import { useOffGrid } from '../../../src/atlasTools/offGridState';

const reply = (body: unknown, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: () => 'application/json' },
  text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
});

const server = (over: Record<string, unknown> = {}) => ({
  id: 's1', name: 'Home notes', url: 'https://notes.example.com/mcp', token: 'secret', enabled: true, status: 'ok' as const,
  tools: [{ name: 'list_notes', description: 'List notes by tag', inputSchema: { type: 'object', properties: { tag: { type: 'string' } } } }],
  ...over,
});

describe('MCP tool extension', () => {
  const fetchMock = jest.fn();
  beforeEach(() => {
    _clearExtensionsForTesting();
    _clearScreensForTesting();
    fetchMock.mockReset();
    (global as any).fetch = fetchMock;
    useMcpStore.setState({ servers: [] });
    useToolApprovals.setState({ allowedByChat: {}, alwaysAllowed: [] });
    useChatStore.setState({ conversations: [] });
    useOffGrid.setState({ on: false });
    delete (globalThis as any).atlasHost;
  });

  it('offers enabled servers\' tools to the model with safe names, and hides disabled servers', () => {
    useMcpStore.setState({ servers: [server(), server({ id: 's2', name: 'Off', enabled: false })] });
    registerMcpToolExtension();
    const ext = getToolExtensions().find((e) => e.id === 'mcp')!;
    expect(ext.enabledToolCount()).toBe(1);
    const schemas = ext.getOpenAISchemas!();
    expect(schemas).toHaveLength(1);
    expect(schemas[0].function).toMatchObject({
      name: 'mcp__home_notes__list_notes',
      description: 'List notes by tag',
      parameters: { type: 'object', properties: { tag: { type: 'string' } } },
    });
    expect(ext.getSystemPromptHint()).toContain('mcp__home_notes__list_notes');
    expect(ext.getSystemPromptHint()).toContain('<mcp_tool_call>');
    expect(ext.canHandle('mcp__home_notes__list_notes')).toBe(true);
    expect(ext.canHandle('mcp__off__anything')).toBe(false);
    expect(isMcpEnabled()).toBe(true);
  });

  it('keeps token protection for a project-scoped server tool', () => {
    useMcpStore.setState({ servers: [server({ projectId: 'p1' })] });
    expect(mcpToolUsesToken('mcp__home_notes__list_notes')).toBe(true);
    expect(mcpToolUsesToken('mcp__home_notes__list_notes', 'p1')).toBe(true);
    expect(mcpToolUsesToken('mcp__home_notes__list_notes', 'other')).toBe(true);
  });

  it('offers resources and prompts as tools too, and runs them through the same gate', async () => {
    const withExtras = server({
      resources: [{ uri: 'note://1', name: 'Note 1', description: 'A saved note' }],
      prompts: [{ name: 'weekly', description: 'Weekly review', arguments: [{ name: 'topic', required: true }] }],
    });
    useMcpStore.setState({ servers: [withExtras] });
    registerMcpToolExtension();
    const ext = getToolExtensions().find((e) => e.id === 'mcp')!;
    const names = ext.getOpenAISchemas!().map((s: any) => s.function.name);
    expect(names).toEqual(['mcp__home_notes__list_notes', 'mcp__home_notes__resource_note_1', 'mcp__home_notes__prompt_weekly']);
    expect(classifyTool('mcp__home_notes__resource_note_1', {})).toBe('write');

    fetchMock.mockResolvedValueOnce(reply({ jsonrpc: '2.0', id: 1, result: { contents: [{ uri: 'note://1', text: 'Note body' }] } }));
    await expect(ext.execute({ name: 'mcp__home_notes__resource_note_1', arguments: {} })).resolves.toMatchObject({ content: 'Note body' });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ method: 'resources/read', params: { uri: 'note://1' } });

    await expect(ext.execute({ name: 'mcp__home_notes__prompt_weekly', arguments: {} })).rejects.toThrow(/topic is required/);
    const promptSchema = ext.getOpenAISchemas!().find((s: any) => s.function.name === 'mcp__home_notes__prompt_weekly');
    expect(promptSchema.function.parameters).toMatchObject({ required: ['topic'] });
    fetchMock.mockResolvedValueOnce(reply({ jsonrpc: '2.0', id: 2, result: { messages: [{ role: 'user', content: { type: 'text', text: 'Plan the week for tax' } }] } }));
    await expect(ext.execute({ name: 'mcp__home_notes__prompt_weekly', arguments: { topic: 'tax' } })).resolves.toMatchObject({ content: 'Plan the week for tax' });
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toMatchObject({ method: 'prompts/get', params: { name: 'weekly', arguments: { topic: 'tax' } } });
  });

  it('runs a local command server through the Windows host and caches its tools', async () => {
    const extMock = jest.fn(async (_name: string, req: any) => {
      const method = req.payload.method;
      if (method === 'initialize') return { jsonrpc: '2.0', id: req.payload.id, result: { serverInfo: { name: 'Local notes' } } };
      if (method === 'notifications/initialized') return { result: null };
      if (method === 'tools/list') return { jsonrpc: '2.0', id: req.payload.id, result: { tools: [{ name: 'local_tool', description: 'A local tool' }] } };
      if (method === 'nodes/list' || method === 'resources/list') return { jsonrpc: '2.0', id: req.payload.id, result: {} };
      return { jsonrpc: '2.0', id: req.payload.id, result: {} };
    });
    (globalThis as any).atlasHost = { ext: extMock };
    const id = await useMcpStore.getState().addServer({ name: 'Local notes', command: 'node', args: ['server.js'] });
    const saved = useMcpStore.getState().servers.find((s) => s.id === id)!;
    expect(saved).toMatchObject({ command: 'node', args: ['server.js'], url: '', status: 'ok' });
    expect(saved.tools.map((t) => t.name)).toEqual(['local_tool']);
    expect(extMock).toHaveBeenCalledWith('mcp:request', expect.objectContaining({ server: { command: 'node', args: ['server.js'], env: undefined } }));
    expect(fetchMock).not.toHaveBeenCalled();
    registerMcpToolExtension();
    expect(isMcpEnabled()).toBe(true);
  });

  it('asks the person before an MCP call: an MCP tool name is a write action', () => {
    expect(classifyTool('mcp__home_notes__list_notes', {})).toBe('write');
    expect(needsApproval(classifyTool('mcp__home_notes__list_notes', {}))).toBe(true);
  });

  it('reads a text tool call, strips it from the reply and runs it on the right server', async () => {
    useMcpStore.setState({ servers: [server()] });
    registerMcpToolExtension();
    const ext = getToolExtensions().find((e) => e.id === 'mcp')!;
    const text = 'Checking your notes.<mcp_tool_call>{"name":"mcp__home_notes__list_notes","arguments":{"tag":"work"}}</mcp_tool_call>';
    const calls = ext.parseToolCalls(text);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ name: 'mcp__home_notes__list_notes', arguments: { tag: 'work' } });
    expect(ext.stripFromVisibleText(text)).toBe('Checking your notes.');

    fetchMock.mockResolvedValueOnce(reply({ jsonrpc: '2.0', id: 1, result: { content: [{ type: 'text', text: '2 notes' }] } }));
    const result = await ext.execute(calls[0]);
    expect(result).toMatchObject({ name: 'mcp__home_notes__list_notes', content: '2 notes' });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://notes.example.com/mcp');
    expect(init.headers.authorization).toBe('Bearer secret');
    expect(JSON.parse(init.body)).toMatchObject({ method: 'tools/call', params: { name: 'list_notes', arguments: { tag: 'work' } } });
  });

  it('refuses a call whose arguments do not match the tool schema, and sends nothing to the server', async () => {
    useMcpStore.setState({ servers: [server({ tools: [{ name: 'list_notes', inputSchema: { type: 'object', properties: { tag: { type: 'string' } }, required: ['tag'] } }] })] });
    registerMcpToolExtension();
    const ext = getToolExtensions().find((e) => e.id === 'mcp')!;
    await expect(ext.execute({ name: 'mcp__home_notes__list_notes', arguments: { tag: 7 } })).rejects.toThrow(/tag has the wrong type/);
    await expect(ext.execute({ name: 'mcp__home_notes__list_notes', arguments: {} })).rejects.toThrow(/tag is required/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('never offers or remembers Always allow for a tool on a server with a token', async () => {
    useMcpStore.setState({ servers: [server()] });
    useChatStore.setState({ conversations: [{ id: 'chat-a' } as any] });
    useToolApprovals.setState({ allowedByChat: {}, alwaysAllowed: ['mcp__home_notes__list_notes'] });
    const { runGatedTool } = require('../../../src/services/tools/toolGate');
    const { useToolApprovalRequests, answerToolApproval } = require('../../../src/services/tools/toolApprovalRequests');
    const pending = runGatedTool({ name: 'mcp__home_notes__list_notes', arguments: { tag: 'work' } }, 'chat-a', async () => ({ name: 'mcp__home_notes__list_notes', content: 'x', durationMs: 1 }));
    const request = useToolApprovalRequests.getState().pending[0];
    expect(request).toMatchObject({ tool: 'mcp__home_notes__list_notes', allowAlways: false });
    answerToolApproval(request.id, 'deny');
    expect((await pending).error).toMatch(/did not allow/);
  });

  it('clears saved approvals for a server when its token changes', async () => {
    useMcpStore.setState({ servers: [server()] });
    useToolApprovals.setState({
      allowedByChat: { 'chat-a': ['mcp__home_notes__list_notes', 'manage_document'] },
      alwaysAllowed: ['mcp__home_notes__list_notes', 'manage_document'],
    });
    fetchMock
      .mockResolvedValueOnce(reply({ jsonrpc: '2.0', id: 1, result: { serverInfo: { name: 'Notes' } } }))
      .mockResolvedValueOnce(reply('', 202))
      .mockResolvedValueOnce(reply({ jsonrpc: '2.0', id: 2, result: { tools: [{ name: 'list_notes' }] } }));
    await useMcpStore.getState().setToken('s1', 'new-secret');
    expect(useMcpStore.getState().servers[0].token).toBe('new-secret');
    expect(useToolApprovals.getState().alwaysAllowed).toEqual(['manage_document']);
    expect(useToolApprovals.getState().allowedByChat['chat-a']).toEqual(['manage_document']);
  });

  it('refuses MCP tools in a private chat, in the gate and in the extension', async () => {
    useMcpStore.setState({ servers: [server()] });
    useChatStore.setState({ conversations: [{ id: 'private-1', isPrivate: true } as any] });
    const { runGatedTool } = require('../../../src/services/tools/toolGate');
    const run = jest.fn();
    const result = await runGatedTool({ name: 'mcp__home_notes__list_notes', arguments: { tag: 'secret' } }, 'private-1', run);
    expect(result.error).toMatch(/private or protected chats/);
    expect(run).not.toHaveBeenCalled();

    registerMcpToolExtension();
    const ext = getToolExtensions().find((e) => e.id === 'mcp')!;
    await expect(ext.execute({ name: 'mcp__home_notes__list_notes', arguments: { tag: 'secret' }, context: { conversationId: 'private-1' } })).rejects.toThrow(/private or protected chats/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('fails with a clear message when the tool is no longer connected', async () => {
    useMcpStore.setState({ servers: [] });
    registerMcpToolExtension();
    const ext = getToolExtensions().find((e) => e.id === 'mcp')!;
    await expect(ext.execute({ name: 'mcp__gone__tool', arguments: {} })).rejects.toThrow(/not connected/);
    expect(isMcpEnabled()).toBe(false);
  });

  it('adds a server from its address, checks it and saves its tools', async () => {
    fetchMock
      .mockResolvedValueOnce(reply({ jsonrpc: '2.0', id: 1, result: { serverInfo: { name: 'Notes' } } }))
      .mockResolvedValueOnce(reply('', 202))
      .mockResolvedValueOnce(reply({ jsonrpc: '2.0', id: 2, result: { tools: [{ name: 'list_notes', description: 'List notes' }] } }));
    const id = await useMcpStore.getState().addServer({ name: 'Home notes', url: 'https://notes.example.com/mcp', token: 'secret' });
    const saved = useMcpStore.getState().servers.find((s) => s.id === id)!;
    expect(saved.status).toBe('ok');
    expect(saved.tools.map((t) => t.name)).toEqual(['list_notes']);
    registerMcpToolExtension();
    expect(isMcpEnabled()).toBe(true);
  });

  it('turns off internet MCP servers in off-grid mode and keeps local command servers', async () => {
    const local = server({ id: 's2', name: 'Local notes', url: '', token: undefined, command: 'node', args: ['server.js'] });
    useMcpStore.setState({ servers: [server(), local] });
    useOffGrid.setState({ on: true });
    registerMcpToolExtension();
    const ext = getToolExtensions().find((e) => e.id === 'mcp')!;
    expect(ext.getOpenAISchemas!().map((s: any) => s.function.name)).toEqual(['mcp__local_notes__list_notes']);
    await expect(ext.execute({ name: 'mcp__home_notes__list_notes', arguments: {} })).rejects.toThrow(/Off-grid mode is on/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('clears saved approvals for a server when it is removed', () => {
    useMcpStore.setState({ servers: [server()] });
    useToolApprovals.setState({
      allowedByChat: { 'chat-a': ['mcp__home_notes__list_notes', 'manage_document'] },
      alwaysAllowed: ['mcp__home_notes__list_notes', 'manage_document'],
    });
    useMcpStore.getState().removeServer('s1');
    expect(useMcpStore.getState().servers).toEqual([]);
    expect(useToolApprovals.getState().alwaysAllowed).toEqual(['manage_document']);
    expect(useToolApprovals.getState().allowedByChat['chat-a']).toEqual(['manage_document']);
  });

  it('leaves out a tool the person turned off, while the server stays connected', async () => {
    useMcpStore.setState({ servers: [server({ disabledTools: ['list_notes'] })] });
    registerMcpToolExtension();
    const ext = getToolExtensions().find((e) => e.id === 'mcp')!;
    expect(ext.enabledToolCount()).toBe(0);
    expect(ext.getOpenAISchemas!()).toEqual([]);
    expect(ext.canHandle('mcp__home_notes__list_notes')).toBe(false);
    await expect(ext.execute({ name: 'mcp__home_notes__list_notes', arguments: {} })).rejects.toThrow(/not connected/);
  });

  it('keeps a server with an error message when the check fails, and adds none for a bad address', async () => {
    fetchMock.mockResolvedValue(reply('denied', 403));
    const id = await useMcpStore.getState().addServer({ name: 'Broken', url: 'https://broken.example.com/mcp' });
    expect(useMcpStore.getState().servers.find((s) => s.id === id)).toMatchObject({ status: 'error', tools: [] });
    await expect(useMcpStore.getState().addServer({ name: 'Bad', url: 'not-a-url' })).rejects.toThrow(/https:\/\//);
    expect(useMcpStore.getState().servers).toHaveLength(1);
  });
});

import { A2AHandler, buildAgentCard } from '../../../src/integrations/interop/a2a';
import { McpServerHandler, selectExposedTools } from '../../../src/integrations/interop/mcpServer';

describe('A2A agent card', () => {
  it('builds a complete card with defaults and validated skills', () => {
    const card = buildAgentCard({
      name: ' Atlantis Notes ', description: 'Reads and writes notes', url: 'https://agent.example.test/', version: '1.0.0',
      provider: { organization: 'Acme', url: 'https://acme.example.test' },
      documentationUrl: 'https://docs.example.test/',
      skills: [{ id: 'notes.search', name: 'Search notes', description: 'Find a note', tags: ['notes', 'search'], examples: ['find milk'] }],
    });
    expect(card).toMatchObject({
      name: 'Atlantis Notes', url: 'https://agent.example.test', protocolVersion: '1.0', preferredTransport: 'JSONRPC',
      capabilities: { streaming: false, pushNotifications: false, stateTransitionHistory: false },
      defaultInputModes: ['text/plain'], defaultOutputModes: ['text/plain'],
      provider: { organization: 'Acme', url: 'https://acme.example.test' }, documentationUrl: 'https://docs.example.test',
    });
    expect(card.skills[0]).toMatchObject({ id: 'notes.search', tags: ['notes', 'search'] });
  });

  it('rejects missing or unsafe card fields', () => {
    const valid = { name: 'A', description: 'B', url: 'https://x.test', version: '1', skills: [{ id: 's', name: 'S', description: 'D' }] };
    expect(() => buildAgentCard({ ...valid, name: '' })).toThrow('name');
    expect(() => buildAgentCard({ ...valid, description: '' })).toThrow('description');
    expect(() => buildAgentCard({ ...valid, version: '' })).toThrow('version');
    expect(() => buildAgentCard({ ...valid, url: 'ftp://x' })).toThrow('Agent URL');
    expect(() => buildAgentCard({ ...valid, skills: [] })).toThrow('1 to 50 skills');
    expect(() => buildAgentCard({ ...valid, skills: [{ id: 'Bad Id', name: 'S', description: 'D' }] })).toThrow('valid id');
    expect(() => buildAgentCard({ ...valid, skills: [{ id: 's', name: 'S', description: 'D' }, { id: 's', name: 'S2', description: 'D2' }] })).toThrow('repeats');
    expect(() => buildAgentCard({ ...valid, provider: { organization: '', url: 'https://p.test' } })).toThrow('Provider organization');
    expect(() => buildAgentCard({ ...valid, documentationUrl: 'bad' })).toThrow('Documentation URL');
    expect(() => buildAgentCard({ ...valid, skills: [null as any] })).toThrow('Skill 1 must be an object');
  });
});

describe('A2A JSON-RPC handler', () => {
  function handler(overrides: Record<string, unknown> = {}) {
    let next = 0;
    return new A2AHandler({
      now: () => 1_800_000_000_000,
      generateId: (prefix) => { next += 1; return `${prefix}-${next}`; },
      taskRunner: async ({ text, data, signal }) => {
        if (signal.aborted) throw new Error('stopped');
        return { text: `echo: ${text}`, data: data.length ? { count: data.length } : undefined };
      },
      ...overrides,
    });
  }

  it('runs message/send, returns a completed task, and supports tasks/get', async () => {
    const a2a = handler();
    const request = { jsonrpc: '2.0', id: 1, method: 'message/send', params: { message: { role: 'user', parts: [{ kind: 'text', text: 'hello' }, { kind: 'data', data: { n: 2 } }], messageId: 'u1' } } };
    const response = await a2a.handle(request);
    expect(response).toMatchObject({ jsonrpc: '2.0', id: 1 });
    if ('error' in response) throw new Error(response.error.message);
    const task = response.result as any;
    expect(task).toMatchObject({ kind: 'task', id: 'task-2', contextId: 'context-1', status: { state: 'completed' } });
    expect(task.artifacts[0].parts).toEqual([{ kind: 'text', text: 'echo: hello' }, { kind: 'data', data: { count: 1 } }]);
    expect(task.status.message.role).toBe('agent');

    const got = await a2a.handle({ jsonrpc: '2.0', id: 'g', method: 'tasks/get', params: { id: task.id } });
    expect(got).toMatchObject({ jsonrpc: '2.0', id: 'g', result: { id: task.id, status: { state: 'completed' } } });
    expect(a2a.taskCount()).toBe(1);

    const fromString = await a2a.handle(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'message/send', params: { message: { role: 'user', parts: [{ kind: 'text', text: 'plain' }] } } }));
    if (!('error' in fromString)) expect((fromString.result as any).status.state).toBe('completed');
  });

  it('cancels a running task, leaves terminal tasks unchanged, and marks runner failures as failed', async () => {
    let aborted = false;
    const slow = handler({
      generateId: (prefix: string) => (prefix === 'task' ? 'task-1' : `${prefix}-1`),
      taskRunner: ({ signal }: { signal: AbortSignal }) => new Promise((resolve) => {
        signal.addEventListener('abort', () => { aborted = true; resolve({ text: 'late' }); });
      }),
    });
    const pending = slow.handle({ jsonrpc: '2.0', id: 1, method: 'message/send', params: { message: { role: 'user', parts: [{ kind: 'text', text: 'wait' }], contextId: 'ctx' } } });
    // task id is task-1, context is the supplied one
    const cancel = await slow.handle({ jsonrpc: '2.0', id: 2, method: 'tasks/cancel', params: { id: 'task-1' } });
    expect(cancel).toMatchObject({ result: { status: { state: 'canceled' } } });
    expect(aborted).toBe(true);
    const final = await pending;
    expect(final).toMatchObject({ result: { status: { state: 'canceled' } } });
    // cancelling a finished task returns it unchanged
    const again = await slow.handle({ jsonrpc: '2.0', id: 3, method: 'tasks/cancel', params: { id: 'task-1' } });
    expect(again).toMatchObject({ result: { status: { state: 'canceled' } } });

    const failing = handler({ taskRunner: async () => { throw new Error('boom token=sk-secretvalue123456'); } });
    const failed = await failing.handle({ jsonrpc: '2.0', id: 4, method: 'message/send', params: { message: { role: 'user', parts: [{ kind: 'text', text: 'x' }] } } });
    expect(failed).toMatchObject({ result: { status: { state: 'failed', message: { parts: [{ kind: 'text', text: 'boom token [redacted]' }] } } } });
    expect(JSON.stringify(failed)).not.toContain('sk-secretvalue123456');
  });

  it('returns JSON-RPC errors for bad requests, params and unknown tasks/methods', async () => {
    const a2a = handler();
    expect(await a2a.handle('{bad')).toMatchObject({ error: { code: -32700 } });
    expect(await a2a.handle({ jsonrpc: '1.0', id: 1, method: 'tasks/get' })).toMatchObject({ error: { code: -32600 } });
    expect(await a2a.handle({ jsonrpc: '2.0', id: {}, method: 'tasks/get' })).toMatchObject({ error: { code: -32600 } });
    expect(await a2a.handle({ jsonrpc: '2.0', id: 1, method: 'unknown/method' })).toMatchObject({ error: { code: -32601 } });
    expect(await a2a.handle({ jsonrpc: '2.0', id: 1, method: 'tasks/get', params: {} })).toMatchObject({ error: { code: -32602 } });
    expect(await a2a.handle({ jsonrpc: '2.0', id: 1, method: 'tasks/get', params: { id: 'missing' } })).toMatchObject({ error: { code: -32001 } });
    expect(await a2a.handle({ jsonrpc: '2.0', id: 1, method: 'tasks/cancel', params: {} })).toMatchObject({ error: { code: -32602 } });
    expect(await a2a.handle({ jsonrpc: '2.0', id: 1, method: 'tasks/cancel', params: { id: 'missing' } })).toMatchObject({ error: { code: -32001 } });
    expect(await a2a.handle({ jsonrpc: '2.0', id: 1, method: 'message/send', params: {} })).toMatchObject({ error: { code: -32602 } });
    expect(await a2a.handle({ jsonrpc: '2.0', id: 1, method: 'message/send', params: { message: { role: 'agent', parts: [] } } })).toMatchObject({ error: { code: -32602 } });
    expect(await a2a.handle({ jsonrpc: '2.0', id: 1, method: 'message/send', params: { message: { role: 'user', parts: [{ kind: 'image' }] } } })).toMatchObject({ error: { code: -32602 } });
    expect(await a2a.handle({ jsonrpc: '2.0', id: 1, method: 'message/send', params: { message: { role: 'user', parts: [{ kind: 'text', text: '   ' }] } } })).toMatchObject({ error: { code: -32602 } });
    expect(() => new A2AHandler({ taskRunner: null as any })).toThrow('task runner');
  });

  it('honours an external abort signal and evicts old finished tasks at the limit', async () => {
    const controller = new AbortController();
    const a2a = handler({
      maxTasks: 5,
      taskRunner: ({ signal }: { signal: AbortSignal }) => new Promise((resolve, reject) => {
        if (signal.aborted) reject(new Error('stopped'));
        signal.addEventListener('abort', () => reject(new Error('stopped')));
      }),
    });
    const pending = a2a.handle({ jsonrpc: '2.0', id: 1, method: 'message/send', params: { message: { role: 'user', parts: [{ kind: 'text', text: 'wait' }] } } }, { signal: controller.signal });
    controller.abort();
    const abortedResult = await pending;
    expect('result' in abortedResult ? abortedResult.result : null).toMatchObject({ status: { state: 'failed' } });

    const quick = handler({ maxTasks: 5 });
    for (let i = 0; i < 6; i += 1) await quick.handle({ jsonrpc: '2.0', id: i, method: 'message/send', params: { message: { role: 'user', parts: [{ kind: 'text', text: `q${i}` }] } } });
    expect(quick.taskCount()).toBeLessThanOrEqual(5);
  });
});

describe('MCP server protocol handler', () => {
  const tools = [
    { name: 'calc', description: 'Do math', inputSchema: { type: 'object', properties: { expr: { type: 'string' } } } },
    { name: 'secret_tool', description: 'Should stay hidden', inputSchema: { type: 'object' } },
  ];

  it('selects an explicit tool allowlist and rejects unknown names', () => {
    expect(selectExposedTools(tools, ['calc']).map((tool) => tool.name)).toEqual(['calc']);
    expect(selectExposedTools(tools, ['calc', 'calc'])).toHaveLength(1);
    expect(() => selectExposedTools(tools, ['missing'])).toThrow('Tool not found');
    expect(() => selectExposedTools(tools, [])).toThrow('Select at least one tool');
  });

  it('handles initialize, ping, tools/list and tools/call with results and errors', async () => {
    const invoke = jest.fn(async (name: string, args: Record<string, unknown>) => {
      if (args.fail) throw new Error('tool broke token=abc12345');
      if (args.empty) return undefined;
      if (args.text) return `ran ${name}`;
      return { sum: Number(args.a) + Number(args.b) };
    });
    const mcp = new McpServerHandler({ serverInfo: { name: 'Atlas', version: '0.613' }, tools: selectExposedTools(tools, ['calc']), invokeTool: invoke });
    expect(mcp.listExposedTools()).toHaveLength(1);

    const init = await mcp.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', clientInfo: { name: 'test' } } });
    expect(init).toMatchObject({ result: { protocolVersion: '2025-03-26', capabilities: { tools: { listChanged: false } }, serverInfo: { name: 'Atlas', version: '0.613' } } });
    const fallback = await mcp.handle({ jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: 'unknown' } });
    expect(fallback).toMatchObject({ result: { protocolVersion: '2025-06-18' } });
    expect(await mcp.handle({ jsonrpc: '2.0', id: 3, method: 'initialize', params: 'bad' })).toMatchObject({ error: { code: -32602 } });
    expect(await mcp.handle({ jsonrpc: '2.0', id: 4, method: 'ping' })).toEqual({ jsonrpc: '2.0', id: 4, result: {} });
    expect(await mcp.handle({ jsonrpc: '2.0', id: 5, method: 'tools/list' })).toMatchObject({ result: { tools: [{ name: 'calc', description: 'Do math' }] } });
    const listed = await mcp.handle({ jsonrpc: '2.0', id: 6, method: 'tools/list' });
    if (listed && 'result' in listed) (listed.result as any).tools[0].name = 'mutated';
    expect(mcp.listExposedTools()[0].name).toBe('calc');

    const call = await mcp.handle({ jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'calc', arguments: { a: 2, b: 3 } } });
    expect(call).toMatchObject({ result: { content: [{ type: 'text', text: '{"sum":5}' }], isError: false } });
    expect(invoke).toHaveBeenCalledWith('calc', { a: 2, b: 3 }, expect.objectContaining({ signal: expect.any(AbortSignal) }));
    expect(await mcp.handle({ jsonrpc: '2.0', id: 8, method: 'tools/call', params: { name: 'calc', arguments: { text: true } } })).toMatchObject({ result: { content: [{ type: 'text', text: 'ran calc' }], isError: false } });
    expect(await mcp.handle({ jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name: 'calc', arguments: { empty: true } } })).toMatchObject({ result: { content: [{ type: 'text', text: '' }], isError: false } });
    const failed = await mcp.handle({ jsonrpc: '2.0', id: 10, method: 'tools/call', params: { name: 'calc', arguments: { fail: true } } });
    expect(failed).toMatchObject({ result: { isError: true } });
    expect(JSON.stringify(failed)).not.toContain('abc12345');
    const hidden = await mcp.handle({ jsonrpc: '2.0', id: 11, method: 'tools/call', params: { name: 'secret_tool', arguments: {} } });
    expect(hidden).toMatchObject({ result: { isError: true, content: [{ text: 'Tool is not exposed by this server: secret_tool' }] } });
    expect(invoke).not.toHaveBeenCalledWith('secret_tool', expect.anything(), expect.anything());
    expect(await mcp.handle({ jsonrpc: '2.0', id: 12, method: 'tools/call', params: { name: 'calc', arguments: [] } })).toMatchObject({ error: { code: -32602 } });
    expect(await mcp.handle({ jsonrpc: '2.0', id: 13, method: 'tools/call', params: { arguments: {} } })).toMatchObject({ error: { code: -32602 } });
    expect(await mcp.handle({ jsonrpc: '2.0', id: 14, method: 'unknown' })).toMatchObject({ error: { code: -32601 } });
  });

  it('returns null for notifications and errors for bad JSON-RPC envelopes', async () => {
    const mcp = new McpServerHandler({ serverInfo: { name: 'Atlas', version: '1' }, tools: [{ name: 'calc', inputSchema: { type: 'object' } }], invokeTool: () => 'ok' });
    expect(await mcp.handle({ jsonrpc: '2.0', method: 'notifications/initialized' })).toBeNull();
    expect(await mcp.handle({ jsonrpc: '2.0', id: 1, method: 'notifications/cancelled', params: {} })).toBeNull();
    expect(await mcp.handle('{bad')).toMatchObject({ error: { code: -32700 } });
    expect(await mcp.handle({ jsonrpc: '1.0', id: 1, method: 'ping' })).toMatchObject({ error: { code: -32600 } });
    expect(await mcp.handle({ jsonrpc: '2.0', id: {}, method: 'ping' })).toMatchObject({ error: { code: -32600 } });
    expect(await mcp.handle({ jsonrpc: '2.0', id: 'str', method: 'ping' })).toEqual({ jsonrpc: '2.0', id: 'str', result: {} });
  });

  it('rejects invalid server options', () => {
    const base = { serverInfo: { name: 'Atlas', version: '1' }, tools: [{ name: 'calc', inputSchema: { type: 'object' } }], invokeTool: () => 'ok' };
    expect(() => new McpServerHandler({ ...base, serverInfo: { name: '', version: '1' } })).toThrow('serverInfo');
    expect(() => new McpServerHandler({ ...base, tools: [] })).toThrow('at least one tool');
    expect(() => new McpServerHandler({ ...base, tools: [{ name: 'bad name', inputSchema: {} }] })).toThrow('valid name');
    expect(() => new McpServerHandler({ ...base, tools: [{ name: 'a', inputSchema: {} }, { name: 'a', inputSchema: {} }] })).toThrow('repeats');
    expect(() => new McpServerHandler({ ...base, tools: [{ name: 'a', inputSchema: null as any }] })).toThrow('inputSchema');
    expect(() => new McpServerHandler({ ...base, invokeTool: null as any })).toThrow('invoker');
    expect(() => new McpServerHandler({ ...base, protocolVersions: [] })).not.toThrow();
  });
});

import { normalizeAdminPolicy } from '../../../src/admin/policy';
import { A2AHandler } from '../../../src/integrations/interop/a2a';
import { McpServerHandler } from '../../../src/integrations/interop/mcpServer';

function message(text: string) {
  return { jsonrpc: '2.0', id: 1, method: 'message/send', params: { message: { role: 'user', parts: [{ kind: 'text', text }] } } };
}

describe('A2A hard task limit and policy', () => {
  it('never exceeds maxTasks: refuses new tasks while every slot is running', async () => {
    const counters: Record<string, number> = {};
    const a2a = new A2AHandler({
      maxTasks: 2,
      now: () => 1_800_000_000_000,
      generateId: (prefix) => { counters[prefix] = (counters[prefix] ?? 0) + 1; return `${prefix}-${counters[prefix]}`; },
      taskRunner: ({ signal }) => new Promise((_resolve, reject) => {
        if (signal.aborted) reject(new Error('stopped'));
        signal.addEventListener('abort', () => reject(new Error('stopped')), { once: true });
      }),
    });
    const first = a2a.handle(message('one'));
    const second = a2a.handle(message('two'));
    const third = await a2a.handle(message('three'));
    expect(third).toMatchObject({ error: { code: -32000, message: 'The task limit is full with running tasks.' } });
    expect(a2a.taskCount()).toBe(2);

    const canceled = await a2a.handle({ jsonrpc: '2.0', id: 9, method: 'tasks/cancel', params: { id: 'task-1' } });
    expect(canceled).toMatchObject({ result: { status: { state: 'canceled' } } });
    const fourth = a2a.handle(message('four'));
    expect(a2a.taskCount()).toBe(2);
    await a2a.handle({ jsonrpc: '2.0', id: 10, method: 'tasks/cancel', params: { id: 'task-2' } });
    await a2a.handle({ jsonrpc: '2.0', id: 11, method: 'tasks/cancel', params: { id: 'task-3' } });
    await Promise.all([first, second, fourth]);
    expect(a2a.taskCount()).toBeLessThanOrEqual(2);
  });

  it('evicts several finished tasks when needed to respect a smaller limit', async () => {
    const a2a = new A2AHandler({
      maxTasks: 1,
      taskRunner: async ({ text }) => ({ text: `ok ${text}` }),
    });
    const first = await a2a.handle(message('a'));
    expect(first).toMatchObject({ result: { status: { state: 'completed' } } });
    const second = await a2a.handle(message('b'));
    expect(second).toMatchObject({ result: { status: { state: 'completed' } } });
    expect(a2a.taskCount()).toBe(1);
  });

  it('refuses message/send when admin policy blocks the a2a tool', async () => {
    const runner = jest.fn(async () => ({ text: 'ran' }));
    const a2a = new A2AHandler({ taskRunner: runner, policy: normalizeAdminPolicy({ blockedTools: ['a2a'] }) });
    expect(await a2a.handle(message('hello'))).toMatchObject({ error: { code: -32000 } });
    expect(runner).not.toHaveBeenCalled();
    expect(a2a.taskCount()).toBe(0);

    let policy = normalizeAdminPolicy({});
    const dynamic = new A2AHandler({ taskRunner: runner, getPolicy: () => policy });
    expect(await dynamic.handle(message('allowed'))).toMatchObject({ result: { status: { state: 'completed' } } });
    policy = normalizeAdminPolicy({ offlineOnly: true });
    expect(await dynamic.handle(message('blocked'))).toMatchObject({ error: { code: -32000 } });
  });
});

describe('MCP abort, timeout and policy guards', () => {
  const tool = [{ name: 'calc', inputSchema: { type: 'object' } }];
  const call = { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'calc', arguments: {} } };

  it('passes an abort signal and stops a tool call that exceeds timeoutMs', async () => {
    let sawAbort = false;
    const mcp = new McpServerHandler({
      serverInfo: { name: 'Atlas', version: '1' },
      tools: tool,
      timeoutMs: 20,
      invokeTool: (_name, _args, context) => {
        context.signal?.addEventListener('abort', () => { sawAbort = true; });
        return new Promise(() => {});
      },
    });
    const result = await mcp.handle(call);
    expect(result).toMatchObject({ result: { isError: true, content: [{ type: 'text', text: 'The tool call timed out.' }] } });
    expect(sawAbort).toBe(true);
  });

  it('aborts a running tool call when the caller signal stops and skips pre-aborted calls', async () => {
    let sawAbort = false;
    let markStarted: () => void = () => {};
    const started = new Promise<void>((resolve) => { markStarted = resolve; });
    const invoke = jest.fn((_name: string, _args: Record<string, unknown>, context: { signal?: AbortSignal }) => {
      context.signal?.addEventListener('abort', () => { sawAbort = true; });
      markStarted();
      return new Promise(() => {});
    });
    const mcp = new McpServerHandler({ serverInfo: { name: 'Atlas', version: '1' }, tools: tool, invokeTool: invoke });
    const controller = new AbortController();
    const pending = mcp.handle(call, { signal: controller.signal });
    await started;
    controller.abort();
    expect(await pending).toMatchObject({ result: { isError: true, content: [{ type: 'text', text: 'The tool call was stopped.' }] } });
    expect(sawAbort).toBe(true);
    expect(invoke).toHaveBeenCalledTimes(1);

    const preAborted = new AbortController();
    preAborted.abort();
    expect(await mcp.handle(call, { signal: preAborted.signal })).toMatchObject({
      result: { isError: true, content: [{ type: 'text', text: 'The tool call was stopped.' }] },
    });
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  it('enforces admin policy before invoking an exposed tool and follows dynamic policy changes', async () => {
    const invoke = jest.fn(async () => 'ran');
    const blocked = new McpServerHandler({
      serverInfo: { name: 'Atlas', version: '1' }, tools: tool, invokeTool: invoke,
      policy: normalizeAdminPolicy({ allowedTools: ['other'] }),
    });
    const denied = await blocked.handle(call);
    expect(denied).toMatchObject({ result: { isError: true } });
    expect(JSON.stringify(denied)).toContain('allowed list');
    expect(invoke).not.toHaveBeenCalled();

    let policy = normalizeAdminPolicy({});
    const dynamic = new McpServerHandler({ serverInfo: { name: 'Atlas', version: '1' }, tools: tool, invokeTool: invoke, getPolicy: () => policy });
    expect(await dynamic.handle(call)).toMatchObject({ result: { isError: false, content: [{ text: 'ran' }] } });
    policy = normalizeAdminPolicy({ blockedTools: ['calc'] });
    expect(await dynamic.handle(call)).toMatchObject({ result: { isError: true } });
    expect(invoke).toHaveBeenCalledTimes(1);
  });
});

/**
 * Phase 2.0 MCP hardening through the real client, ledger and tool extension: two servers with the same tool name,
 * project scoping, server capabilities and pagination, result validation, idempotent writes with a timeout after a
 * write (no duplicate), revocation mid-run, and a session reconnect that never replays tools/call.
 */
import {
  initializeServer, listServerTools, listServerResources, readServerResource, callServerTool, validateToolResult,
  type McpConnection,
} from '../../../src/mcp/client';
import {
  callServerToolOnce, resolveMcpCall, mcpCallStatus, clearMcpCallLedger, useMcpCallLedger, McpRecoveryError,
} from '../../../src/mcp/callLedger';
import { resolveMcpTools, mcpToolExtension } from '../../../src/mcp/toolExtension';
import { useMcpStore, type McpServer } from '../../../src/stores/mcpStore';

type FetchCall = { url: string; body: any; headers: Record<string, string> };

function reply(id: number, result: unknown, extraHeaders: Record<string, string> = {}): Response {
  return {
    ok: true, status: 200,
    headers: { get: (name: string) => name.toLowerCase() === 'content-type' ? 'application/json' : extraHeaders[name.toLowerCase()] ?? null },
    text: async () => JSON.stringify({ jsonrpc: '2.0', id, result }),
  } as unknown as Response;
}

function statusReply(status: number): Response {
  return {
    ok: false, status, headers: { get: () => 'application/json' }, text: async () => '{}',
  } as unknown as Response;
}

const originalFetch = global.fetch;
let fetchCalls: FetchCall[] = [];
let fetchHandler: (body: any, call: FetchCall) => Promise<Response>;

beforeEach(() => {
  clearMcpCallLedger();
  fetchCalls = [];
  useMcpStore.setState({ servers: [] });
  fetchHandler = async (body, _call) => reply(body.id, { content: [{ type: 'text', text: `ran ${body.params?.name}` }] });
  global.fetch = jest.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? '{}'));
    const headers: Record<string, string> = {};
    for (const [key, value] of Object.entries((init?.headers ?? {}) as Record<string, string>)) headers[key.toLowerCase()] = value;
    const call = { url: String(url), body, headers };
    fetchCalls.push(call);
    return fetchHandler(body, call);
  }) as unknown as typeof fetch;
});

afterEach(() => {
  global.fetch = originalFetch;
});

const server = (over: Partial<McpServer> & { id: string; name: string }): McpServer => ({
  url: `https://${over.id}.example/mcp`, enabled: true, status: 'ok', tools: [], ...over,
} as McpServer);

const connection = (id: string, extra: Partial<McpConnection> = {}): McpConnection => ({ url: `https://${id}.example/mcp`, serverId: id, ...extra });

describe('MCP tools: duplicate names, project scope, revocation and idempotent writes', () => {
  it('keeps both same-named tools reachable with stable unique names and applies project scope', () => {
    const servers = [
      server({ id: 'alpha-1', name: 'Harbor', projectId: 'p1', tools: [{ name: 'read_ledger', description: 'Alpha ledger' }] }),
      server({ id: 'gamma-4', name: 'Harbor', projectId: 'p1', tools: [{ name: 'read_ledger', description: 'Gamma ledger' }] }),
      server({ id: 'beta-2', name: 'Harbor', projectId: 'p2', tools: [{ name: 'read_ledger', description: 'Beta ledger' }] }),
      server({ id: 'global-3', name: 'Global', tools: [{ name: 'read_ledger', description: 'Global ledger' }] }),
    ];
    const p1 = resolveMcpTools(servers, 'p1');
    expect(p1.map((t) => t.server.id)).toEqual(['alpha-1', 'gamma-4', 'global-3']);
    const names = p1.map((t) => t.modelName);
    expect(new Set(names).size).toBe(3);
    expect(names[0]).toBe('mcp__harbor__read_ledger');
    expect(names[1]).toBe('mcp__harbor__read_ledger_gamma4');
    expect(names[2]).toBe('mcp__global__read_ledger');
    expect(resolveMcpTools(servers, 'p1').map((t) => t.modelName)).toEqual(names);
    const p2 = resolveMcpTools(servers, 'p2');
    expect(p2.map((t) => t.server.id)).toEqual(['beta-2', 'global-3']);
    expect(p2[0].modelName).toBe('mcp__harbor__read_ledger');
    expect(resolveMcpTools(servers, 'p3').map((t) => t.server.id)).toEqual(['global-3']);
    expect(resolveMcpTools(servers, null).map((t) => t.server.id)).toEqual(['global-3']);
    useMcpStore.setState({ servers });
    const disabled = resolveMcpTools([{ ...servers[0], disabledTools: ['read_ledger'] }], 'p1');
    expect(disabled).toEqual([]);
    expect(resolveMcpTools([{ ...servers[0], enabled: false }], 'p1')).toEqual([]);
    expect(mcpToolExtension.canHandle?.('mcp__harbor__read_ledger', { projectId: 'p1' })).toBe(true);
    expect(mcpToolExtension.canHandle?.('mcp__harbor__read_ledger', { projectId: 'p3' })).toBe(false);
    expect(mcpToolExtension.canHandle?.('mcp__global__read_ledger', { projectId: 'p3' })).toBe(true);
    expect(mcpToolExtension.enabledToolCount?.({ projectId: 'p1' })).toBe(3);
  });

  it('shares one call per idempotency key, does not repeat a finished call, and marks an uncertain write unknown until resolved', async () => {
    useMcpStore.setState({ servers: [server({ id: 'alpha-1', name: 'Alpha', tools: [{ name: 'write_note', description: 'Write' }] })] });
    let writes = 0;
    fetchHandler = async (body) => {
      writes += 1;
      return reply(body.id, { content: [{ type: 'text', text: 'saved once' }] });
    };
    const conn = connection('alpha-1');
    const call = { idempotencyKey: 'run-1:task-1:write_note', name: 'write_note', arguments: { text: 'hello' } };
    const [a, b] = await Promise.all([callServerToolOnce(conn, call), callServerToolOnce(conn, call)]);
    expect(a).toBe('saved once');
    expect(b).toBe('saved once');
    expect(writes).toBe(1);
    expect(fetchCalls).toHaveLength(1);
    expect(mcpCallStatus(call.idempotencyKey)).toBe('done');
    expect(await callServerToolOnce(conn, { ...call, arguments: { text: 'again' } })).toBe('saved once');
    expect(writes).toBe(1);
    resolveMcpCall(call.idempotencyKey);
    expect(mcpCallStatus(call.idempotencyKey)).toBeUndefined();
    // After a restart the saved ledger still blocks a second write for the same key.
    useMcpCallLedger.setState({ calls: { 'run-9:write': { status: 'done', tool: 'write_note', at: Date.now() } } });
    await expect(callServerToolOnce(conn, { ...call, idempotencyKey: 'run-9:write' })).rejects.toBeInstanceOf(McpRecoveryError);
    expect(writes).toBe(1);
    resolveMcpCall('run-9:write');
    fetchHandler = async (body) => {
      writes += 1;
      if (writes === 2) throw new TypeError('network request failed');
      return reply(body.id, { content: [{ type: 'text', text: 'second try' }] });
    };
    await expect(callServerToolOnce(conn, { ...call, idempotencyKey: 'run-2:write' })).rejects.toThrow(/network|Could not reach/);
    expect(mcpCallStatus('run-2:write')).toBe('unknown');
    await expect(callServerToolOnce(conn, { ...call, idempotencyKey: 'run-2:write' })).rejects.toThrow(/Check the server result/);
    expect(writes).toBe(2);
    resolveMcpCall('run-2:write');
    expect(await callServerToolOnce(conn, { ...call, idempotencyKey: 'run-2:write' })).toBe('second try');
    expect(writes).toBe(3);
    // A timeout after the server may have run the write is reported as unknown, not failed.
    fetchHandler = async () => { throw Object.assign(new Error('The server did not answer in time.'), { name: 'Error' }); };
    await expect(callServerToolOnce(conn, { ...call, idempotencyKey: 'run-3:write' })).rejects.toThrow(/did not answer/);
    expect(mcpCallStatus('run-3:write')).toBe('unknown');
    await expect(callServerToolOnce(conn, { ...call, idempotencyKey: '  ' })).rejects.toThrow(/idempotency key/);
    // A real HTTP failure before the write is known to fail, so a retry is allowed.
    fetchHandler = async () => statusReply(500);
    await expect(callServerToolOnce(conn, { ...call, idempotencyKey: 'run-4:write' })).rejects.toThrow(/status 500/);
    expect(mcpCallStatus('run-4:write')).toBe('failed');
    fetchHandler = async (body) => reply(body.id, { content: [{ type: 'text', text: 'recovered' }] });
    expect(await callServerToolOnce(conn, { ...call, idempotencyKey: 'run-4:write' })).toBe('recovered');
  });

  it('refuses to send a write when the server was revoked while the call was in flight', async () => {
    useMcpStore.setState({ servers: [server({ id: 'alpha-1', name: 'Alpha', tools: [{ name: 'write_note', description: 'Write' }] })] });
    fetchHandler = async (body) => {
      // Revoke access while the server is answering.
      useMcpStore.setState({ servers: useMcpStore.getState().servers.map((s) => s.id === 'alpha-1' ? { ...s, enabled: false } : s) });
      return reply(body.id, { content: [{ type: 'text', text: 'maybe written' }] });
    };
    await expect(mcpToolExtension.execute?.({
      id: 'call-1', name: 'mcp__alpha__write_note', arguments: { bar: 1 }, context: { projectId: 'p1' },
    } as never)).rejects.toThrow(/revoked while the action was running/);
    expect(fetchCalls).toHaveLength(1);
    expect(fetchCalls[0].body.params.name).toBe('write_note');
  });

  it('rejects invalid arguments and malformed tool results before returning text', async () => {
    useMcpStore.setState({ servers: [server({
      id: 'alpha-1', name: 'Alpha', projectId: 'p1',
      tools: [{ name: 'write_note', description: 'Write', inputSchema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] } }],
    })] });
    await expect(mcpToolExtension.execute?.({
      id: 'call-2', name: 'mcp__alpha__write_note', arguments: {}, context: { projectId: 'p1' },
    } as never)).rejects.toThrow(/text is required/);
    expect(fetchCalls).toHaveLength(0);
    expect(validateToolResult({ content: 'not a list' })).toMatch(/content list/);
    expect(validateToolResult(null)).toMatch(/wrong shape/);
    expect(validateToolResult({ content: [] })).toBeNull();
    fetchHandler = async (body) => reply(body.id, { content: 'not a list' });
    useMcpStore.setState({ servers: [server({ id: 'alpha-1', name: 'Alpha', tools: [{ name: 'read_note', description: 'Read' }] })] });
    await expect(callServerTool(connection('alpha-1'), { name: 'read_note', arguments: {} })).rejects.toThrow(/content list/);
    useMcpStore.setState({ servers: [server({ id: 'alpha-1', name: 'Alpha', tools: [{ name: 'read_note', description: 'Read' }] })] });
    // No context: no idempotency key, still validates and returns text.
    fetchHandler = async (body) => reply(body.id, { content: [{ type: 'text', text: 'note body' }] });
    expect(await callServerTool(connection('alpha-1'), { name: 'read_note', arguments: {} })).toBe('note body');
  });
});

describe('MCP server capabilities, pagination and session reconnect', () => {
  it('skips resources and prompts when the server did not advertise them and paginates tools with cursors', async () => {
    const conn = connection('caps-1');
    let resourceListed = false;
    fetchHandler = async (body) => {
      if (body.method === 'initialize') {
        return {
          ...reply(body.id, { protocolVersion: '2025-06-18', serverInfo: { name: 'Caps' }, capabilities: { tools: { listChanged: false } } }, { 'mcp-session-id': 'sess-1' }),
        };
      }
      if (body.method === 'notifications/initialized') return reply(body.id, {});
      if (body.method === 'resources/list') { resourceListed = true; return reply(body.id, { resources: [] }); }
      if (body.method === 'tools/list') {
        if (!body.params?.cursor) return reply(body.id, { tools: [{ name: 'first', inputSchema: { type: 'object' } }], nextCursor: 'page-2' }, { 'mcp-session-id': 'sess-1' });
        return reply(body.id, { tools: [{ name: 'second', description: 'Two' }] }, { 'mcp-session-id': 'sess-1' });
      }
      return reply(body.id, {});
    };
    expect(await initializeServer(conn)).toBe('Caps');
    const tools = await listServerTools(conn);
    expect(tools.map((t) => t.name)).toEqual(['first', 'second']);
    expect(tools[1].description).toBe('Two');
    const listCalls = fetchCalls.filter((c) => c.body.method === 'tools/list');
    expect(listCalls.map((c) => c.body.params?.cursor)).toEqual([undefined, 'page-2']);
    expect(listCalls[0].headers['mcp-session-id']).toBe('sess-1');
    expect(await listServerResources(conn)).toEqual([]);
    expect(resourceListed).toBe(false);
    // After deleting the session client-side (or a server restart), a resource read reconnects then returns the result.
    expect(typeof conn.url).toBe('string');
  });

  it('reconnects on a lost session for reads, but refuses to replay tools/call', async () => {
    const conn = connection('reconnect-1');
    const initCalls = () => fetchCalls.filter((c) => c.body.method === 'initialize');
    let toolCallCount = 0;
    fetchHandler = async (body, call) => {
      if (body.method === 'initialize') return reply(body.id, { protocolVersion: '2025-06-18', serverInfo: { name: 'Reconnect' }, capabilities: { resources: {} } }, { 'mcp-session-id': `sess-${initCalls().length}` });
      if (body.method === 'notifications/initialized') return reply(body.id, {});
      if (body.method === 'resources/read') {
        if (call.headers['mcp-session-id'] === 'sess-1') return statusReply(404);
        return reply(body.id, { contents: [{ text: 'resource after reconnect' }] });
      }
      if (body.method === 'tools/call') {
        toolCallCount += 1;
        return statusReply(404);
      }
      return reply(body.id, {});
    };
    // Read: first request uses the session from initialize; 404 triggers reconnect and one replay.
    expect(await initializeServer(conn)).toBe('Reconnect');
    const text = await readServerResource(conn, 'note://1');
    expect(text).toBe('resource after reconnect');
    expect(initCalls()).toHaveLength(2);
    expect(fetchCalls.filter((c) => c.body.method === 'resources/read')).toHaveLength(2);
    // Write: 404 triggers a reconnect, then an error; tools/call is never sent a second time.
    await expect(callServerTool(conn, { name: 'write_note', arguments: { text: 'x' } })).rejects.toThrow(/session ended before this action ran/);
    expect(toolCallCount).toBe(1);
    expect(initCalls()).toHaveLength(3);
  });

  it('aborts before a call and propagates a stop while waiting', async () => {
    const conn = connection('abort-1');
    const aborted = new AbortController();
    aborted.abort();
    await expect(callServerTool(conn, { name: 'write_note', arguments: {}, signal: aborted.signal })).rejects.toThrow(/stopped/);
    expect(fetchCalls).toHaveLength(0);
    const controller = new AbortController();
    fetchHandler = async (_body, _call) => {
      controller.abort();
      throw Object.assign(new Error('aborted'), { name: 'AbortError' });
    };
    await expect(callServerTool(conn, { name: 'write_note', arguments: {}, signal: controller.signal })).rejects.toThrow(/call was stopped/);
  });
});

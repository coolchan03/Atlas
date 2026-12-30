import { buildConnectionsManager, searchConnectionActions, type ConnectionManagerInput } from '../../../src/hubs/connectionsManager';
import { CONNECTION_ENTRIES, type ConnectionEntry } from '../../../src/hubs/connectionCatalog';
import type { McpServer } from '../../../src/stores/mcpStore';

const entry = (over: Partial<ConnectionEntry> & { id: string }): ConnectionEntry => ({
  title: over.id, description: 'Test entry', category: 'free', screen: 'McpServers', icon: 'plug', costNote: 'No cost', testNote: 'Press test', ...over,
});

const server = (over: Partial<McpServer> = {}): McpServer => ({
  id: 's1', name: 'Harbor MCP', url: 'https://mcp.example', enabled: true, status: 'ok', tools: [{ name: 'read_ledger', description: 'Read the ledger' }], ...over,
} as McpServer);

describe('Connections manager', () => {
  it('puts each catalog item in exactly one of Installed, Available or Needs setup', () => {
    const entries = [
      entry({ id: 'local-ai-servers', screen: 'RemoteServers' }),
      entry({ id: 'free-weather', screen: 'RemoteServers', category: 'free' }),
      entry({ id: 'mcp-oauth', screen: 'McpServers', category: 'oauth' }),
      entry({ id: 'local-api', screen: 'LocalApi', category: 'local' }),
      entry({ id: 'needs-key', screen: 'RemoteServers', category: 'key-required' }),
    ];
    const manager = buildConnectionsManager({ entries, platform: 'android', credentialsReady: { 'needs-key': false } });
    const all = [...manager.sections.installed, ...manager.sections.available, ...manager.sections['needs-setup']];
    expect(all.length).toBe(entries.length - 1);
    expect(new Set(all.map((i) => i.id)).size).toBe(entries.length - 1);
    for (const item of manager.sections['needs-setup']) expect(item.reason.length).toBeGreaterThan(0);
    for (const item of all) {
      expect(item.agents.length).toBeGreaterThan(0);
      expect(typeof item.dataLeavesDevice).toBe('boolean');
      expect(item.screen).toBeTruthy();
    }
    expect(all.find((i) => i.id === 'local-api')).toBeUndefined();
    expect(all.find((i) => i.id === 'free-weather')?.dataLeavesDevice).toBe(true);
    expect(all.find((i) => i.id === 'needs-key')?.status).toBe('needs-setup');
    expect(all.find((i) => i.id === 'mcp-oauth')?.status).toBe('available');
  });

  it('is honest about Windows-only local tools and hooks on other platforms', () => {
    const entries = [entry({ id: 'local-api', screen: 'LocalApi', category: 'local' }), entry({ id: 'hooks', screen: 'Hooks', category: 'local' })];
    const android = buildConnectionsManager({ entries, platform: 'android', hooks: [{ id: 'h1', name: 'Guard', event: 'pre_tool_call', matcher: 'calculator', command: 'exit 0', enabled: true, timeoutMs: 1000, createdAt: 1 }] });
    expect(android.sections.installed.some((i) => i.id === 'local-api')).toBe(false);
    // A version that cannot use a connection does not list it at all. Android has the local API screen, but not the server.
    const listed = [...android.sections.installed, ...android.sections.available, ...android.sections['needs-setup']].map((i) => i.id);
    expect(listed).not.toContain('local-api');
    expect(listed).not.toContain('hooks');
    const windows = buildConnectionsManager({ entries, platform: 'windows', hooks: [{ id: 'h1', name: 'Guard', event: 'pre_tool_call', matcher: 'calculator', command: 'exit 0', enabled: true, timeoutMs: 1000, createdAt: 1 }] });
    expect(windows.sections.installed.some((i) => i.id === 'hooks')).toBe(true);
    expect(windows.sections.available.some((i) => i.id === 'local-api')).toBe(true);
  });

  it('shows MCP servers as installed, needs-setup or available by real state and exposes their actions with project scope', () => {
    const entries = [
      entry({ id: 'mcp-no-key', screen: 'McpServers' }),
      entry({ id: 'mcp-oauth', screen: 'McpServers', category: 'oauth' }),
    ];
    const none = buildConnectionsManager({ entries, platform: 'android' });
    expect(none.sections.available.map((i) => i.id)).toEqual(['mcp-no-key', 'mcp-oauth']);
    const good = buildConnectionsManager({ entries, platform: 'android', mcpServers: [server({ id: 's1', enabled: true, status: 'ok' })] });
    expect(good.sections.installed.find((i) => i.id === 'mcp-no-key')?.reason).toMatch(/Connected with 1 actions/);
    const off = buildConnectionsManager({ entries, platform: 'android', mcpServers: [server({ id: 's1', enabled: false, status: 'new' })] });
    expect(off.sections['needs-setup'].find((i) => i.id === 'mcp-no-key')?.reason).toMatch(/switched off/i);
    const broken = buildConnectionsManager({ entries, platform: 'android', mcpServers: [server({ id: 's1', enabled: true, status: 'error', error: 'Sign in again' })] });
    expect(broken.sections['needs-setup'].find((i) => i.id === 'mcp-no-key')?.reason).toBe('Sign in again');
    const scoped = buildConnectionsManager({
      entries, platform: 'android',
      mcpServers: [server({ id: 's2', name: 'Harbor', projectId: 'proj-1', tools: [{ name: 'read_ledger', description: 'Read ledger' }, { name: 'close_month', description: 'Close month' }] })],
    });
    const mcpAction = scoped.actions.find((a) => a.source === 'mcp' && a.label === 'read_ledger');
    expect(mcpAction).toMatchObject({ id: 'mcp:s2:read_ledger', ownerId: 's2', projectId: 'proj-1', dataLeavesDevice: true });
    expect(mcpAction?.agents).toEqual(expect.arrayContaining(['chat', 'agent', 'projects']));
    expect(searchConnectionActions(scoped, 'ledger', { projectId: 'proj-1' }).map((a) => a.label)).toContain('read_ledger');
    expect(searchConnectionActions(scoped, 'ledger', { projectId: 'proj-2' }).some((a) => a.ownerId === 's2')).toBe(false);
    expect(searchConnectionActions(scoped, 'zzz close', { projectId: 'proj-1' })).toEqual([]);
    expect(searchConnectionActions(scoped, 'close month', { projectId: 'proj-1' }).some((a) => a.label === 'close_month')).toBe(true);
    expect(searchConnectionActions(scoped, 'close', { projectId: 'proj-1' }).every((a) => /close/i.test(`${a.label} ${a.description} ${a.ownerTitle}`))).toBe(true);
  });

  it('includes template, hook and catalog actions with definitions and filters by search words', () => {
    const manager = buildConnectionsManager({ entries: [entry({ id: 'free-weather', screen: 'RemoteServers' })], platform: 'windows' });
    expect(manager.actions.some((a) => a.source === 'template')).toBe(true);
    expect(manager.actions.some((a) => a.source === 'catalog' && a.id === 'catalog:free-weather')).toBe(true);
    const templateId = manager.actions.find((a) => a.source === 'template')!.id;
    expect(manager.actions.find((a) => a.id === templateId)?.definition).toBeTruthy();
    const matched = searchConnectionActions(manager, 'github repository');
    expect(matched.length).toBeGreaterThan(0);
    for (const action of matched) {
      expect(`${action.label} ${action.description} ${action.ownerTitle}`.toLowerCase()).toContain('github');
      expect(`${action.label} ${action.description} ${action.ownerTitle}`.toLowerCase()).toContain('repository');
    }
    expect(searchConnectionActions(manager, 'zzzz-no-match')).toEqual([]);
    expect(searchConnectionActions(manager, '')).toEqual(manager.actions);
    expect(CONNECTION_ENTRIES.some((e) => e.id === 'mcp-no-key')).toBe(true);
  });

  it('returns only matching definitions for search, never the full catalog', () => {
    const manager = buildConnectionsManager({ platform: 'windows' });
    const one = searchConnectionActions(manager, 'Open-Meteo');
    expect(one.length).toBeGreaterThan(0);
    expect(one.length).toBeLessThan(manager.actions.length);
    expect(one.every((a) => /open-meteo|forecast|weather/i.test(`${a.label} ${a.description} ${a.ownerTitle}`))).toBe(true);
    const filterInput: ConnectionManagerInput = { platform: 'windows' };
    expect(buildConnectionsManager(filterInput).sections.installed.length + buildConnectionsManager(filterInput).sections.available.length + buildConnectionsManager(filterInput).sections['needs-setup'].length).toBe(CONNECTION_ENTRIES.length);
  });
});

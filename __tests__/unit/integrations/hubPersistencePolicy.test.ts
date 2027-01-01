import { normalizeAdminPolicy } from '../../../src/admin/policy';
import {
  AsyncStorageIntegrationHubStorage, INTEGRATION_HUB_STORAGE_KEY, IntegrationHub, MemoryIntegrationHubStorage,
  parseIntegrationHubSerialized, serializeIntegrationHub,
} from '../../../src/integrations/hub/registry';
import type { IntegrationInput } from '../../../src/integrations/hub/types';

const approvalFor = (input: IntegrationInput) => ({
  permissions: input.permissions ?? (input.kind === 'mcp' ? ['network', 'tools.invoke'] : input.kind === 'channel' ? ['network', 'channels.send'] : input.kind === 'webhook' ? ['webhook'] : ['network']),
  scopes: input.scopes ?? [],
});

describe('integration hub persistence', () => {
  it('round-trips records, usage and auto-id sequence through memory storage', async () => {
    const storage = new MemoryIntegrationHubStorage();
    const first = new IntegrationHub({ storage, now: () => 100 });
    const mcpInput: IntegrationInput = { kind: 'mcp', name: 'Notes MCP', config: { url: 'https://mcp.example.test' } };
    const added = first.addIntegration(mcpInput, { approval: approvalFor(mcpInput) });
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    first.recordHealth(added.integration.id, true);
    first.recordUsage(added.integration.id, { action: 'call', ok: true, detail: 'token=secret-value', durationMs: 12.4 });
    await first.save();
    expect(storage.state).toContain('Notes MCP');

    const second = new IntegrationHub({ storage, now: () => 200 });
    const loaded = await second.load();
    expect(loaded).toHaveLength(1);
    expect(loaded[0]).toMatchObject({
      id: added.integration.id, kind: 'mcp', name: 'Notes MCP', status: 'connected',
      config: { url: 'https://mcp.example.test' }, permissions: ['network', 'tools.invoke'],
    });
    expect(loaded[0].usage[0]).toMatchObject({ action: 'call', ok: true, durationMs: 12 });
    expect(JSON.stringify(loaded)).not.toContain('secret-value');

    const next = second.addIntegration({ kind: 'mcp', name: 'Second', config: { url: 'https://second.example.test' } }, { approval: approvalFor(mcpInput) });
    expect(next.ok).toBe(true);
    if (next.ok) expect(next.integration.id).not.toBe(added.integration.id);
  });

  it('uses AsyncStorage and loads corrupt or invalid rows safely', async () => {
    const adapter = new AsyncStorageIntegrationHubStorage();
    const hub = new IntegrationHub({ storage: adapter, now: () => 500 });
    const input: IntegrationInput = { id: 'hook-1', kind: 'webhook', name: 'Hook', config: { direction: 'outbound', targetUrl: 'https://hooks.example.test' } };
    expect(hub.addIntegration(input, { approval: approvalFor(input) }).ok).toBe(true);
    await hub.save();
    const raw = await adapter.load();
    expect(raw).toContain('hook-1');
    const reloaded = new IntegrationHub({ storage: adapter });
    expect((await reloaded.load()).map((record) => record.id)).toEqual(['hook-1']);

    const corrupt = parseIntegrationHubSerialized('{not json');
    expect(corrupt).toEqual([]);
    expect(parseIntegrationHubSerialized(null)).toEqual([]);
    expect(parseIntegrationHubSerialized('{"records":"bad"}')).toEqual([]);
    const mixed = JSON.parse(serializeIntegrationHub(reloaded.listIntegrations())) as { records: unknown[] };
    mixed.records.push({ id: 'Bad Id', kind: 'mcp', name: 'Bad', config: { url: 'https://x.test' }, createdAt: 1, updatedAt: 1, status: 'disconnected' });
    const first = mixed.records[0] as Record<string, unknown>;
    mixed.records.push({ ...first, id: 'hook-1' });
    mixed.records.push({ ...first, id: 'broken-time', createdAt: 'never' });
    expect(parseIntegrationHubSerialized(JSON.stringify(mixed)).map((record) => record.id)).toEqual(['hook-1']);

    const corruptStorage: MemoryIntegrationHubStorage = new MemoryIntegrationHubStorage();
    corruptStorage.state = '{bad';
    const empty = new IntegrationHub({ storage: corruptStorage });
    expect(await empty.load()).toEqual([]);
    const throwing = new IntegrationHub({ storage: { load: async () => { throw new Error('disk'); }, save: async () => { throw new Error('disk'); } } });
    expect(await throwing.load()).toEqual([]);
    const noStorage = new IntegrationHub();
    expect(await noStorage.load()).toEqual([]);
    await expect(noStorage.save()).resolves.toBeUndefined();
  });

  it('drops invalid permissions and keeps approval timestamps when saving', () => {
    const raw = JSON.stringify({
      version: 1,
      records: [{
        id: 'mail-1', kind: 'email', name: 'Mail', config: { address: 'bot@example.test' }, enabled: true,
        status: 'disconnected', permissions: ['network'], scopes: [], approvedAt: 50, createdAt: 10, updatedAt: 20, usage: [],
      }],
    });
    expect(parseIntegrationHubSerialized(raw)[0]).toMatchObject({ id: 'mail-1', approvedAt: 50, createdAt: 10, updatedAt: 20 });
  });
});

describe('integration hub admin policy', () => {
  it('denies blocked and offline integrations and updates', async () => {
    const blocked = new IntegrationHub({ policy: normalizeAdminPolicy({ blockedTools: ['blocked-mcp', 'a2a'] }) });
    expect(blocked.addIntegration({ id: 'blocked-mcp', kind: 'mcp', name: 'MCP', config: { url: 'https://mcp.example.test' } }, { approval: { permissions: ['network', 'tools.invoke'] } }))
      .toMatchObject({ ok: false, code: 'policy-denied' });
    expect(blocked.addIntegration({ id: 'a2a', kind: 'a2a', name: 'Agent', config: { endpoint: 'https://agent.example.test' } }, { approval: { permissions: ['network'] } }))
      .toMatchObject({ ok: false, code: 'policy-denied' });

    const offline = new IntegrationHub({ policy: normalizeAdminPolicy({ offlineOnly: true }) });
    expect(offline.addIntegration({ id: 'api-1', kind: 'openapi', name: 'API', config: { baseUrl: 'https://api.example.test' } }, { approval: { permissions: ['network'] } }))
      .toMatchObject({ ok: false, code: 'policy-denied' });
    const inbound = offline.addIntegration({ id: 'in-1', kind: 'webhook', name: 'In', config: { direction: 'inbound', path: '/hook' } }, { approval: { permissions: ['webhook'] } });
    expect(inbound.ok).toBe(true);

    let current = normalizeAdminPolicy({});
    const hub = new IntegrationHub({ getPolicy: () => current });
    const input: IntegrationInput = { id: 'mcp-1', kind: 'mcp', name: 'MCP', config: { url: 'https://mcp.example.test' } };
    expect(hub.addIntegration(input, { approval: { permissions: ['network', 'tools.invoke'] } }).ok).toBe(true);
    current = normalizeAdminPolicy({ blockedTools: ['mcp-1'] });
    expect(hub.updateIntegration('mcp-1', { config: { url: 'https://new.example.test' } })).toMatchObject({ ok: false, code: 'policy-denied' });
    expect(hub.setEnabled('mcp-1', false)).toMatchObject({ ok: true });
    expect(hub.setEnabled('mcp-1', true)).toMatchObject({ ok: false, code: 'policy-denied' });
  });

  it('requires explicit approval to enable external-send channels when policy asks for it', () => {
    const policy = normalizeAdminPolicy({ requireApprovalForExternalSend: true });
    const hub = new IntegrationHub({ policy });
    const input: IntegrationInput = { id: 'slack-1', kind: 'channel', name: 'Slack', config: { provider: 'slack' } };
    expect(hub.addIntegration(input, { approval: approvalFor(input) }).ok).toBe(true);
    hub.setEnabled('slack-1', false);
    expect(hub.setEnabled('slack-1', true)).toMatchObject({ ok: false, code: 'policy-denied' });
    expect(hub.setEnabled('slack-1', true, { approved: true })).toMatchObject({ ok: true });
  });
});

it('exports the storage key for the app adapter', () => {
  expect(INTEGRATION_HUB_STORAGE_KEY).toBe('atlas.integration.hub.v1');
});

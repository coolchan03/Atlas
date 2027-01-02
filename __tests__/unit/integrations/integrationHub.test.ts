import { IntegrationHub } from '../../../src/integrations/hub/registry';
import { validateIntegrationConfig, validateIntegrationInput } from '../../../src/integrations/hub/validation';
import type { IntegrationInput } from '../../../src/integrations/hub/types';

const approval = (permissions: string[], scopes: string[] = []) => ({ permissions, scopes });

function hub(now = 1000) {
  return new IntegrationHub({ now: () => now, maxUsage: 5 });
}

describe('integration config validation', () => {
  it('accepts safe configs for all six kinds and rejects inline credentials', () => {
    expect(validateIntegrationConfig('mcp', { url: 'https://mcp.example.test' })).toEqual({ url: 'https://mcp.example.test' });
    expect(validateIntegrationConfig('mcp', { command: 'npx server', transport: 'stdio', secretRef: 'mcp-key' })).toEqual({ command: 'npx server', transport: 'stdio', secretRef: 'mcp-key' });
    expect(validateIntegrationConfig('a2a', { endpoint: 'https://agent.example.test/', agentCardUrl: 'https://agent.example.test/card' })).toEqual({ endpoint: 'https://agent.example.test', agentCardUrl: 'https://agent.example.test/card' });
    expect(validateIntegrationConfig('openapi', { baseUrl: 'https://api.example.test', actions: [{ id: 'a', name: 'List', method: 'GET', path: '/items', security: [{ apiKey: ['read:items'] }] }] })).toMatchObject({ baseUrl: 'https://api.example.test' });
    expect(validateIntegrationConfig('webhook', { direction: 'both', path: '/hooks/atlas', targetUrl: 'https://hooks.example.test', toleranceMs: 30000 })).toMatchObject({ direction: 'both', toleranceMs: 30000 });
    expect(validateIntegrationConfig('channel', { provider: 'slack', allowlist: [' C123 '], mentionOnly: true })).toEqual({ provider: 'slack', allowlist: ['C123'], mentionOnly: true });
    expect(validateIntegrationConfig('email', { address: 'bot@example.test', inbound: true, outbound: false, imapHost: 'imap.example.test', port: 993 })).toMatchObject({ address: 'bot@example.test', imapHost: 'imap.example.test' });

    expect(() => validateIntegrationConfig('mcp', { url: 'https://x.test', token: 'secret' })).toThrow('Use secretRef');
    expect(() => validateIntegrationConfig('openapi', { baseUrl: 'https://x.test', actions: [{ id: 'a', name: 'A', method: 'GET', path: '/', security: [{ apiKey: 'raw-secret' }] }] })).toThrow('security scopes');
    expect(() => validateIntegrationConfig('channel', { provider: 'slack', config: { nested: [{ password: 'x' }] } })).toThrow('Use secretRef');
    expect(() => validateIntegrationConfig('mcp', { url: 'ftp://x.test' })).toThrow('MCP url');
    expect(() => validateIntegrationConfig('mcp', {})).toThrow('needs a url or a local command');
    expect(() => validateIntegrationConfig('mcp', { command: 'x', transport: 'carrier-pigeon' })).toThrow('transport');
    expect(() => validateIntegrationConfig('webhook', { direction: 'sideways' })).toThrow('direction');
    expect(() => validateIntegrationConfig('webhook', { direction: 'outbound' })).toThrow('targetUrl');
    expect(() => validateIntegrationConfig('webhook', { direction: 'inbound', path: 'no-slash' })).toThrow('must start with /');
    expect(() => validateIntegrationConfig('webhook', { direction: 'inbound', toleranceMs: 10 })).toThrow('toleranceMs');
    expect(() => validateIntegrationConfig('channel', { provider: 'Bad Provider!' })).toThrow('provider');
    expect(() => validateIntegrationConfig('email', { address: 'not-an-email' })).toThrow('Email address');
    expect(() => validateIntegrationConfig('email', { address: 'a@b.co', port: 70000 })).toThrow('port');
    expect(() => validateIntegrationConfig('email', { address: 'a@b.co', imapHost: 'bad host!' })).toThrow('host');
    expect(() => validateIntegrationConfig('email', { address: 'a@b.co', inbound: 'yes' })).toThrow('true or false');
    expect(() => validateIntegrationConfig('openapi', { baseUrl: 'https://x.test', actions: 'bad' })).toThrow('at most 200');
    expect(() => validateIntegrationConfig('openapi', { baseUrl: 'https://x.test', actions: [{ name: 'x' }] })).toThrow('invalid');
    expect(() => validateIntegrationConfig('webhook', { direction: 'inbound', secretRef: 'bad ref' })).toThrow('secret reference');
    expect(validateIntegrationInput({ kind: 'unknown', name: 'x', config: {} })).toMatchObject({ ok: false });
    expect(validateIntegrationInput({ kind: 'mcp', name: '', config: {} })).toMatchObject({ ok: false });
    expect(validateIntegrationInput({ kind: 'mcp', name: 'x', config: { url: 'https://x.test' }, enabled: 'yes' })).toMatchObject({ ok: false });
    expect(validateIntegrationInput(null)).toEqual({ ok: false, errors: ['Integration input must be an object.'] });
  });
});

describe('integration hub registry', () => {
  const baseInput: IntegrationInput = { id: 'notes-mcp', kind: 'mcp', name: 'Notes MCP', config: { url: 'https://mcp.example.test' } };

  it('requires approval for the inferred permissions, then adds every kind', () => {
    const h = hub();
    const blocked = h.addIntegration(baseInput);
    expect(blocked).toMatchObject({ ok: false, code: 'consent-required', consent: { permissions: ['network', 'tools.invoke'], scopes: [] } });
    if (!blocked.ok) expect(blocked.reason).toContain('Approve');
    const mcp = h.addIntegration(baseInput, { approval: approval(['network', 'tools.invoke']) });
    expect(mcp.ok).toBe(true);
    if (mcp.ok) expect(mcp.integration).toMatchObject({ id: 'notes-mcp', status: 'disconnected', enabled: true, approvedAt: 1000 });

    const inputs: IntegrationInput[] = [
      { kind: 'a2a', name: 'Agent A2A', config: { endpoint: 'https://a2a.example.test' } },
      { kind: 'openapi', name: 'API', config: { baseUrl: 'https://api.example.test' } },
      { kind: 'webhook', name: 'Hook', config: { direction: 'outbound', targetUrl: 'https://hooks.example.test', secretRef: 'hook-key' } },
      { kind: 'channel', name: 'Slack', config: { provider: 'slack' } },
      { kind: 'email', name: 'Mail', config: { address: 'bot@example.test' } },
    ];
    for (const input of inputs) {
      const attempt = h.addIntegration(input);
      expect(attempt).toMatchObject({ ok: false, code: 'consent-required' });
      const needed = !attempt.ok ? attempt.consent : { permissions: [], scopes: [] };
      const added = h.addIntegration(input, { approval: approval(needed?.permissions ?? [], needed?.scopes ?? []) });
      expect(added.ok).toBe(true);
    }
    expect(h.listIntegrations()).toHaveLength(6);
    expect(h.listIntegrations({ kind: 'channel' }).map((item) => item.name)).toEqual(['Slack']);
    expect(h.listIntegrations({ enabled: false })).toEqual([]);
    expect(h.summary()).toMatchObject({ total: 6, enabled: 6 });
    expect(h.summary().byKind.channel).toMatchObject({ total: 1, enabled: 1 });
    expect(h.summary().byKind.webhook.total).toBe(1);
    expect(h.summary().byKind.mcp.total).toBe(1);
    expect(h.summary().byKind.a2a.total).toBe(1);
    expect(h.summary().byKind.openapi.total).toBe(1);
    expect(h.summary().byKind.email.total).toBe(1);
  });

  it('rejects invalid, duplicate and inline-secret integrations', () => {
    const h = hub();
    expect(h.addIntegration({ ...baseInput, config: {} }, { approval: approval(['network']) })).toMatchObject({ ok: false, code: 'invalid' });
    expect(h.addIntegration({ ...baseInput, config: { url: 'https://x.test', apiKey: 'raw' } }, { approval: approval(['network']) })).toMatchObject({ ok: false, code: 'invalid' });
    expect(h.addIntegration({ ...baseInput, id: 'Bad Id' }, { approval: approval(['network', 'tools.invoke']) })).toMatchObject({ ok: false, code: 'invalid' });
    const added = h.addIntegration(baseInput, { approval: approval(['network', 'tools.invoke']) });
    expect(added.ok).toBe(true);
    expect(h.addIntegration(baseInput, { approval: approval(['network', 'tools.invoke']) })).toMatchObject({ ok: false, code: 'duplicate' });
    const auto = h.addIntegration({ kind: 'channel', name: 'Discord', config: { provider: 'discord' } }, { approval: approval(['network', 'channels.send']) });
    expect(auto.ok).toBe(true);
    if (auto.ok) expect(auto.integration.id).toMatch(/^channel-\d+$/);
  });

  it('tracks health, errors, usage audit with redaction and trimming', () => {
    const h = hub();
    h.addIntegration(baseInput, { approval: approval(['network', 'tools.invoke']) });
    expect(h.recordHealth('missing', true)).toBeUndefined();
    const ok = h.recordHealth('notes-mcp', true);
    expect(ok).toMatchObject({ status: 'connected', lastCheckedAt: 1000, lastSuccessAt: 1000 });
    expect(ok?.lastError).toBeUndefined();
    const failed = h.recordHealth('notes-mcp', false, 'HTTP 401 with Bearer sk-secretvalue123456 and token=abc');
    expect(failed).toMatchObject({ status: 'error' });
    expect(failed?.lastError).not.toContain('sk-secretvalue123456');
    expect(failed?.lastError).not.toContain('abc');
    expect(h.getIntegration('notes-mcp')?.status).toBe('error');

    const empty = h.recordHealth('notes-mcp', false);
    expect(empty?.lastError).toBe('The integration check failed.');
    expect(h.recordUsage('missing', { action: 'x', ok: true })).toBe(false);
    for (let i = 0; i < 8; i += 1) {
      expect(h.recordUsage('notes-mcp', { action: `call ${i}`, ok: i % 2 === 0, detail: `token=secret${i}`, durationMs: 12.6 })).toBe(true);
    }
    const usage = h.getUsage('notes-mcp');
    expect(usage).toHaveLength(5);
    expect(usage[0].action).toBe('call 3');
    expect(usage[4]).toMatchObject({ action: 'call 7', ok: false, durationMs: 13 });
    expect(JSON.stringify(usage)).not.toContain('secret7');
    const copy = h.getUsage('notes-mcp');
    copy[0].action = 'mutated';
    expect(h.getUsage('notes-mcp')[0].action).toBe('call 3');
    expect(h.recordUsage('notes-mcp', { action: 'x', ok: false, durationMs: -1 })).toBe(true);
  });

  it('enables, disables, updates config and manages permission changes with re-consent', () => {
    const h = hub();
    h.addIntegration(baseInput, { approval: approval(['network', 'tools.invoke']) });
    expect(h.setEnabled('missing', false)).toMatchObject({ ok: false, code: 'not-found' });
    expect(h.setEnabled('notes-mcp', false)).toMatchObject({ ok: true, integration: { status: 'disabled', enabled: false } });
    expect(h.recordHealth('notes-mcp', true)?.status).toBe('disabled');
    expect(h.setEnabled('notes-mcp', true)).toMatchObject({ ok: true, integration: { status: 'disconnected', enabled: true } });
    expect(h.updateIntegration('missing', { name: 'x' })).toMatchObject({ ok: false, code: 'not-found' });
    expect(h.updateIntegration('notes-mcp', { name: '' })).toMatchObject({ ok: false, code: 'invalid' });
    expect(h.updateIntegration('notes-mcp', { config: { url: 'ftp://bad' } })).toMatchObject({ ok: false, code: 'invalid' });
    expect(h.updateIntegration('notes-mcp', { config: { url: 'https://new.example.test' }, version: '2' })).toMatchObject({
      ok: true, integration: { config: { url: 'https://new.example.test' }, status: 'disconnected', version: '2' },
    });
    const blocked = h.updatePermissions('notes-mcp', ['network'], { scopes: ['notes:write'] });
    expect(blocked).toMatchObject({ ok: false, code: 'consent-required', consent: { permissions: [], scopes: ['notes:write'] } });
    expect(h.updatePermissions('notes-mcp', ['network'], { scopes: ['notes:write'], approval: approval([], ['notes:write']) })).toMatchObject({
      ok: true, integration: { permissions: ['network'], scopes: ['notes:write'] },
    });
    expect(h.updatePermissions('missing', [], {})).toMatchObject({ ok: false, code: 'not-found' });
    expect(h.updatePermissions('notes-mcp', ['Bad Permission'], {})).toMatchObject({ ok: false, code: 'invalid' });
    expect(h.removeIntegration('missing')).toMatchObject({ ok: false, code: 'not-found' });
    expect(h.removeIntegration('notes-mcp')).toEqual({ ok: true });
    expect(h.getIntegration('notes-mcp')).toBeUndefined();
  });
});

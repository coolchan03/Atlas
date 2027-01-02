import { EMPTY_ADMIN_POLICY, allowedInviteRoles, evaluatePolicy, normalizeAdminPolicy } from '../../../src/admin/policy';
import { buildAdminAuditExport } from '../../../src/admin/auditExport';
import { getIdentityStatus } from '../../../src/admin/identity';
import type { AdminPolicy } from '../../../src/admin/types';
import type { SpaceActivity } from '../../../src/collaboration/types';

function policy(extra: Partial<AdminPolicy> = {}): AdminPolicy {
  return normalizeAdminPolicy({ ...EMPTY_ADMIN_POLICY, ...extra });
}

describe('admin policy evaluator', () => {
  it('blocks every network request in offline-only mode but allows local tools', () => {
    const p = policy({ offlineOnly: true });
    expect(evaluatePolicy(p, { kind: 'connector', id: 'slack', requiresNetwork: true })).toMatchObject({ allowed: false, code: 'offline-blocked' });
    expect(evaluatePolicy(p, { kind: 'model', id: 'remote', requiresNetwork: true })).toMatchObject({ allowed: false, code: 'offline-blocked' });
    expect(evaluatePolicy(p, { kind: 'tool', id: 'calc', requiresNetwork: true })).toMatchObject({ allowed: false, code: 'offline-blocked' });
    expect(evaluatePolicy(p, { kind: 'externalSend', id: 'email', requiresNetwork: true })).toMatchObject({ allowed: false, code: 'offline-blocked' });
    expect(evaluatePolicy(p, { kind: 'tool', id: 'calc' })).toMatchObject({ allowed: true, code: 'allowed' });
    expect(evaluatePolicy(policy(), { kind: 'connector', id: 'slack', requiresNetwork: true })).toMatchObject({ allowed: true });
  });

  it('applies blocked lists and allow lists to connectors, models, tools and channels', () => {
    const p = policy({
      allowedConnectors: ['Google', 'Slack'], blockedConnectors: ['slack'],
      allowedModels: ['qwen3'], blockedModels: ['bad-model'],
      allowedTools: ['read_file'], blockedTools: ['run_shell'],
      allowedChannels: ['telegram'], blockedChannels: ['whatsapp'],
    });
    expect(p.allowedConnectors).toEqual(['google', 'slack']);
    expect(evaluatePolicy(p, { kind: 'connector', id: 'slack' })).toMatchObject({ allowed: false, code: 'blocked-list' });
    expect(evaluatePolicy(p, { kind: 'connector', id: 'google' })).toMatchObject({ allowed: true });
    expect(evaluatePolicy(p, { kind: 'connector', id: 'notion' })).toMatchObject({ allowed: false, code: 'not-allowlisted' });
    expect(evaluatePolicy(p, { kind: 'model', id: 'qwen3' })).toMatchObject({ allowed: true });
    expect(evaluatePolicy(p, { kind: 'model', id: 'bad-model' })).toMatchObject({ allowed: false, code: 'blocked-list' });
    expect(evaluatePolicy(p, { kind: 'model', id: 'other' })).toMatchObject({ allowed: false, code: 'not-allowlisted' });
    expect(evaluatePolicy(p, { kind: 'tool', id: 'read_file' })).toMatchObject({ allowed: true });
    expect(evaluatePolicy(p, { kind: 'tool', id: 'run_shell' })).toMatchObject({ allowed: false, code: 'blocked-list' });
    expect(evaluatePolicy(p, { kind: 'channel', id: 'telegram' })).toMatchObject({ allowed: true });
    expect(evaluatePolicy(p, { kind: 'channel', id: 'whatsapp' })).toMatchObject({ allowed: false, code: 'blocked-list' });
    expect(evaluatePolicy(p, { kind: 'channel', id: 'discord' })).toMatchObject({ allowed: false, code: 'not-allowlisted' });
  });

  it('requires approval for external sends until approved', () => {
    const p = policy({ requireApprovalForExternalSend: true });
    expect(evaluatePolicy(p, { kind: 'externalSend', id: 'email' })).toMatchObject({ allowed: false, requiresApproval: true, code: 'approval-required' });
    expect(evaluatePolicy(p, { kind: 'externalSend', id: 'email', approved: true })).toMatchObject({ allowed: true });
    expect(evaluatePolicy(p, { kind: 'channel', id: 'telegram', externalSend: true })).toMatchObject({ allowed: false, requiresApproval: true });
    expect(evaluatePolicy(p, { kind: 'channel', id: 'telegram', externalSend: true, approved: true })).toMatchObject({ allowed: true });
    expect(evaluatePolicy(p, { kind: 'tool', id: 'send_mail', externalSend: true })).toMatchObject({ allowed: false, requiresApproval: true });
    expect(evaluatePolicy(p, { kind: 'tool', id: 'calc' })).toMatchObject({ allowed: true });
    // Only a real boolean true counts, and approval never bypasses offline mode, blocked lists or allow lists.
    expect(evaluatePolicy(p, { kind: 'externalSend', id: 'email', approved: 'yes' as any })).toMatchObject({ allowed: false, code: 'approval-required' });
    const guarded = policy({ offlineOnly: true, requireApprovalForExternalSend: true, blockedChannels: ['email'], allowedChannels: ['slack'] });
    expect(evaluatePolicy(guarded, { kind: 'externalSend', id: 'email', requiresNetwork: true, approved: true })).toMatchObject({ allowed: false, code: 'offline-blocked' });
    expect(evaluatePolicy(guarded, { kind: 'externalSend', id: 'email', approved: true })).toMatchObject({ allowed: false, code: 'blocked-list' });
    expect(evaluatePolicy(guarded, { kind: 'externalSend', id: 'teams', approved: true })).toMatchObject({ allowed: false, code: 'not-allowlisted' });
  });

  it('fails closed when a listed request has no id', () => {
    const allowed = policy({ allowedChannels: ['slack'], blockedTools: ['run_shell'] });
    expect(evaluatePolicy(allowed, { kind: 'externalSend' })).toMatchObject({ allowed: false, code: 'not-allowlisted' });
    expect(evaluatePolicy(allowed, { kind: 'externalSend', id: '   ' })).toMatchObject({ allowed: false, code: 'not-allowlisted' });
    expect(evaluatePolicy(policy({ blockedChannels: ['whatsapp'] }), { kind: 'externalSend' })).toMatchObject({ allowed: false, code: 'blocked-list' });
    expect(evaluatePolicy(policy({ allowedChannels: ['slack'], requireApprovalForExternalSend: true }), { kind: 'externalSend', approved: true })).toMatchObject({ allowed: false });
    expect(evaluatePolicy(policy({ allowedChannels: ['slack'], blockedChannels: ['whatsapp'] }), { kind: 'externalSend' })).toMatchObject({ allowed: false, code: 'not-allowlisted' });
    // Empty lists still allow external sends, including ones without an id.
    expect(evaluatePolicy(policy(), { kind: 'externalSend' })).toMatchObject({ allowed: true, code: 'allowed' });
  });

  it('checks invitation roles, guest blocks and retention', () => {
    const p = policy({ sharedSpaces: { allowGuestInvites: false, maxInviteRole: 'editor' } });
    expect(evaluatePolicy(p, { kind: 'invite', invitedRole: 'editor' })).toMatchObject({ allowed: true });
    expect(evaluatePolicy(p, { kind: 'invite', invitedRole: 'admin' })).toMatchObject({ allowed: false, code: 'role-not-allowed' });
    expect(evaluatePolicy(p, { kind: 'invite', invitedRole: 'viewer', guest: true })).toMatchObject({ allowed: false, code: 'guest-invites-blocked' });
    expect(allowedInviteRoles(p)).toEqual(['viewer', 'commenter', 'editor']);
    expect(evaluatePolicy(policy(), { kind: 'retention', ageDays: 9999 })).toMatchObject({ allowed: true, code: 'retention-kept' });
    const limited = policy({ retentionDays: 30 });
    expect(evaluatePolicy(limited, { kind: 'retention', ageDays: 30 })).toMatchObject({ allowed: true });
    expect(evaluatePolicy(limited, { kind: 'retention', ageDays: 31 })).toMatchObject({ allowed: false, code: 'retention-expired' });
  });

  it('normalizes malformed policy input without trusting bad values', () => {
    const normalized = normalizeAdminPolicy({
      allowedTools: [' Calc ', 'calc', '', 'Read'] as any, retentionDays: -5, sharedSpaces: { maxInviteRole: 'owner' } as any,
    } as any);
    expect(normalized.allowedTools).toEqual(['calc', 'read']);
    expect(normalized.retentionDays).toBe(30);
    expect(normalized.sharedSpaces.maxInviteRole).toBe('editor');
    expect(normalized.offlineOnly).toBe(false);
  });
});

describe('admin audit export', () => {
  it('redacts secrets, emails, paths and long numbers in activity and actor ids', () => {
    const entries: SpaceActivity[] = [{
      id: 'a1', spaceId: 'space-1', actorId: 'sam@example.com', action: 'note', at: 1_700_000_000_000,
      details: 'password=topsecret token=abc12345 Authorization: Bearer sk-secretvalue123456 /home/sam/notes.txt phone 07555123456',
    }];
    const text = buildAdminAuditExport(entries, policy({ offlineOnly: true }), Date.UTC(2027, 0, 1, 12, 0));
    const data = JSON.parse(text);
    expect(data.version).toBe(1);
    expect(data.generatedAt).toBe('2027-01-01T12:00:00.000Z');
    expect(data.policy.offlineOnly).toBe(true);
    expect(data.entries[0].actorId).toBe('[email]');
    expect(data.entries[0].details).not.toContain('topsecret');
    expect(text).not.toContain('sk-secretvalue123456');
    expect(text).not.toContain('/home/sam');
    expect(text).not.toContain('07555123456');
    expect(data.note).toContain('Invitation tokens and passwords are never included');
  });

  it('redacts secrets in imported activity actions and clips oversized fields', () => {
    const entries: SpaceActivity[] = [{
      id: 'a1', spaceId: 's1', actorId: 'owner', action: 'note sam@example.com password=topsecret', at: 1,
      details: 'x'.repeat(2000),
    }];
    const text = buildAdminAuditExport(entries, policy(), 1_700_000_000_000);
    const data = JSON.parse(text);
    expect(data.entries[0].action).not.toContain('sam@example.com');
    expect(data.entries[0].action).not.toContain('topsecret');
    expect(data.entries[0].details.length).toBe(1000);
  });
});

describe('identity status', () => {
  it('reports not-configured SSO and SCIM instead of pretending they work', () => {
    const status = getIdentityStatus();
    expect(status.sso).toBe('not-configured');
    expect(status.scim).toBe('not-configured');
    expect(status.adapterId).toBeNull();
    expect(status.messages.sso).toContain('not configured');
    expect(status.messages.scim).toContain('not configured');
  });

  it('marks a supplied directory adapter as ready only, never live-connected', async () => {
    const adapter = { id: 'test-directory', listUsers: async () => [{ id: 'u1', email: 'u1@example.com' }] };
    const status = getIdentityStatus({ ssoConfigured: true, scimConfigured: true, directoryAdapter: adapter });
    expect(status).toMatchObject({ sso: 'adapter-ready', scim: 'adapter-ready', adapterId: 'test-directory' });
    expect(status.messages.sso).toContain('No live sign-in has been verified');
    expect(status.messages.scim).toContain('No live directory sync has been verified');
    expect(await adapter.listUsers()).toEqual([{ id: 'u1', email: 'u1@example.com' }]);
    expect(getIdentityStatus({ ssoConfigured: true }).sso).toBe('not-configured');
    expect(getIdentityStatus({ ssoConfigured: true, directoryAdapter: { id: '   ', listUsers: async () => [] } })).toMatchObject({ sso: 'not-configured', adapterId: null });
  });
});

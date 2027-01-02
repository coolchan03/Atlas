import {
  SharedSpaceService, SharedSpaceError, createSharedSpaceStorage, emptySharedSpaceState, isSpaceSnapshot, parseSharedSpaceState,
} from '../../../src/collaboration/sharedSpaceService';
import { PermissionError } from '../../../src/collaboration/permissions';
import { redactSpaceDetails } from '../../../src/collaboration/redaction';
import type { SpaceSnapshot } from '../../../src/collaboration/types';

function makeService(start = 1_700_000_000_000) {
  let time = start;
  let counter = 0;
  let tokenSeq = 0;
  return {
    space: new SharedSpaceService({
      now: () => time,
      makeId: (prefix) => `${prefix}-${++counter}`,
      makeToken: () => `invite-token-${++tokenSeq}-abcdef`,
    }),
    advance: (ms: number) => { time += ms; },
    now: () => time,
  };
}

function addMember(space: SharedSpaceService, spaceId: string, actorId: string, role: 'admin' | 'editor' | 'commenter' | 'viewer', userId: string) {
  const created = space.createInvitation(actorId, spaceId, role);
  return space.acceptInvitation(created.token, userId);
}

function setupSpace() {
  const env = makeService();
  const s = env.space.createSpace({ name: 'Field team', createdBy: 'owner' });
  addMember(env.space, s.id, 'owner', 'editor', 'editor-user');
  addMember(env.space, s.id, 'owner', 'commenter', 'commenter-user');
  addMember(env.space, s.id, 'owner', 'viewer', 'viewer-user');
  addMember(env.space, s.id, 'owner', 'admin', 'admin-user');
  return { ...env, s };
}

describe('spaces and member roles', () => {
  it('creates a space with an owner and rejects blank names', () => {
    const { space } = makeService();
    expect(() => space.createSpace({ name: '  ', createdBy: 'u1' })).toThrow('Enter a name');
    const created = space.createSpace({ name: 'Field team', createdBy: 'u1', description: 'Shared notes' });
    expect(created).toMatchObject({ name: 'Field team', kind: 'space', createdBy: 'u1' });
    expect(space.roleOf(created.id, 'u1')).toBe('owner');
    expect(space.members(created.id)).toHaveLength(1);
    expect(space.activity(created.id)[0].action).toBe('space.created');
  });

  it('enforces role management rules and protects the owner', () => {
    const { space, s } = setupSpace();
    expect(() => space.setMemberRole('viewer-user', s.id, { userId: 'editor-user', role: 'viewer' })).toThrow(PermissionError);
    expect(() => space.setMemberRole('editor-user', s.id, { userId: 'commenter-user', role: 'viewer' })).toThrow(PermissionError);
    expect(() => space.setMemberRole('admin-user', s.id, { userId: 'editor-user', role: 'admin' })).toThrow('Only the owner can manage admin roles');
    expect(() => space.setMemberRole('admin-user', s.id, { userId: 'admin-user', role: 'editor' })).toThrow('Only the owner can manage admin roles');
    expect(() => space.setMemberRole('owner', s.id, { userId: 'owner', role: 'editor' })).toThrow('owner role cannot be assigned or changed');
    expect(() => space.setMemberRole('owner', s.id, { userId: 'editor-user', role: 'owner' })).toThrow('owner role cannot be assigned or changed');
    expect(() => space.setMemberRole('owner', s.id, { userId: 'editor-user', role: 'boss' as any })).toThrow('Choose a valid role');

    expect(space.setMemberRole('admin-user', s.id, { userId: 'editor-user', role: 'commenter' }).role).toBe('commenter');
    expect(space.setMemberRole('owner', s.id, { userId: 'editor-user', role: 'admin' }).role).toBe('admin');
    expect(() => space.setMemberRole('admin-user', s.id, { userId: 'admin-user', role: 'viewer' })).toThrow('Only the owner');
    expect(() => space.removeMember('admin-user', s.id, 'owner')).toThrow('space owner cannot be removed');
    expect(() => space.removeMember('admin-user', s.id, 'admin-user')).toThrow('Ask another admin or the owner');
    expect(() => space.removeMember('admin-user', s.id, 'editor-user')).toThrow('Only the owner can remove an admin');
    space.removeMember('admin-user', s.id, 'commenter-user');
    expect(space.roleOf(s.id, 'commenter-user')).toBeNull();
    expect(() => space.removeMember('owner', s.id, 'admin-user')).not.toThrow();
    expect(space.roleOf(s.id, 'admin-user')).toBeNull();
    expect(space.activity(s.id).some((entry) => entry.action === 'member.role_changed' && entry.details.includes('commenter'))).toBe(true);
  });

  it('restricts settings updates and deletion by role', () => {
    const { space, s } = setupSpace();
    expect(() => space.updateSpace('editor-user', s.id, { name: 'Renamed' })).toThrow(PermissionError);
    expect(space.updateSpace('admin-user', s.id, { name: 'Renamed', retentionDays: 30 }).name).toBe('Renamed');
    expect(() => space.updateSpace('owner', s.id, { retentionDays: 0 })).toThrow('Retention must be at least one day');
    expect(() => space.deleteSpace('admin-user', s.id)).toThrow(PermissionError);
    space.deleteSpace('owner', s.id);
    expect(space.listSpaces()).toEqual([]);
    expect(space.snapshot().members.filter((member) => member.spaceId === s.id)).toHaveLength(0);
  });
});

describe('invitations', () => {
  it('stores only a token hash, shows the token once, and accepts it once', () => {
    const { space, s } = setupSpace();
    const created = space.createInvitation('owner', s.id, 'editor');
    expect(created.token).toBeTruthy();
    expect(created.invitation.tokenHash).not.toBe(created.token);
    expect(JSON.stringify(space.snapshot())).not.toContain(created.token);
    expect(space.activity(s.id).map((entry) => entry.details).join(' ')).not.toContain(created.token);

    expect(() => space.acceptInvitation('wrong token', 'new-user')).toThrow('not valid');
    const member = space.acceptInvitation(created.token, 'new-user', 'New Person');
    expect(member).toMatchObject({ userId: 'new-user', role: 'editor', displayName: 'New Person' });
    expect(() => space.acceptInvitation(created.token, 'other-user')).toThrow('already used');
    expect(() => space.acceptInvitation(created.token, 'new-user')).toThrow('already used');
  });

  it('rejects expired tokens at the boundary and revoked tokens', () => {
    const env = setupSpace();
    const { space, s } = env;
    const expiring = space.createInvitation('owner', s.id, { role: 'viewer', ttlMs: 1000 });
    env.advance(999);
    expect(space.acceptInvitation(expiring.token, 'just-in-time').role).toBe('viewer');
    const expired = space.createInvitation('owner', s.id, { role: 'viewer', ttlMs: 1000 });
    env.advance(1000);
    expect(() => space.acceptInvitation(expired.token, 'too-late')).toThrow('expired');
    const revoked = space.createInvitation('owner', s.id, 'commenter');
    space.revokeInvitation('owner', s.id, revoked.invitation.id);
    expect(() => space.acceptInvitation(revoked.token, 'revoked-user')).toThrow('not valid');
    const accepted = space.createInvitation('owner', s.id, 'viewer');
    space.acceptInvitation(accepted.token, 'accepted-user');
    expect(() => space.revokeInvitation('owner', s.id, accepted.invitation.id)).toThrow('Accepted invitations cannot be revoked');
  });

  it('stops admins from inviting admins and stops duplicate memberships', () => {
    const { space, s } = setupSpace();
    expect(() => space.createInvitation('owner', s.id, 'owner')).toThrow('Owners cannot be invited');
    expect(() => space.createInvitation('admin-user', s.id, 'admin')).toThrow('Only the owner can invite an admin');
    expect(() => space.createInvitation('editor-user', s.id, 'viewer')).toThrow(PermissionError);
    const duplicate = space.createInvitation('owner', s.id, 'viewer');
    expect(() => space.acceptInvitation(duplicate.token, 'editor-user')).toThrow('already a member');
  });
});

describe('comments, activity and redaction', () => {
  it('allows comments by commenter but resolving needs editor or above', () => {
    const { space, s } = setupSpace();
    expect(() => space.addComment('viewer-user', s.id, { body: 'Read only' })).toThrow(PermissionError);
    expect(() => space.addComment('commenter-user', s.id, { body: '   ' })).toThrow('Write a comment');
    expect(() => space.addComment('commenter-user', s.id, { body: 'x'.repeat(4001) })).toThrow('4000');
    const root = space.addComment('commenter-user', s.id, { body: 'Please check the figure' });
    const reply = space.addComment('editor-user', s.id, { body: 'Checked and fixed', parentId: root.id });
    expect(reply.threadId).toBe(root.threadId);
    expect(() => space.addComment('editor-user', s.id, { body: 'Missing thread', threadId: 'no-thread' })).toThrow('thread was not found');
    expect(() => space.resolveThread('commenter-user', s.id, root.threadId)).toThrow(PermissionError);
    expect(space.resolveThread('editor-user', s.id, root.threadId)).toBe(2);
    expect(space.comments(s.id).every((comment) => comment.resolved === true && comment.resolvedBy === 'editor-user')).toBe(true);
    expect(space.resolveThread('editor-user', s.id, { threadId: root.threadId, resolved: false })).toBe(2);
    expect(space.comments(s.id).every((comment) => comment.resolved === false)).toBe(true);
  });

  it('redacts secrets in activity details and exported activity', () => {
    const dirty = 'Authorization: Bearer sk-secretvalue123456 email sam@example.com at /home/sam/notes.txt token=invite-secret';
    const cleaned = redactSpaceDetails(dirty);
    expect(cleaned).not.toContain('sk-secretvalue123456');
    expect(cleaned).not.toContain('sam@example.com');
    expect(cleaned).not.toContain('/home/sam');
    expect(cleaned).not.toContain('invite-secret');

    const env = makeService();
    const s = env.space.createSpace({ name: 'Team', createdBy: 'owner' });
    const exported = env.space.exportSnapshot('owner', s.id);
    expect(JSON.stringify(exported)).not.toContain('password');
    expect(() => env.space.exportSnapshot('editor-user', s.id)).toThrow(PermissionError);
  });
});

describe('sync snapshot export and import', () => {
  it('exports permitted spaces without invitations or tokens and merges snapshots safely', () => {
    const env = setupSpace();
    const { space, s } = env;
    const invite = space.createInvitation('owner', s.id, 'viewer');
    const comment = space.addComment('editor-user', s.id, { body: 'Ready for review' });
    expect(() => space.exportSnapshot('editor-user', s.id)).toThrow(PermissionError);
    expect(() => space.exportSnapshot('viewer-user', s.id)).toThrow(PermissionError);
    expect(() => space.exportSnapshot('admin-user', s.id)).not.toThrow();

    const snapshot = space.exportSnapshot('owner', s.id);
    expect(isSpaceSnapshot(snapshot)).toBe(true);
    expect(snapshot.spaces).toHaveLength(1);
    expect(snapshot.comments.map((item) => item.id)).toContain(comment.id);
    const serialized = JSON.stringify(snapshot);
    expect(serialized).not.toContain(invite.token);
    expect(serialized).not.toContain('tokenHash');
    expect(serialized).not.toContain('invitations');

    const targetEnv = makeService(env.now() + 10_000);
    const target = targetEnv.space;
    const stats = target.importSnapshot(snapshot);
    expect(stats).toMatchObject({ spacesAdded: 1, membersAdded: 5, commentsAdded: 1, activityAdded: expect.any(Number) });
    expect(target.roleOf(s.id, 'owner')).toBe('owner');
    expect(target.comments(s.id)).toHaveLength(1);
    expect(target.exportSnapshot('owner', s.id).spaces[0].name).toBe('Field team');
    const again = target.importSnapshot(snapshot);
    expect(again).toMatchObject({ spacesAdded: 0, membersAdded: 0, commentsAdded: 0, activityAdded: 0 });
  });

  it('rejects malformed snapshots and never promotes another member to owner', () => {
    const env = setupSpace();
    const { space, s } = env;
    expect(() => space.importSnapshot({ version: 2 })).toThrow('not valid');
    expect(() => space.importSnapshot({ ...space.exportSnapshot('owner', s.id), spaces: [{ id: 'bad' }] })).toThrow(SharedSpaceError);

    const snapshot = space.exportSnapshot('owner', s.id);
    const forged: SpaceSnapshot = JSON.parse(JSON.stringify(snapshot));
    forged.spaces[0].updatedAt = env.now() + 1000;
    forged.members = forged.members.map((member) => member.userId === 'editor-user'
      ? { ...member, role: 'owner' as const, updatedAt: env.now() + 2000 } : member);
    const stats = space.importSnapshot(forged);
    expect(stats.membersUpdated).toBe(0);
    expect(space.roleOf(s.id, 'editor-user')).toBe('editor');

    const ownerless = JSON.parse(JSON.stringify(snapshot)) as SpaceSnapshot;
    ownerless.spaces = [{ ...ownerless.spaces[0], id: 'orphan-space', updatedAt: env.now() + 5000 }];
    ownerless.members = ownerless.members.filter((member) => member.role !== 'owner').map((member) => ({ ...member, spaceId: 'orphan-space' }));
    ownerless.comments = [];
    ownerless.activity = [];
    expect(() => space.importSnapshot(ownerless)).toThrow('needs an owner member');
    expect(space.listSpaces().some((item) => item.id === 'orphan-space')).toBe(false);
  });

  it('redacts imported activity details and preserves the owner role', () => {
    const env = makeService();
    const s = env.space.createSpace({ name: 'Team', createdBy: 'owner' });
    const snapshot: SpaceSnapshot = {
      version: 1, exportedAt: new Date(env.now()).toISOString(),
      spaces: [s],
      members: [{ spaceId: s.id, userId: 'owner', role: 'owner', joinedAt: env.now(), updatedAt: env.now() }],
      comments: [],
      activity: [{ id: 'a1', spaceId: s.id, actorId: 'owner', action: 'note', at: env.now(), details: 'email sam@example.com token=secret-token-value' }],
    };
    env.space.importSnapshot(snapshot);
    const stored = env.space.activity(s.id).find((entry) => entry.id === 'a1');
    expect(stored?.details).not.toContain('sam@example.com');
    expect(stored?.details).not.toContain('secret-token-value');
    expect(env.space.roleOf(s.id, 'owner')).toBe('owner');
  });

  it('rejects snapshots with malformed optional fields instead of importing unsafe values', () => {
    const env = makeService();
    const s = env.space.createSpace({ name: 'Team', createdBy: 'owner' });
    const snapshot = env.space.exportSnapshot('owner', s.id);
    const badDescription = JSON.parse(JSON.stringify(snapshot));
    badDescription.spaces[0].description = { secret: true };
    expect(() => env.space.importSnapshot(badDescription)).toThrow('not valid');
    const badComment = JSON.parse(JSON.stringify(snapshot));
    badComment.comments = [{ id: 'c1', spaceId: s.id, threadId: 't1', authorId: 'owner', body: 'x'.repeat(4001), createdAt: 1 }];
    expect(() => env.space.importSnapshot(badComment)).toThrow('not valid');
  });
});

describe('shared-space persistence adapter', () => {
  function fakeKv(initial: Record<string, string> = {}) {
    const values = new Map(Object.entries(initial));
    return {
      values,
      storage: {
        getItem: async (key: string) => values.get(key) ?? null,
        setItem: async (key: string, value: string) => { values.set(key, value); },
      },
    };
  }

  it('saves and reloads spaces, members, comments and hashed invitations without plaintext tokens', async () => {
    const kv = fakeKv();
    const storage = createSharedSpaceStorage(kv.storage, 'spaces-key');
    let counter = 0;
    let tokenSeq = 0;
    let time = 1_700_000_000_000;
    const service = await SharedSpaceService.open({
      storage, now: () => time, makeId: (prefix) => `${prefix}-${++counter}`,
      makeToken: () => `invite-token-${++tokenSeq}-abcdef`,
    });
    const space = service.createSpace({ name: 'Field team', createdBy: 'owner' });
    addMember(service, space.id, 'owner', 'editor', 'editor-user');
    const invite = service.createInvitation('owner', space.id, 'viewer');
    const comment = service.addComment('editor-user', space.id, { body: 'Ready for review' });
    await service.persist();

    const raw = kv.values.get('spaces-key') ?? '';
    expect(raw).toContain('Field team');
    expect(raw).not.toContain(invite.token);
    expect(raw).not.toContain('invitations-plaintext');

    time += 1000;
    const reopened = await SharedSpaceService.open({ storage, now: () => time, makeId: (prefix) => `${prefix}-${++counter}` });
    expect(reopened.listSpaces().map((item) => item.name)).toEqual(['Field team']);
    expect(reopened.roleOf(space.id, 'editor-user')).toBe('editor');
    expect(reopened.comments(space.id).map((item) => item.id)).toContain(comment.id);
    expect(reopened.snapshot().activity.some((entry) => entry.action === 'space.created')).toBe(true);
    expect(reopened.acceptInvitation(invite.token, 'viewer-user').role).toBe('viewer');
    await reopened.persist();

    const third = await SharedSpaceService.open({ storage, now: () => time });
    expect(third.roleOf(space.id, 'viewer-user')).toBe('viewer');
    await expect(third.reload()).resolves.toMatchObject({ spaces: [{ id: space.id }] });
  });

  it('loads corrupt or incompatible storage as empty instead of crashing', async () => {
    const broken = createSharedSpaceStorage(fakeKv({ key: '{not json' }).storage, 'key');
    await expect(broken.load()).resolves.toEqual(emptySharedSpaceState());
    const wrongVersion = createSharedSpaceStorage(fakeKv({ key: JSON.stringify({ version: 2, spaces: [] }) }).storage, 'key');
    await expect(wrongVersion.load()).resolves.toEqual(emptySharedSpaceState());
    const throwing = createSharedSpaceStorage({
      getItem: async () => { throw new Error('disk offline'); }, setItem: async () => undefined,
    }, 'key');
    await expect(throwing.load()).resolves.toEqual(emptySharedSpaceState());
    expect(parseSharedSpaceState(null)).toEqual(emptySharedSpaceState());
    expect(parseSharedSpaceState('[]')).toEqual(emptySharedSpaceState());
  });

  it('drops malformed, orphan and ownerless rows, keeps one owner and redacts stored activity', async () => {
    const now = 1_700_000_000_000;
    const goodSpace = { id: 's1', name: ' Team ', kind: 'space', createdBy: 'owner', createdAt: now, updatedAt: now, description: ' Notes ', retentionDays: 30 };
    const ownerless = { id: 's2', name: 'Orphan', kind: 'space', createdBy: 'owner', createdAt: now, updatedAt: now };
    const badSpace = { id: 's3', name: '', kind: 'space', createdBy: 'owner', createdAt: now, updatedAt: now };
    const stored = {
      version: 1,
      spaces: [goodSpace, ownerless, badSpace, { ...goodSpace }],
      members: [
        { spaceId: 's1', userId: 'owner', role: 'owner', joinedAt: now, updatedAt: now },
        { spaceId: 's1', userId: 'other-owner', role: 'owner', joinedAt: now, updatedAt: now },
        { spaceId: 's1', userId: 'owner', role: 'viewer', joinedAt: now, updatedAt: now },
        { spaceId: 's2', userId: 'viewer-only', role: 'viewer', joinedAt: now, updatedAt: now },
        { spaceId: 'missing', userId: 'ghost', role: 'viewer', joinedAt: now, updatedAt: now },
        { spaceId: 's1', userId: 'bad-role', role: 'boss', joinedAt: now, updatedAt: now },
      ],
      invitations: [
        { id: 'i1', spaceId: 's1', role: 'owner', tokenHash: 'a'.repeat(64), createdBy: 'owner', createdAt: now, expiresAt: now + 1000 },
        { id: 'i2', spaceId: 's1', role: 'viewer', tokenHash: 'b'.repeat(64), createdBy: 'owner', createdAt: now, expiresAt: now + 1000 },
        { id: 'i3', spaceId: 's2', role: 'viewer', tokenHash: 'c'.repeat(64), createdBy: 'owner', createdAt: now, expiresAt: now + 1000 },
      ],
      comments: [
        { id: 'c1', spaceId: 's1', threadId: 't1', authorId: 'owner', body: 'Hello', createdAt: now },
        { id: 'c2', spaceId: 's1', threadId: 't1', authorId: 'owner', body: 'x'.repeat(4001), createdAt: now },
        { id: 'c3', spaceId: 's2', threadId: 't2', authorId: 'owner', body: 'Orphan', createdAt: now },
      ],
      activity: [
        { id: 'a1', spaceId: 's1', actorId: 'owner', action: 'note', at: now, details: 'email sam@example.com token=secret-token-value' },
        { id: 'a1', spaceId: 's1', actorId: 'owner', action: 'note', at: now, details: 'duplicate' },
        { id: 'a2', spaceId: 's2', actorId: 'owner', action: 'note', at: now, details: 'orphan' },
        { id: 'a3', spaceId: 's1', actorId: 'owner', action: 'note', at: now, details: 42 },
      ],
    };
    const state = parseSharedSpaceState(JSON.stringify(stored));
    expect(state.spaces.map((space) => space.id)).toEqual(['s1']);
    expect(state.spaces[0]).toMatchObject({ name: 'Team', description: 'Notes', retentionDays: 30 });
    expect(state.members.map((member) => `${member.spaceId}:${member.userId}:${member.role}`)).toEqual(['s1:owner:owner']);
    expect(state.invitations.map((invite) => invite.id)).toEqual(['i2']);
    expect(state.comments.map((comment) => comment.id)).toEqual(['c1']);
    expect(state.activity.map((entry) => entry.id)).toEqual(['a1']);
    expect(state.activity[0].details).not.toContain('sam@example.com');
    expect(state.activity[0].details).not.toContain('secret-token-value');

    const kv = fakeKv();
    const storage = createSharedSpaceStorage(kv.storage, 'key');
    await storage.save(state);
    expect(parseSharedSpaceState(kv.values.get('key'))).toEqual(state);
  });
});

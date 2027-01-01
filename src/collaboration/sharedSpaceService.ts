import { sha256 } from 'js-sha256';
import { generateId } from '../utils/generateId';
import { PermissionError, assertCan, can, isSpaceRole, roleRank } from './permissions';
import { redactSpaceDetails } from './redaction';
import {
  SHARED_SPACE_MAX_ACTIVITY as MAX_ACTIVITY, SHARED_SPACE_MAX_BODY as MAX_BODY,
  SHARED_SPACE_MAX_DESCRIPTION as MAX_DESCRIPTION, SHARED_SPACE_MAX_NAME as MAX_NAME,
  isSpaceSnapshot, type SharedSpaceStorage,
} from './sharedSpaceState';
import type {
  SharedSpace, SharedSpaceState, SpaceComment, SpaceInvitation, SpaceKind, SpaceMember,
  SpaceRole, SpaceSnapshot, SpaceActivity,
} from './types';

export type { SharedSpaceKeyValueStorage, SharedSpaceStorage } from './sharedSpaceState';
export {
  SHARED_SPACE_STORAGE_KEY, createSharedSpaceStorage, emptySharedSpaceState, isSpaceSnapshot,
  parseSharedSpaceState, sanitizeSharedSpaceState,
} from './sharedSpaceState';

const DAY = 86_400_000;
const INVITE_DAYS = 7;

export interface SharedSpaceDeployOptions {
  now?: () => number;
  makeId?: (prefix: string) => string;
  makeToken?: () => string;
  initialState?: Partial<SharedSpaceState>;
  storage?: SharedSpaceStorage;
}

export interface InvitationCreated {
  invitation: SpaceInvitation;
  /** Returned once. Only its hash is stored. */
  token: string;
}

export interface ImportStats {
  spacesAdded: number;
  spacesUpdated: number;
  membersAdded: number;
  membersUpdated: number;
  commentsAdded: number;
  commentsUpdated: number;
  activityAdded: number;
}

export class SharedSpaceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SharedSpaceError';
  }
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function safeToken(): string {
  const c = (globalThis as { crypto?: { getRandomValues?: (a: Uint8Array) => Uint8Array } }).crypto;
  if (!c?.getRandomValues) {
    throw new SharedSpaceError('This build has no secure random generator, so invitations cannot be created.');
  }
  const bytes = new Uint8Array(16);
  c.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Local-first shared spaces. Every mutation checks the actor's role from the member list.
 * Invitation tokens exist only in the return value of createInvitation; state and exports hold hashes, and snapshots omit invitations.
 */
export class SharedSpaceService {
  private state: SharedSpaceState;
  private readonly now: () => number;
  private readonly makeId: (prefix: string) => string;
  private readonly makeToken: () => string;
  private readonly storage?: SharedSpaceStorage;

  constructor(options: SharedSpaceDeployOptions = {}) {
    this.now = options.now ?? (() => Date.now());
    this.makeId = options.makeId ?? ((prefix) => `${prefix}-${generateId()}`);
    this.makeToken = options.makeToken ?? safeToken;
    this.storage = options.storage;
    const initial = options.initialState ?? {};
    this.state = {
      spaces: clone(initial.spaces ?? []),
      members: clone(initial.members ?? []),
      invitations: clone(initial.invitations ?? []),
      comments: clone(initial.comments ?? []),
      activity: clone(initial.activity ?? []).map((entry) => ({ ...entry, details: redactSpaceDetails(entry.details) })),
    };
  }

  /** Opens a service with state loaded safely from storage. Call persist() after local changes, or use the explicit storage adapter. */
  static async open(options: SharedSpaceDeployOptions & { storage: SharedSpaceStorage }): Promise<SharedSpaceService> {
    const loaded = await options.storage.load();
    return new SharedSpaceService({ ...options, initialState: loaded });
  }

  /** Saves the current local state when a storage adapter is attached. */
  async persist(): Promise<void> {
    if (this.storage) await this.storage.save(this.snapshot());
  }

  /** Replaces in-memory state from storage and returns the reloaded snapshot. */
  async reload(): Promise<SharedSpaceState> {
    if (this.storage) this.state = await this.storage.load();
    return this.snapshot();
  }

  snapshot(): SharedSpaceState {
    return clone(this.state);
  }

  listSpaces(): SharedSpace[] {
    return clone(this.state.spaces);
  }

  private space(spaceId: string): SharedSpace {
    const found = this.state.spaces.find((item) => item.id === spaceId);
    if (!found) throw new SharedSpaceError('That shared space was not found.');
    return found;
  }

  private member(spaceId: string, userId: string): SpaceMember {
    const found = this.state.members.find((item) => item.spaceId === spaceId && item.userId === userId);
    if (!found) throw new PermissionError('read', 'You are not a member of this shared space.');
    return found;
  }

  private authorize(spaceId: string, userId: string, action: Parameters<typeof assertCan>[1]): SpaceMember {
    this.space(spaceId);
    const actor = this.member(spaceId, userId);
    assertCan(actor.role, action);
    return actor;
  }

  private log(entry: { spaceId: string; actorId: string; action: string; details: string }): void {
    this.state.activity.push({
      id: this.makeId('activity'), ...entry, at: this.now(), details: redactSpaceDetails(entry.details),
    });
    if (this.state.activity.length > MAX_ACTIVITY) this.state.activity = this.state.activity.slice(-MAX_ACTIVITY);
  }

  createSpace(input: { name: string; description?: string; kind?: SpaceKind; createdBy: string; retentionDays?: number | null; requireApprovalForExternalSend?: boolean }): SharedSpace {
    const name = String(input.name ?? '').trim();
    const createdBy = String(input.createdBy ?? '').trim();
    if (!name) throw new SharedSpaceError('Enter a name for the shared space.');
    if (name.length > MAX_NAME) throw new SharedSpaceError(`Shared space names are limited to ${MAX_NAME} characters.`);
    if (input.description && input.description.length > MAX_DESCRIPTION) throw new SharedSpaceError(`Shared space descriptions are limited to ${MAX_DESCRIPTION} characters.`);
    if (!createdBy) throw new SharedSpaceError('A shared space needs a local member.');
    const at = this.now();
    const space: SharedSpace = {
      id: this.makeId('space'), name, kind: input.kind === 'project' ? 'project' : 'space', createdBy, createdAt: at, updatedAt: at,
      ...(input.description?.trim() ? { description: input.description.trim() } : {}),
      ...(input.retentionDays !== undefined ? { retentionDays: input.retentionDays } : {}),
      ...(input.requireApprovalForExternalSend !== undefined ? { requireApprovalForExternalSend: input.requireApprovalForExternalSend } : {}),
    };
    const owner: SpaceMember = { spaceId: space.id, userId: createdBy, role: 'owner', joinedAt: at, updatedAt: at };
    this.state.spaces.push(space);
    this.state.members.push(owner);
    this.log({ spaceId: space.id, actorId: createdBy, action: 'space.created', details: `Created ${space.kind} "${name}"` });
    return clone(space);
  }

  updateSpace(actorId: string, spaceId: string, patch: { name?: string; description?: string; retentionDays?: number | null; requireApprovalForExternalSend?: boolean }): SharedSpace {
    this.authorize(spaceId, actorId, 'admin');
    const space = this.space(spaceId);
    if (patch.name !== undefined) {
      const name = patch.name.trim();
      if (!name) throw new SharedSpaceError('Enter a name for the shared space.');
      if (name.length > MAX_NAME) throw new SharedSpaceError(`Shared space names are limited to ${MAX_NAME} characters.`);
      space.name = name;
    }
    if (patch.description !== undefined) {
      if (patch.description.length > MAX_DESCRIPTION) throw new SharedSpaceError(`Shared space descriptions are limited to ${MAX_DESCRIPTION} characters.`);
      space.description = patch.description.trim() || undefined;
    }
    if (patch.retentionDays !== undefined) {
      if (patch.retentionDays !== null && (!Number.isFinite(patch.retentionDays) || patch.retentionDays < 1)) {
        throw new SharedSpaceError('Retention must be at least one day.');
      }
      space.retentionDays = patch.retentionDays;
    }
    if (patch.requireApprovalForExternalSend !== undefined) space.requireApprovalForExternalSend = patch.requireApprovalForExternalSend;
    space.updatedAt = this.now();
    this.log({ spaceId, actorId, action: 'space.updated', details: `Updated settings for "${space.name}"` });
    return clone(space);
  }

  deleteSpace(actorId: string, spaceId: string): void {
    this.authorize(spaceId, actorId, 'deleteSpace');
    this.state.spaces = this.state.spaces.filter((item) => item.id !== spaceId);
    this.state.members = this.state.members.filter((item) => item.spaceId !== spaceId);
    this.state.invitations = this.state.invitations.filter((item) => item.spaceId !== spaceId);
    this.state.comments = this.state.comments.filter((item) => item.spaceId !== spaceId);
    this.state.activity = this.state.activity.filter((item) => item.spaceId !== spaceId);
  }

  members(spaceId: string): SpaceMember[] {
    this.space(spaceId);
    return clone(this.state.members.filter((item) => item.spaceId === spaceId));
  }

  roleOf(spaceId: string, userId: string): SpaceRole | null {
    return this.state.members.find((item) => item.spaceId === spaceId && item.userId === userId)?.role ?? null;
  }

  setMemberRole(actorId: string, spaceId: string, change: { userId: string; role: SpaceRole }): SpaceMember {
    const actor = this.authorize(spaceId, actorId, 'manageMembers');
    const newRole = change.role;
    if (!isSpaceRole(newRole)) throw new SharedSpaceError('Choose a valid role.');
    const target = this.member(spaceId, change.userId);
    if (target.role === 'owner' || newRole === 'owner') {
      throw new SharedSpaceError('The owner role cannot be assigned or changed here.');
    }
    if (actor.role === 'admin' && (newRole === 'admin' || target.role === 'admin')) {
      throw new PermissionError('manageMembers', 'Only the owner can manage admin roles.');
    }
    target.role = newRole;
    target.updatedAt = this.now();
    this.log({ spaceId, actorId, action: 'member.role_changed', details: `Changed ${change.userId} to ${newRole}` });
    return clone(target);
  }

  removeMember(actorId: string, spaceId: string, targetUserId: string): void {
    const actor = this.authorize(spaceId, actorId, 'manageMembers');
    const target = this.member(spaceId, targetUserId);
    if (target.role === 'owner') throw new SharedSpaceError('The space owner cannot be removed.');
    if (target.userId === actorId) throw new SharedSpaceError('Ask another admin or the owner to remove you.');
    if (actor.role === 'admin' && target.role === 'admin') throw new PermissionError('manageMembers', 'Only the owner can remove an admin.');
    this.state.members = this.state.members.filter((item) => !(item.spaceId === spaceId && item.userId === targetUserId));
    this.log({ spaceId, actorId, action: 'member.removed', details: `Removed ${targetUserId}` });
  }

  createInvitation(actorId: string, spaceId: string, input: SpaceRole | { role: SpaceRole; ttlMs?: number }): InvitationCreated {
    const role = typeof input === 'string' ? input : input.role;
    const ttlMs = typeof input === 'string' ? INVITE_DAYS * DAY : input.ttlMs ?? INVITE_DAYS * DAY;
    const actor = this.authorize(spaceId, actorId, 'invite');
    if (!isSpaceRole(role) || role === 'owner') throw new SharedSpaceError('Owners cannot be invited. Choose admin, editor, commenter or viewer.');
    if (actor.role === 'admin' && role === 'admin') throw new PermissionError('invite', 'Only the owner can invite an admin.');
    if (!Number.isFinite(ttlMs) || ttlMs <= 0) throw new SharedSpaceError('Choose an invitation expiry in the future.');
    const at = this.now();
    if (!Number.isFinite(at + ttlMs) || at + ttlMs <= at) throw new SharedSpaceError('Choose an invitation expiry in the future.');
    const token = this.makeToken();
    if (typeof token !== 'string' || token.length < 8) throw new SharedSpaceError('Could not make a safe invitation token.');
    const invitation: SpaceInvitation = {
      id: this.makeId('invite'), spaceId, role, tokenHash: sha256(token), createdBy: actorId, createdAt: at, expiresAt: at + ttlMs,
    };
    this.state.invitations.push(invitation);
    this.log({ spaceId, actorId, action: 'invitation.created', details: `Invited role ${role}; expires ${new Date(invitation.expiresAt).toISOString()}` });
    return { invitation: clone(invitation), token };
  }

  revokeInvitation(actorId: string, spaceId: string, invitationId: string): SpaceInvitation {
    this.authorize(spaceId, actorId, 'invite');
    const invitation = this.state.invitations.find((item) => item.id === invitationId && item.spaceId === spaceId);
    if (!invitation) throw new SharedSpaceError('That invitation was not found.');
    if (invitation.acceptedBy) throw new SharedSpaceError('Accepted invitations cannot be revoked.');
    invitation.revokedAt = this.now();
    this.log({ spaceId, actorId, action: 'invitation.revoked', details: `Revoked invitation ${invitationId}` });
    return clone(invitation);
  }

  acceptInvitation(token: string, userId: string, displayName?: string): SpaceMember {
    const cleaned = String(token ?? '').trim();
    const uid = String(userId ?? '').trim();
    if (!cleaned) throw new SharedSpaceError('Enter an invitation token.');
    if (!uid) throw new SharedSpaceError('A member needs an account id.');
    if (uid.length > 200) throw new SharedSpaceError('That account id is too long.');
    if (displayName !== undefined && displayName.length > 200) throw new SharedSpaceError('That display name is too long.');
    const hash = sha256(cleaned);
    const invitation = this.state.invitations.find((item) => item.tokenHash === hash);
    if (!invitation || invitation.revokedAt) throw new SharedSpaceError('This invitation is not valid.');
    if (invitation.acceptedBy) throw new SharedSpaceError('This invitation was already used.');
    const at = this.now();
    if (invitation.expiresAt <= at) throw new SharedSpaceError('This invitation has expired. Ask for a new one.');
    this.space(invitation.spaceId);
    if (this.state.members.some((item) => item.spaceId === invitation.spaceId && item.userId === uid)) {
      throw new SharedSpaceError('You are already a member of this space.');
    }
    const member: SpaceMember = {
      spaceId: invitation.spaceId, userId: uid, role: invitation.role, joinedAt: at, updatedAt: at,
      ...(displayName?.trim() ? { displayName: displayName.trim() } : {}),
    };
    this.state.members.push(member);
    invitation.acceptedBy = uid;
    invitation.acceptedAt = at;
    this.log({ spaceId: invitation.spaceId, actorId: uid, action: 'invitation.accepted', details: `Joined as ${invitation.role}` });
    return clone(member);
  }

  comments(spaceId: string): SpaceComment[] {
    this.space(spaceId);
    return clone(this.state.comments.filter((item) => item.spaceId === spaceId));
  }

  addComment(actorId: string, spaceId: string, input: { body: string; threadId?: string; parentId?: string; target?: string }): SpaceComment {
    this.authorize(spaceId, actorId, 'comment');
    const body = String(input.body ?? '').trim();
    if (!body) throw new SharedSpaceError('Write a comment before posting.');
    if (body.length > MAX_BODY) throw new SharedSpaceError(`Comments are limited to ${MAX_BODY} characters.`);
    const parent = input.parentId ? this.state.comments.find((item) => item.id === input.parentId && item.spaceId === spaceId) : undefined;
    if (input.parentId && !parent) throw new SharedSpaceError('The comment being replied to was not found.');
    const threadId = input.threadId ?? parent?.threadId ?? this.makeId('thread');
    if (input.threadId && !this.state.comments.some((item) => item.spaceId === spaceId && item.threadId === input.threadId)) {
      throw new SharedSpaceError('That comment thread was not found.');
    }
    if (parent && parent.threadId !== threadId) throw new SharedSpaceError('A reply must stay in the same thread.');
    const comment: SpaceComment = {
      id: this.makeId('comment'), spaceId, threadId, parentId: parent?.id ?? null, authorId: actorId, body,
      ...(input.target?.trim() ? { target: input.target.trim().slice(0, 200) } : {}),
      createdAt: this.now(), resolved: false,
    };
    this.state.comments.push(comment);
    this.log({ spaceId, actorId, action: 'comment.added', details: `Added comment in thread ${threadId}` });
    return clone(comment);
  }

  resolveThread(actorId: string, spaceId: string, input: string | { threadId: string; resolved?: boolean }): number {
    const threadId = typeof input === 'string' ? input : input.threadId;
    const resolved = typeof input === 'string' ? true : input.resolved ?? true;
    this.authorize(spaceId, actorId, 'resolveComment');
    const thread = this.state.comments.filter((item) => item.spaceId === spaceId && item.threadId === threadId);
    if (!thread.length) throw new SharedSpaceError('That comment thread was not found.');
    const at = this.now();
    for (const comment of thread) {
      comment.resolved = resolved;
      comment.resolvedBy = resolved ? actorId : undefined;
      comment.resolvedAt = resolved ? at : undefined;
      comment.updatedAt = at;
    }
    this.log({ spaceId, actorId, action: resolved ? 'thread.resolved' : 'thread.reopened', details: `Thread ${threadId}` });
    return thread.length;
  }

  activity(spaceId?: string): SpaceActivity[] {
    const rows = spaceId ? this.state.activity.filter((item) => item.spaceId === spaceId) : this.state.activity;
    return clone(rows);
  }

  /** Sync snapshot for spaces the actor may export. Held invitations stay local and tokens never appear here. */
  exportSnapshot(actorId: string, spaceId?: string): SpaceSnapshot {
    const allowed = this.state.spaces.filter((space) => {
      const role = this.roleOf(space.id, actorId);
      return role !== null && can(role, 'export') && space.id === (spaceId ?? space.id);
    });
    if (!allowed.length) throw new PermissionError('export', 'You do not have permission to export that shared space.');
    const ids = new Set(allowed.map((space) => space.id));
    return {
      version: 1,
      exportedAt: new Date(this.now()).toISOString(),
      spaces: clone(allowed),
      members: clone(this.state.members.filter((item) => ids.has(item.spaceId))),
      comments: clone(this.state.comments.filter((item) => ids.has(item.spaceId))),
      activity: clone(this.state.activity.filter((item) => ids.has(item.spaceId)).map((item) => ({ ...item, details: redactSpaceDetails(item.details) }))),
    };
  }

  private hasOwner(spaceId: string): boolean {
    return this.state.members.some((member) => member.spaceId === spaceId && member.role === 'owner');
  }
  private importSpaces(incoming: SpaceSnapshot, stats: ImportStats): void {
    for (const space of incoming.spaces) {
      const local = this.state.spaces.find((item) => item.id === space.id);
      if (!local) { this.state.spaces.push(space); stats.spacesAdded += 1; continue; }
      if (space.updatedAt > local.updatedAt) { Object.assign(local, space); stats.spacesUpdated += 1; }
    }
  }
  private importMembers(incoming: SpaceSnapshot, stats: ImportStats): void {
    for (const member of incoming.members) {
      if (!this.state.spaces.some((space) => space.id === member.spaceId)) continue;
      const local = this.state.members.find((item) => item.spaceId === member.spaceId && item.userId === member.userId);
      const ownerExists = this.hasOwner(member.spaceId);
      if (!local) {
        if (member.role === 'owner' && ownerExists) continue;
        this.state.members.push(member);
        stats.membersAdded += 1;
        continue;
      }
      const canChange = member.updatedAt > local.updatedAt && local.role !== 'owner' && !(member.role === 'owner' && ownerExists);
      if (!canChange) continue;
      local.role = member.role;
      local.updatedAt = member.updatedAt;
      stats.membersUpdated += 1;
    }
  }
  private importComments(incoming: SpaceSnapshot, stats: ImportStats): void {
    for (const comment of incoming.comments) {
      if (!this.state.spaces.some((space) => space.id === comment.spaceId)) continue;
      const local = this.state.comments.find((item) => item.id === comment.id);
      if (!local) { this.state.comments.push(comment); stats.commentsAdded += 1; continue; }
      const incomingAt = comment.updatedAt ?? comment.createdAt;
      const localAt = local.updatedAt ?? local.createdAt;
      if (incomingAt > localAt) { Object.assign(local, comment); stats.commentsUpdated += 1; }
    }
  }
  private importActivity(incoming: SpaceSnapshot, stats: ImportStats): void {
    const ids = new Set(this.state.activity.map((item) => item.id));
    for (const entry of incoming.activity) {
      const knownSpace = this.state.spaces.some((space) => space.id === entry.spaceId);
      if (ids.has(entry.id) || !knownSpace) continue;
      this.state.activity.push({ ...entry, details: redactSpaceDetails(entry.details) });
      ids.add(entry.id);
      stats.activityAdded += 1;
    }
  }
  /** Merges a validated snapshot using newest `updatedAt` per record; invitations are never imported. */
  importSnapshot(raw: unknown): ImportStats {
    if (!isSpaceSnapshot(raw)) throw new SharedSpaceError('That shared-space snapshot is not valid.');
    const incoming = clone(raw);
    const incomingOwnerSpaces = new Set(incoming.members.filter((member) => member.role === 'owner').map((member) => member.spaceId));
    const missingOwner = incoming.spaces.some((space) => !this.hasOwner(space.id) && !incomingOwnerSpaces.has(space.id));
    if (missingOwner) throw new SharedSpaceError('Each shared space needs an owner member.');
    const stats: ImportStats = { spacesAdded: 0, spacesUpdated: 0, membersAdded: 0, membersUpdated: 0, commentsAdded: 0, commentsUpdated: 0, activityAdded: 0 };
    this.importSpaces(incoming, stats);
    this.importMembers(incoming, stats);
    this.importComments(incoming, stats);
    this.importActivity(incoming, stats);
    this.state.activity = this.state.activity.slice(-MAX_ACTIVITY);
    return stats;
  }

  /** Convenience check used by UI labels. */
  allowed(spaceId: string, userId: string, action: Parameters<typeof can>[1]): boolean {
    const role = this.roleOf(spaceId, userId);
    return role !== null && can(role, action);
  }

  maxRoleCheck(role: SpaceRole, maxRole: SpaceRole): boolean {
    return roleRank(role) <= roleRank(maxRole);
  }
}

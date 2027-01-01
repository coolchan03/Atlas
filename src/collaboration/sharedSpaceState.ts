/** Validation, safe parsing and AsyncStorage-compatible persistence for shared-space state. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { isSpaceRole } from './permissions';
import { redactSpaceDetails } from './redaction';
import type {
  SharedSpace, SharedSpaceState, SpaceActivity, SpaceComment, SpaceInvitation, SpaceMember, SpaceSnapshot,
} from './types';

export const SHARED_SPACE_STORAGE_KEY = 'atlas-shared-spaces-v1';
export const SHARED_SPACE_MAX_ACTIVITY = 500;
export const SHARED_SPACE_MAX_NAME = 200;
export const SHARED_SPACE_MAX_DESCRIPTION = 2000;
export const SHARED_SPACE_MAX_BODY = 4000;

export interface SharedSpaceKeyValueStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

export interface SharedSpaceStorage {
  load(): Promise<SharedSpaceState>;
  save(state: SharedSpaceState): Promise<void>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function validTime(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function boundedString(value: unknown, max: number, min = 0): value is string {
  return typeof value === 'string' && value.length >= min && value.length <= max;
}

function optionalBoundedString(value: unknown, max: number): boolean {
  return value === undefined || boundedString(value, max);
}

function optionalNullableString(value: unknown, max: number): boolean {
  return value === undefined || value === null || boundedString(value, max);
}

function optionalTime(value: unknown): boolean {
  return value === undefined || validTime(value);
}

function validRetention(value: unknown): boolean {
  return value === undefined || value === null || (typeof value === 'number' && Number.isFinite(value) && value >= 1);
}

function validSpace(raw: unknown): raw is SharedSpace {
  return isRecord(raw) && boundedString(raw.id, 200, 1) && boundedString(raw.name, SHARED_SPACE_MAX_NAME, 1) &&
    raw.name.trim().length > 0 && (raw.kind === 'space' || raw.kind === 'project') &&
    boundedString(raw.createdBy, 200, 1) && validTime(raw.createdAt) && validTime(raw.updatedAt) &&
    optionalBoundedString(raw.description, SHARED_SPACE_MAX_DESCRIPTION) && validRetention(raw.retentionDays) &&
    (raw.requireApprovalForExternalSend === undefined || typeof raw.requireApprovalForExternalSend === 'boolean');
}

function validMember(raw: unknown): raw is SpaceMember {
  return isRecord(raw) && boundedString(raw.spaceId, 200, 1) && boundedString(raw.userId, 200, 1) &&
    isSpaceRole(raw.role) && validTime(raw.joinedAt) && validTime(raw.updatedAt) &&
    optionalBoundedString(raw.displayName, 200);
}

function validComment(raw: unknown): raw is SpaceComment {
  return isRecord(raw) && boundedString(raw.id, 200, 1) && boundedString(raw.spaceId, 200, 1) &&
    boundedString(raw.threadId, 200, 1) && boundedString(raw.authorId, 200, 1) &&
    boundedString(raw.body, SHARED_SPACE_MAX_BODY) && validTime(raw.createdAt) &&
    optionalNullableString(raw.parentId, 200) && optionalBoundedString(raw.target, 200) && optionalTime(raw.updatedAt) &&
    (raw.resolved === undefined || typeof raw.resolved === 'boolean') &&
    optionalBoundedString(raw.resolvedBy, 200) && optionalTime(raw.resolvedAt);
}

function validActivity(raw: unknown): raw is SpaceActivity {
  return isRecord(raw) && boundedString(raw.id, 200, 1) && boundedString(raw.spaceId, 200, 1) &&
    boundedString(raw.actorId, 200, 1) && boundedString(raw.action, 200, 1) &&
    boundedString(raw.details, 4000) && validTime(raw.at);
}

function validInvitation(raw: unknown): raw is SpaceInvitation {
  return isRecord(raw) && boundedString(raw.id, 200, 1) && boundedString(raw.spaceId, 200, 1) &&
    isSpaceRole(raw.role) && raw.role !== 'owner' &&
    boundedString(raw.tokenHash, 128, 1) && boundedString(raw.createdBy, 200, 1) &&
    validTime(raw.createdAt) && validTime(raw.expiresAt) &&
    optionalNullableString(raw.acceptedBy, 200) && optionalTime(raw.acceptedAt) && optionalTime(raw.revokedAt);
}

export function emptySharedSpaceState(): SharedSpaceState {
  return { spaces: [], members: [], invitations: [], comments: [], activity: [] };
}

/** Validates the untrusted snapshot shape before merging; invitation secrets are never part of it. */
export function isSpaceSnapshot(value: unknown): value is SpaceSnapshot {
  return isRecord(value) && value.version === 1 && typeof value.exportedAt === 'string' &&
    Array.isArray(value.spaces) && Array.isArray(value.members) &&
    Array.isArray(value.comments) && Array.isArray(value.activity) &&
    value.spaces.every(validSpace) && value.members.every(validMember) &&
    value.comments.every(validComment) && value.activity.every(validActivity);
}

function cleanSpace(raw: SharedSpace): SharedSpace {
  return {
    id: raw.id, name: raw.name.trim().slice(0, SHARED_SPACE_MAX_NAME), kind: raw.kind, createdBy: raw.createdBy,
    createdAt: raw.createdAt, updatedAt: raw.updatedAt,
    ...(raw.description !== undefined && raw.description.trim() ? { description: raw.description.trim().slice(0, SHARED_SPACE_MAX_DESCRIPTION) } : {}),
    ...(raw.retentionDays !== undefined ? { retentionDays: raw.retentionDays } : {}),
    ...(raw.requireApprovalForExternalSend !== undefined ? { requireApprovalForExternalSend: raw.requireApprovalForExternalSend } : {}),
  };
}

function sanitizeSpaces(input: unknown): SharedSpace[] {
  const seen = new Set<string>();
  const spaces: SharedSpace[] = [];
  for (const raw of Array.isArray(input) ? input : []) {
    if (!validSpace(raw) || seen.has(raw.id)) continue;
    seen.add(raw.id);
    spaces.push(cleanSpace(raw));
  }
  return spaces;
}

function sanitizeMembers(input: unknown, spaceIds: Set<string>): SpaceMember[] {
  const seen = new Set<string>();
  const owners = new Set<string>();
  const members: SpaceMember[] = [];
  for (const raw of Array.isArray(input) ? input : []) {
    if (!validMember(raw) || !spaceIds.has(raw.spaceId)) continue;
    const key = `${raw.spaceId}\u0000${raw.userId}`;
    if (seen.has(key) || (raw.role === 'owner' && owners.has(raw.spaceId))) continue;
    seen.add(key);
    if (raw.role === 'owner') owners.add(raw.spaceId);
    members.push({
      spaceId: raw.spaceId, userId: raw.userId, role: raw.role, joinedAt: raw.joinedAt, updatedAt: raw.updatedAt,
      ...(raw.displayName !== undefined && raw.displayName.trim() ? { displayName: raw.displayName.trim().slice(0, 200) } : {}),
    });
  }
  return members;
}

function sanitizeInvitations(input: unknown, keptIds: Set<string>): SpaceInvitation[] {
  const seen = new Set<string>();
  const invitations: SpaceInvitation[] = [];
  for (const raw of Array.isArray(input) ? input : []) {
    if (!validInvitation(raw) || !keptIds.has(raw.spaceId) || seen.has(raw.id)) continue;
    seen.add(raw.id);
    invitations.push({
      id: raw.id, spaceId: raw.spaceId, role: raw.role, tokenHash: raw.tokenHash, createdBy: raw.createdBy,
      createdAt: raw.createdAt, expiresAt: raw.expiresAt,
      ...(raw.acceptedBy !== undefined ? { acceptedBy: raw.acceptedBy } : {}),
      ...(raw.acceptedAt !== undefined ? { acceptedAt: raw.acceptedAt } : {}),
      ...(raw.revokedAt !== undefined ? { revokedAt: raw.revokedAt } : {}),
    });
  }
  return invitations;
}

function sanitizeComments(input: unknown, keptIds: Set<string>): SpaceComment[] {
  const seen = new Set<string>();
  const comments: SpaceComment[] = [];
  for (const raw of Array.isArray(input) ? input : []) {
    if (!validComment(raw) || !keptIds.has(raw.spaceId) || seen.has(raw.id)) continue;
    seen.add(raw.id);
    comments.push({
      id: raw.id, spaceId: raw.spaceId, threadId: raw.threadId, authorId: raw.authorId, body: raw.body, createdAt: raw.createdAt,
      ...(raw.parentId !== undefined ? { parentId: raw.parentId } : {}),
      ...(raw.target !== undefined ? { target: raw.target.trim().slice(0, 200) } : {}),
      ...(raw.updatedAt !== undefined ? { updatedAt: raw.updatedAt } : {}),
      ...(raw.resolved !== undefined ? { resolved: raw.resolved } : {}),
      ...(raw.resolvedBy !== undefined ? { resolvedBy: raw.resolvedBy } : {}),
      ...(raw.resolvedAt !== undefined ? { resolvedAt: raw.resolvedAt } : {}),
    });
  }
  return comments;
}

function sanitizeActivity(input: unknown, keptIds: Set<string>): SpaceActivity[] {
  const seen = new Set<string>();
  const activity: SpaceActivity[] = [];
  for (const raw of Array.isArray(input) ? input : []) {
    if (!validActivity(raw) || !keptIds.has(raw.spaceId) || seen.has(raw.id)) continue;
    seen.add(raw.id);
    activity.push({
      id: raw.id, spaceId: raw.spaceId, actorId: raw.actorId, action: raw.action, at: raw.at, details: redactSpaceDetails(raw.details),
    });
  }
  return activity.slice(-SHARED_SPACE_MAX_ACTIVITY);
}

/** Drops malformed rows, orphan records and ownerless spaces, redacts activity and keeps at most one owner per space. */
export function sanitizeSharedSpaceState(input: unknown): SharedSpaceState {
  if (!isRecord(input) || (input.version !== undefined && input.version !== 1)) return emptySharedSpaceState();
  const parsedSpaces = sanitizeSpaces(input.spaces);
  const parsedMembers = sanitizeMembers(input.members, new Set(parsedSpaces.map((space) => space.id)));
  const ownedIds = new Set(parsedMembers.filter((member) => member.role === 'owner').map((member) => member.spaceId));
  const keptSpaces = parsedSpaces.filter((space) => ownedIds.has(space.id));
  const keptIds = new Set(keptSpaces.map((space) => space.id));
  return {
    spaces: keptSpaces,
    members: parsedMembers.filter((member) => keptIds.has(member.spaceId)),
    invitations: sanitizeInvitations(input.invitations, keptIds),
    comments: sanitizeComments(input.comments, keptIds),
    activity: sanitizeActivity(input.activity, keptIds),
  };
}

/** Parses stored JSON safely. Bad JSON, wrong versions and malformed rows never throw. */
export function parseSharedSpaceState(raw: unknown): SharedSpaceState {
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    const source = isRecord(parsed) && isRecord(parsed.state) ? parsed.state : parsed;
    return sanitizeSharedSpaceState(source);
  } catch { return emptySharedSpaceState(); }
}

/** AsyncStorage-compatible persistence. Saving never writes plaintext invitation tokens or redaction mistakes. */
export function createSharedSpaceStorage(
  storage: SharedSpaceKeyValueStorage = AsyncStorage,
  key = SHARED_SPACE_STORAGE_KEY,
): SharedSpaceStorage {
  return {
    async load() {
      try {
        const raw = await storage.getItem(key);
        return raw ? parseSharedSpaceState(raw) : emptySharedSpaceState();
      } catch { return emptySharedSpaceState(); }
    },
    async save(state) {
      const safe = sanitizeSharedSpaceState(state);
      await storage.setItem(key, JSON.stringify({ version: 1, ...safe }));
    },
  };
}

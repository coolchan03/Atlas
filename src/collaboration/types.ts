/** Shared-space model: local-first spaces, members, invitations, comments and activity. */

export type SpaceRole = 'owner' | 'admin' | 'editor' | 'commenter' | 'viewer';
export type SpaceAction = 'read' | 'write' | 'comment' | 'resolveComment' | 'invite' | 'manageMembers' | 'deleteSpace' | 'export' | 'admin' | 'sync';
export type SpaceKind = 'space' | 'project';

export interface SharedSpace {
  id: string;
  name: string;
  description?: string;
  kind: SpaceKind;
  createdBy: string;
  createdAt: number;
  updatedAt: number;
  retentionDays?: number | null;
  requireApprovalForExternalSend?: boolean;
}

export interface SpaceMember {
  spaceId: string;
  userId: string;
  displayName?: string;
  role: SpaceRole;
  joinedAt: number;
  updatedAt: number;
}

export interface SpaceInvitation {
  id: string;
  spaceId: string;
  role: SpaceRole;
  /** SHA-256 of the one-time token. The plaintext token is returned once and never stored. */
  tokenHash: string;
  createdBy: string;
  createdAt: number;
  expiresAt: number;
  acceptedBy?: string | null;
  acceptedAt?: number | null;
  revokedAt?: number | null;
}

export interface SpaceComment {
  id: string;
  spaceId: string;
  threadId: string;
  parentId?: string | null;
  authorId: string;
  body: string;
  target?: string;
  createdAt: number;
  updatedAt?: number;
  resolved?: boolean;
  resolvedBy?: string;
  resolvedAt?: number;
}

export interface SpaceActivity {
  id: string;
  spaceId: string;
  actorId: string;
  action: string;
  at: number;
  details: string;
}

export interface SharedSpaceState {
  spaces: SharedSpace[];
  members: SpaceMember[];
  invitations: SpaceInvitation[];
  comments: SpaceComment[];
  activity: SpaceActivity[];
}

/** Sync/export payload. Invitation token hashes stay local, so tokens cannot leave the device. */
export interface SpaceSnapshot {
  version: 1;
  exportedAt: string;
  spaces: SharedSpace[];
  members: SpaceMember[];
  comments: SpaceComment[];
  activity: SpaceActivity[];
}

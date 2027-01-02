import type { SpaceAction, SpaceRole } from './types';

/** Every permission is declared once in this matrix and checked by the shared-space service. */
export const SPACE_ROLES: readonly SpaceRole[] = ['owner', 'admin', 'editor', 'commenter', 'viewer'];
export const SPACE_ACTIONS: readonly SpaceAction[] = [
  'read', 'write', 'comment', 'resolveComment', 'invite', 'manageMembers', 'deleteSpace', 'export', 'admin', 'sync',
];

const PERMISSIONS: Record<SpaceRole, readonly SpaceAction[]> = {
  owner: SPACE_ACTIONS,
  admin: ['read', 'write', 'comment', 'resolveComment', 'invite', 'manageMembers', 'export', 'admin', 'sync'],
  editor: ['read', 'write', 'comment', 'resolveComment'],
  commenter: ['read', 'comment'],
  viewer: ['read'],
};

const ROLE_RANK: Record<SpaceRole, number> = { viewer: 1, commenter: 2, editor: 3, admin: 4, owner: 5 };

export class PermissionError extends Error {
  action: SpaceAction;
  constructor(action: SpaceAction, message: string) {
    super(message);
    this.name = 'PermissionError';
    this.action = action;
  }
}

export function isSpaceRole(value: unknown): value is SpaceRole {
  return typeof value === 'string' && (SPACE_ROLES as readonly string[]).includes(value);
}

export function isSpaceAction(value: unknown): value is SpaceAction {
  return typeof value === 'string' && (SPACE_ACTIONS as readonly string[]).includes(value);
}

export function can(role: SpaceRole, action: SpaceAction): boolean {
  return PERMISSIONS[role]?.includes(action) === true;
}

export function allowedActions(role: SpaceRole): SpaceAction[] {
  return [...PERMISSIONS[role]];
}

export function rolesWithPermission(action: SpaceAction): SpaceRole[] {
  return SPACE_ROLES.filter((role) => can(role, action));
}

export function roleRank(role: SpaceRole): number {
  return ROLE_RANK[role];
}

export function assertCan(role: SpaceRole, action: SpaceAction, hint?: string): void {
  if (!can(role, action)) {
    throw new PermissionError(action, hint ?? `Your role (${role}) cannot ${action} in this shared space.`);
  }
}

import {
  PermissionError, SPACE_ACTIONS, SPACE_ROLES, allowedActions, assertCan, can, isSpaceAction, isSpaceRole,
  roleRank, rolesWithPermission,
} from '../../../src/collaboration/permissions';

it('has one explicit permission matrix for every role and action', () => {
  expect(SPACE_ROLES).toEqual(['owner', 'admin', 'editor', 'commenter', 'viewer']);
  expect(SPACE_ACTIONS).toEqual(['read', 'write', 'comment', 'resolveComment', 'invite', 'manageMembers', 'deleteSpace', 'export', 'admin', 'sync']);
  expect(allowedActions('owner')).toEqual(SPACE_ACTIONS);
  expect(allowedActions('admin')).toEqual(['read', 'write', 'comment', 'resolveComment', 'invite', 'manageMembers', 'export', 'admin', 'sync']);
  expect(allowedActions('editor')).toEqual(['read', 'write', 'comment', 'resolveComment']);
  expect(allowedActions('commenter')).toEqual(['read', 'comment']);
  expect(allowedActions('viewer')).toEqual(['read']);
});

it('checks each action without accidental grants', () => {
  expect(can('owner', 'deleteSpace')).toBe(true);
  expect(can('admin', 'deleteSpace')).toBe(false);
  expect(can('admin', 'manageMembers')).toBe(true);
  expect(can('editor', 'manageMembers')).toBe(false);
  expect(can('commenter', 'comment')).toBe(true);
  expect(can('commenter', 'write')).toBe(false);
  expect(can('viewer', 'comment')).toBe(false);
  expect(can('viewer', 'read')).toBe(true);
  expect(rolesWithPermission('deleteSpace')).toEqual(['owner']);
  expect(rolesWithPermission('write')).toEqual(['owner', 'admin', 'editor']);
  expect(rolesWithPermission('comment')).toEqual(['owner', 'admin', 'editor', 'commenter']);
});

it('throws a typed permission error and validates role/action values', () => {
  expect(() => assertCan('viewer', 'write')).toThrow(PermissionError);
  expect(() => assertCan('admin', 'deleteSpace', 'Only the owner can delete.')).toThrow('Only the owner can delete.');
  expect(() => assertCan('editor', 'write')).not.toThrow();
  expect(roleRank('viewer')).toBeLessThan(roleRank('commenter'));
  expect(roleRank('editor')).toBeLessThan(roleRank('admin'));
  expect(roleRank('admin')).toBeLessThan(roleRank('owner'));
  expect(isSpaceRole('owner')).toBe(true);
  expect(isSpaceRole('guest')).toBe(false);
  expect(isSpaceAction('read')).toBe(true);
  expect(isSpaceAction('deleteEverything')).toBe(false);
});

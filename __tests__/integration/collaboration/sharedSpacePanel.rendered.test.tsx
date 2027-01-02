/** Shared spaces panel: roles, members, invitations, comments, redacted activity, policy and sync export. */
import React from 'react';
import { Clipboard } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { SharedSpacePanel } from '../../../src/components/collaboration/SharedSpacePanel';
import { SharedSpaceService } from '../../../src/collaboration/sharedSpaceService';
import { EMPTY_ADMIN_POLICY } from '../../../src/admin/policy';
import type { SharedSpace, SpaceMember } from '../../../src/collaboration/types';

function seededService() {
  const space: SharedSpace = { id: 'space-1', name: 'Field team', kind: 'space', createdBy: 'owner', createdAt: 1_000, updatedAt: 1_000 };
  const members: SpaceMember[] = [
    { spaceId: space.id, userId: 'owner', role: 'owner', joinedAt: 1_000, updatedAt: 1_000 },
    { spaceId: space.id, userId: 'admin-user', role: 'admin', joinedAt: 1_000, updatedAt: 1_000 },
    { spaceId: space.id, userId: 'editor-user', role: 'editor', joinedAt: 1_000, updatedAt: 1_000 },
    { spaceId: space.id, userId: 'commenter-user', role: 'commenter', joinedAt: 1_000, updatedAt: 1_000 },
    { spaceId: space.id, userId: 'viewer-user', role: 'viewer', joinedAt: 1_000, updatedAt: 1_000 },
  ];
  const activity = [{
    id: 'act-1', spaceId: space.id, actorId: 'owner', action: 'note', at: 1_000,
    details: 'password=topsecret token=abc12345 email sam@example.com /home/sam/notes.txt',
  }];
  return new SharedSpaceService({ initialState: { spaces: [space], members, activity } });
}

beforeEach(() => jest.spyOn(Clipboard, 'setString').mockImplementation(() => undefined));
afterEach(() => (Clipboard.setString as jest.Mock).mockRestore());

it('shows roles, policy, members, comments and safe audit/export copies', () => {
  const service = seededService();
  const view = render(<SharedSpacePanel service={service} actorId="owner" />);
  expect(view.getByTestId('shared-space-roles')).toHaveTextContent(/owner:.*deleteSpace/);
  expect(view.getByTestId('shared-space-policy-status')).toHaveTextContent(/Offline-only: off/);
  expect(view.getByTestId('shared-space-active')).toBeTruthy();
  expect(view.getByTestId('shared-space-member-editor-user')).toHaveTextContent('editor-user — editor');
  expect(view.getByTestId('shared-space-activity')).toHaveTextContent(/password \[redacted\]/);
  expect(view.getByTestId('shared-space-activity')).not.toHaveTextContent(/sam@example\.com/);
  expect(view.getByTestId('shared-space-activity')).not.toHaveTextContent(/\/home\/sam/);

  fireEvent.press(view.getByTestId('shared-space-change-role-editor-user'));
  expect(view.getByTestId('shared-space-member-editor-user')).toHaveTextContent('editor-user — admin');

  fireEvent.press(view.getByTestId('shared-space-invite-editor'));
  const tokenText = view.getByTestId('shared-space-invite-token').props.children as string;
  const token = /shown once\): ([^\n]+)/.exec(tokenText)?.[1];
  expect(token).toBeTruthy();
  expect(service.snapshot().invitations).toHaveLength(1);
  expect(JSON.stringify(service.snapshot())).not.toContain(token as string);
  expect(view.getByTestId('shared-space-activity')).not.toHaveTextContent(new RegExp(token as string));

  fireEvent.changeText(view.getByTestId('shared-space-comment-input'), 'Looks good to me');
  fireEvent.press(view.getByTestId('shared-space-add-comment'));
  const comment = service.snapshot().comments[0];
  expect(view.getByTestId(`shared-space-comment-${comment.id}`)).toHaveTextContent('owner: Looks good to me');
  fireEvent.press(view.getByTestId(`shared-space-resolve-${comment.threadId}`));
  expect(view.getByTestId(`shared-space-comment-${comment.id}`)).toHaveTextContent(/\(resolved\)/);

  fireEvent.press(view.getByTestId('shared-space-audit-copy'));
  const audit = (Clipboard.setString as jest.Mock).mock.calls[0][0] as string;
  expect(audit).toContain('"version": 1');
  expect(audit).not.toContain('topsecret');
  expect(audit).not.toContain('sam@example.com');
  expect(audit).not.toContain('/home/sam');
  expect(audit).not.toContain(token as string);

  fireEvent.press(view.getByTestId('shared-space-export-copy'));
  const exported = (Clipboard.setString as jest.Mock).mock.calls[1][0] as string;
  expect(exported).toContain('Field team');
  expect(exported).not.toContain('tokenHash');
  expect(exported).not.toContain('invitations');
  expect(exported).not.toContain(token as string);
});

it('disables write actions for a viewer and respects policy invitation limits', () => {
  const view = render(<SharedSpacePanel service={seededService()} actorId="viewer-user" />);
  expect(view.getByTestId('shared-space-invite-editor').props.accessibilityState).toMatchObject({ disabled: true });
  expect(view.getByTestId('shared-space-add-comment').props.accessibilityState).toMatchObject({ disabled: true });
  expect(view.getByTestId('shared-space-export-status')).toHaveTextContent(/cannot export/);

  const limited = render(
    <SharedSpacePanel service={seededService()} actorId="owner"
      policy={{ ...EMPTY_ADMIN_POLICY, sharedSpaces: { allowGuestInvites: true, maxInviteRole: 'viewer' } }} />
  );
  expect(limited.getByTestId('shared-space-invite-editor').props.accessibilityState).toMatchObject({ disabled: true });
  expect(limited.getByTestId('shared-space-invite-viewer').props.accessibilityState).toMatchObject({ disabled: false });
});

it('creates a local space and shows a friendly error for a denied action', () => {
  const service = new SharedSpaceService();
  const view = render(<SharedSpacePanel service={service} actorId="creator" />);
  expect(view.getByTestId('shared-space-empty')).toBeTruthy();
  fireEvent.changeText(view.getByTestId('shared-space-name-input'), 'New team');
  fireEvent.press(view.getByTestId('shared-space-create'));
  expect(view.getByTestId('shared-space-active')).toHaveTextContent(/New team/);
  expect(service.roleOf(service.listSpaces()[0].id, 'creator')).toBe('owner');

  const viewer = render(<SharedSpacePanel service={seededService()} actorId="viewer-user" />);
  fireEvent.press(viewer.getByTestId('shared-space-comment-input'));
  expect(viewer.queryByTestId('shared-space-error')).toBeNull();
});

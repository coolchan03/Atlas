/**
 * NBUG-01: the Chats header keeps a visible New chat action on phones and wide windows.
 * The phone keeps New chat and Search beside a More sheet that still offers coding, private and archive chats.
 */
import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';

jest.mock('../../../src/components/AppSheet', () => ({
  AppSheet: ({ visible, children }: { visible: boolean; children: React.ReactNode }) => (visible ? children : null),
}));

import { ChatsTopBar } from '../../../src/screens/ChatsTopBar';

function props(phone: boolean) {
  return {
    phone, showArchived: false, vaultOpen: false, hideLocked: false, searchOpen: false,
    onCloseVault: jest.fn(), onOpenVaultPrompt: jest.fn(), onToggleSearch: jest.fn(),
    onNewChat: jest.fn(), onNewCoding: jest.fn(), onNewPrivate: jest.fn(), onToggleArchived: jest.fn(),
  };
}

describe('ChatsTopBar New chat actions (NBUG-01)', () => {
  it('shows a visible New chat button in the phone header and runs it', () => {
    const p = props(true);
    const view = render(<ChatsTopBar {...p} />);
    const action = view.getByTestId('chats-new-chat-header');
    expect(action.props.accessibilityLabel).toBe('New chat');
    fireEvent.press(action);
    expect(p.onNewChat).toHaveBeenCalledTimes(1);
    expect(view.getByLabelText('Search chats')).toBeTruthy();
    expect(view.getByTestId('chats-more-actions')).toBeTruthy();
  });

  it('keeps coding, private and archive actions in the phone More sheet', () => {
    const p = props(true);
    const view = render(<ChatsTopBar {...p} />);
    expect(view.queryByTestId('new-coding-chat')).toBeNull();
    fireEvent.press(view.getByTestId('chats-more-actions'));
    fireEvent.press(view.getByTestId('phone-action-new-coding'));
    fireEvent.press(view.getByTestId('chats-more-actions'));
    fireEvent.press(view.getByTestId('phone-action-new-private'));
    fireEvent.press(view.getByTestId('chats-more-actions'));
    fireEvent.press(view.getByTestId('phone-action-archive'));
    expect(p.onNewCoding).toHaveBeenCalledTimes(1);
    expect(p.onNewPrivate).toHaveBeenCalledTimes(1);
    expect(p.onToggleArchived).toHaveBeenCalledTimes(1);
  });

  it('shows New chat and the direct secondary actions on a wide window', () => {
    const p = props(false);
    const view = render(<ChatsTopBar {...p} />);
    expect(view.getByTestId('chats-new-chat-header')).toBeTruthy();
    expect(view.getByTestId('new-coding-chat')).toBeTruthy();
    expect(view.getByTestId('new-private-chat')).toBeTruthy();
    fireEvent.press(view.getByTestId('chats-new-chat-header'));
    expect(p.onNewChat).toHaveBeenCalledTimes(1);
  });
});

describe('ChatsTopBar title long press', () => {
  it('wide title is a labelled button with a screen reader long-press action', () => {
    const p = props(false);
    const view = render(<ChatsTopBar {...p} />);
    const title = view.getByRole('button', { name: 'Chats' });
    expect(title.props.accessibilityHint).toBe('Opens or closes locked chats');

    fireEvent(title, 'accessibilityAction', { nativeEvent: { actionName: 'longpress' } });
    expect(p.onOpenVaultPrompt).toHaveBeenCalledTimes(1);

    fireEvent(title, 'longPress');
    expect(p.onOpenVaultPrompt).toHaveBeenCalledTimes(2);
  });

  it('phone title forwards the same hint and can close an open vault', () => {
    const p = { ...props(true), vaultOpen: true, hideLocked: true };
    const view = render(<ChatsTopBar {...p} />);
    const title = view.getByRole('button', { name: 'Chats + vault' });
    expect(title.props.accessibilityHint).toBe('Opens or closes locked chats');

    fireEvent(title, 'accessibilityAction', { nativeEvent: { actionName: 'longpress' } });
    expect(p.onCloseVault).toHaveBeenCalledTimes(1);
  });
});

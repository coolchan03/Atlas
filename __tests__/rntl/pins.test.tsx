import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { ActionMenuSheet } from '../../src/components/ChatMessage/components/ActionMenuSheet';
import { PinsScreen } from '../../src/pins/PinsScreen';
import { usePins } from '../../src/pins/store';
import { useChatStore } from '../../src/stores/chatStore';

jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }) }));

const sheetProps = { visible: true, onClose: jest.fn(), isUser: false, canEdit: false, canRetry: false, canGenerateImage: false, canSpeak: false, styles: {},
  onCopy: jest.fn(), onEdit: jest.fn(), onRetry: jest.fn(), onGenerateImage: jest.fn(), onSpeak: jest.fn() };

it('the message menu offers Pin and Make slides, and a pinned message shows on the Pinned page until unpinned', () => {
  usePins.setState({ pins: [] });
  const onPin = jest.fn(); const onSlides = jest.fn();
  const menu = render(<ActionMenuSheet {...sheetProps} extras={{ pinned: false, onPin, onSlides }} />);
  fireEvent.press(menu.getByTestId('action-more-toggle'));
  fireEvent.press(menu.getByTestId('action-pin'));
  fireEvent.press(menu.getByTestId('action-slides'));
  expect(onPin).toHaveBeenCalled();
  expect(onSlides).toHaveBeenCalled();
  menu.unmount();

  const chat = useChatStore.getState().createConversation('m', 'Budget chat');
  const message = useChatStore.getState().addMessage(chat, { role: 'assistant', content: 'A plan worth keeping' });
  usePins.getState().add({ id: message.id, text: 'A plan worth keeping', role: 'assistant', conversationId: chat, conversationTitle: 'Budget chat' });
  const page = render(<PinsScreen />);
  expect(page.getByText('Budget chat', { exact: false })).toBeTruthy();
  expect(page.getByText('A plan worth keeping')).toBeTruthy();
  fireEvent.press(page.getByTestId(`pin-remove-${message.id}`));
  expect(usePins.getState().pins).toHaveLength(0);
  expect(page.getByTestId('pins-empty')).toBeTruthy();
});

it('blocks new private pins and hides legacy copies without deleting them', () => {
  usePins.setState({ pins: [] });
  const chat = useChatStore.getState().createConversation('m', 'Private title', undefined, true);
  const message = useChatStore.getState().addMessage(chat, { role: 'assistant', content: 'Private text' });
  const pin = { id: message.id, text: message.content, role: message.role, conversationId: chat, conversationTitle: 'Private title' };
  expect(() => usePins.getState().add(pin)).toThrow(/ordinary, saved chats/);
  usePins.setState({ pins: [{ ...pin, pinnedAt: 1 }] });
  const page = render(<PinsScreen />);
  expect(page.queryByText('Private text')).toBeNull();
  expect(page.queryByText('Private title', { exact: false })).toBeNull();
  expect(page.getByTestId(`pin-hidden-${message.id}`)).toBeTruthy();
  expect(usePins.getState().pins).toHaveLength(1);
  fireEvent.press(page.getByTestId(`pin-remove-${message.id}`));
  expect(usePins.getState().pins).toHaveLength(0);
});

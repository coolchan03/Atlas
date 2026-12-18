/**
 * On the chats list, the person picks several chats and archives them in one step.
 */
import React from 'react';
import { render, fireEvent, screen } from '@testing-library/react-native';
import { ChatsListScreen } from '../../../src/screens/ChatsListScreen';
import { useChatStore } from '../../../src/stores/chatStore';
import { resetStores } from '../../utils/testHelpers';
import { createConversation } from '../../utils/factories';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), setOptions: jest.fn(), addListener: jest.fn(() => jest.fn()) }),
  useRoute: () => ({ params: {} }),
  useFocusEffect: jest.fn(),
  useIsFocused: () => true,
}));
jest.mock('../../../src/hooks/useFocusTrigger', () => ({ useFocusTrigger: () => 0 }));

beforeEach(() => resetStores());

it('selects two chats and archives both in one step', () => {
  useChatStore.setState({ conversations: [
    createConversation({ id: 'c1', title: 'First chat' }),
    createConversation({ id: 'c2', title: 'Second chat' }),
    createConversation({ id: 'c3', title: 'Third chat' }),
  ] as any });
  render(<ChatsListScreen />);
  fireEvent.press(screen.getByTestId('chats-select'));
  fireEvent.press(screen.getByTestId('conversation-item-0'));
  fireEvent.press(screen.getByTestId('conversation-item-1'));
  expect(screen.getByText('2 selected')).toBeTruthy();
  fireEvent.press(screen.getByTestId('bulk-archive'));
  const byId = Object.fromEntries(useChatStore.getState().conversations.map((c) => [c.id, c]));
  expect(byId.c1.isArchived).toBe(true);
  expect(byId.c2.isArchived).toBe(true);
  expect(byId.c3.isArchived).toBeFalsy();
});

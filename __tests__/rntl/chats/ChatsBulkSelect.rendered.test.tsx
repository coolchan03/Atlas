/**
 * On the chats list, select mode starts only from a long press, on a chat or a project folder, and the bulk actions
 * reach the picked chats and every chat inside the picked folders.
 */
import React from 'react';
import { render, fireEvent, screen } from '@testing-library/react-native';
import { ChatsListScreen } from '../../../src/screens/ChatsListScreen';
import { useChatStore } from '../../../src/stores/chatStore';
import { useProjectStore } from '../../../src/stores/projectStore';
import { resetStores } from '../../utils/testHelpers';
import { createConversation, createProject } from '../../utils/factories';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), setOptions: jest.fn(), addListener: jest.fn(() => jest.fn()) }),
  useRoute: () => ({ params: {} }),
  useFocusEffect: jest.fn(),
  useIsFocused: () => true,
}));
jest.mock('../../../src/hooks/useFocusTrigger', () => ({ useFocusTrigger: () => 0 }));

beforeEach(() => resetStores());

it('has no select button; a long press starts selecting and archives the picked chats', () => {
  useChatStore.setState({ conversations: [
    createConversation({ id: 'c1', title: 'First chat' }),
    createConversation({ id: 'c2', title: 'Second chat' }),
    createConversation({ id: 'c3', title: 'Third chat' }),
  ] as any });
  render(<ChatsListScreen />);
  expect(screen.queryByTestId('chats-select')).toBeNull();
  fireEvent(screen.getByTestId('conversation-item-0'), 'longPress');
  fireEvent.press(screen.getByTestId('conversation-item-1'));
  expect(screen.getByText('2 selected')).toBeTruthy();
  fireEvent.press(screen.getByTestId('bulk-archive'));
  const byId = Object.fromEntries(useChatStore.getState().conversations.map((c) => [c.id, c]));
  expect(byId.c1.isArchived).toBe(true);
  expect(byId.c2.isArchived).toBe(true);
  expect(byId.c3.isArchived).toBeFalsy();
});

it('a long press on a project folder selects it, and archive reaches every chat in it', () => {
  useProjectStore.setState({ projects: [createProject({ id: 'p1', name: 'App' })] as any });
  useChatStore.setState({ conversations: [
    createConversation({ id: 'c1', title: 'In folder one', projectId: 'p1' }),
    createConversation({ id: 'c2', title: 'In folder two', projectId: 'p1' }),
    createConversation({ id: 'c3', title: 'Loose chat' }),
  ] as any });
  render(<ChatsListScreen />);
  // A plain press on the folder still opens it; only a long press selects it.
  fireEvent(screen.getByTestId('project-chat-folder-p1'), 'longPress');
  expect(screen.getByText('1 selected')).toBeTruthy();
  expect(screen.getByTestId('project-chat-folder-check-p1')).toBeTruthy();
  fireEvent.press(screen.getByTestId('bulk-archive'));
  const byId = Object.fromEntries(useChatStore.getState().conversations.map((c) => [c.id, c]));
  expect(byId.c1.isArchived).toBe(true);
  expect(byId.c2.isArchived).toBe(true);
  expect(byId.c3.isArchived).toBeFalsy();
});

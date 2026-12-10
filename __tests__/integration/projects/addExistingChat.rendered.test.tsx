/** A project's chat list can take an existing chat: the sheet offers chats that are not in this project yet, and tapping one files it here. Real stores and screen. */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), setOptions: jest.fn(), addListener: jest.fn(() => jest.fn()) }),
  useRoute: () => ({ params: { projectId: 'proj-a' } }),
  useFocusEffect: jest.fn(),
  useIsFocused: () => true,
}));

it('offers chats that are not in this project, files the one picked, and never offers a private chat', () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { useProjectStore } = require('../../../src/stores/projectStore');
  const { useChatStore } = require('../../../src/stores/chatStore');
  const { ProjectChatsScreen } = require('../../../src/screens/ProjectChatsScreen');

  useProjectStore.setState({ projects: [
    { id: 'proj-a', name: 'Taxes', description: '', systemPrompt: '', createdAt: '', updatedAt: '' },
    { id: 'proj-b', name: 'Cooking', description: '', systemPrompt: '', createdAt: '', updatedAt: '' },
  ] as any });
  const chat = (id: string, title: string, extra: Record<string, unknown> = {}) =>
    ({ id, title, messages: [], createdAt: '2026-01-01', updatedAt: '2026-01-01', modelId: 'm', ...extra });
  useChatStore.setState({ conversations: [
    chat('in-a', 'Already here', { projectId: 'proj-a' }),
    chat('loose', 'Loose chat'),
    chat('in-b', 'Cookies', { projectId: 'proj-b' }),
    chat('private', 'Secret', { isPrivate: true }),
  ] as any });

  const view = rtl.render(React.createElement(ProjectChatsScreen));
  rtl.fireEvent.press(view.getByTestId('add-existing-chat'));
  expect(view.getByTestId('add-chat-loose')).toBeTruthy();
  expect(view.getByTestId('add-chat-in-b')).toBeTruthy();
  expect(view.queryByTestId('add-chat-in-a')).toBeNull();
  expect(view.queryByTestId('add-chat-private')).toBeNull();

  rtl.fireEvent.press(view.getByTestId('add-chat-in-b'));
  expect(useChatStore.getState().conversations.find((c: { id: string }) => c.id === 'in-b')?.projectId).toBe('proj-a');
});

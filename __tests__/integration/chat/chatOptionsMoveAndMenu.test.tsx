/**
 * Chat options: the right-click menu exposes Rename, Pin, Export, Move to project and Delete.
 * Move to project picks a project and can remove a chat from its current project; private chats cannot move.
 */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

it('shows the five right-click actions and moves a chat into and out of a project', async () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { View, Text, TouchableOpacity } = require('react-native');
  const { useChatOptions } = require('../../../src/components/ChatOptions');
  const { useChatStore } = require('../../../src/stores/chatStore');
  const { useProjectStore } = require('../../../src/stores/projectStore');

  const chat = {
    id: 'c1', title: 'Trip notes', createdAt: '', updatedAt: '', modelId: 'm',
    messages: [{ id: '1', role: 'user', content: 'Plan Madrid', timestamp: 1 }],
  };
  const projectChat = { ...chat, id: 'c2', title: 'In project', projectId: 'p1' };
  const privateChat = { ...chat, id: 'c3', title: 'Private', isPrivate: true };
  useProjectStore.setState({ projects: [{ id: 'p1', name: 'Holiday' }, { id: 'p2', name: 'Work' }] as any });
  useChatStore.setState({ conversations: [chat, projectChat, privateChat] as any });

  const Host = ({ conversation }: any) => {
    const opts = useChatOptions();
    const items = opts.contextMenuItems(conversation);
    return React.createElement(React.Fragment, null,
      React.createElement(View, null,
        React.createElement(TouchableOpacity, { testID: 'open-sheet', onPress: () => opts.open(conversation) }, React.createElement(Text, null, 'Open menu')),
        ...items.map((item: any, index: number) => React.createElement(TouchableOpacity, { key: item.label, testID: `ctx-${index}`, accessibilityLabel: item.label, onPress: item.onPress }, React.createElement(Text, null, item.label))),
      ),
      opts.element,
    );
  };

  const view = rtl.render(React.createElement(Host, { conversation: chat }));
  const labels = view.getAllByTestId(/^ctx-\d+$/).map((node: any) => node.props.accessibilityLabel);
  expect(labels).toEqual(['Rename', 'Pin to top', 'Export as Markdown', 'Move to project', 'Delete']);

  // Right-click menu: Move to project opens the picker and updates the chat.
  rtl.fireEvent.press(view.getByTestId('ctx-3'));
  expect(view.getByText('Move chat to project')).toBeTruthy();
  expect(view.getByText('Holiday')).toBeTruthy();
  rtl.fireEvent.press(await view.findByTestId('chat-move-project-p2'));
  expect(useChatStore.getState().conversations.find((c: any) => c.id === 'c1')?.projectId).toBe('p2');

  // Pin to top works from the context menu too.
  rtl.fireEvent.press(view.getByTestId('ctx-1'));
  expect(useChatStore.getState().conversations.find((c: any) => c.id === 'c1')?.isPinned).toBe(true);

  // A chat already in a project gets the remove option in the picker.
  const inProject = rtl.render(React.createElement(Host, { conversation: projectChat }));
  rtl.fireEvent.press(inProject.getByTestId('ctx-3'));
  rtl.fireEvent.press(await inProject.findByTestId('chat-move-project-none'));
  expect(useChatStore.getState().conversations.find((c: any) => c.id === 'c2')?.projectId).toBeUndefined();
  inProject.unmount();

  // Private chats hide Move to project in both the context menu and the sheet.
  const priv = rtl.render(React.createElement(Host, { conversation: privateChat }));
  const privateLabels = priv.getAllByTestId(/^ctx-\d+$/).map((node: any) => node.props.accessibilityLabel);
  expect(privateLabels).not.toContain('Move to project');
  rtl.fireEvent.press(priv.getByTestId('open-sheet'));
  expect(priv.getByText('Chat options')).toBeTruthy();
  expect(priv.queryByTestId('chat-option-move-to-project')).toBeNull();
  priv.unmount();
  view.unmount();
});

it('keeps a protected chat PIN when moving it out of a project', () => {
  installNativeBoundary({ fs: true });
  const { useChatStore } = require('../../../src/stores/chatStore');
  const { useProjectStore } = require('../../../src/stores/projectStore');
  useProjectStore.setState({ projects: [{ id: 'p1', name: 'Field notes' }] as any });
  useChatStore.setState({
    conversations: [{
      id: 'protected-chat', title: 'Sealed notes', projectId: 'p1', pinVerifier: 'chat-hash',
      messages: [], createdAt: '', updatedAt: '', modelId: 'm',
    }] as any,
  });
  useChatStore.getState().setConversationProject('protected-chat', null);
  const moved = useChatStore.getState().conversations.find((c: any) => c.id === 'protected-chat');
  expect(moved?.projectId).toBeUndefined();
  expect(moved?.pinVerifier).toBe('chat-hash');
});

it('keeps the closed Move to project dialog safe when no project list is available', () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { ChatMoveProjectModal } = require('../../../src/chats/ChatMoveProjectModal');
  const view = rtl.render(React.createElement(ChatMoveProjectModal, {
    chat: null,
    projects: undefined,
    onSelect: () => undefined,
    onClose: () => undefined,
  }));
  expect(view.queryByTestId('chat-move-dialog')).toBeNull();
  view.unmount();
});

it('keeps the sheet Move to project action reachable for ordinary chats', async () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { View, Text, TouchableOpacity } = require('react-native');
  const { useChatOptions } = require('../../../src/components/ChatOptions');
  const { useChatStore } = require('../../../src/stores/chatStore');
  const { useProjectStore } = require('../../../src/stores/projectStore');

  const chat = {
    id: 'c4', title: 'Sheet chat', createdAt: '', updatedAt: '', modelId: 'm',
    messages: [{ id: '1', role: 'user', content: 'Hello', timestamp: 1 }],
  };
  useProjectStore.setState({ projects: [{ id: 'p3', name: 'Garden' }] as any });
  useChatStore.setState({ conversations: [chat] as any });

  const Host = () => {
    const opts = useChatOptions();
    return React.createElement(React.Fragment, null,
      React.createElement(View, null, React.createElement(TouchableOpacity, { testID: 'open-sheet', onPress: () => opts.open(chat) }, React.createElement(Text, null, 'Open menu'))),
      opts.element,
    );
  };
  const view = rtl.render(React.createElement(Host));
  rtl.fireEvent.press(view.getByTestId('open-sheet'));
  expect(view.getByTestId('chat-option-rename')).toBeTruthy();
  expect(view.getByTestId('chat-option-pin-to-top')).toBeTruthy();
  expect(view.getByTestId('chat-option-move-to-project')).toBeTruthy();
  rtl.fireEvent.press(view.getByTestId('chat-option-move-to-project'));
  expect(await view.findByTestId('chat-move-dialog')).toBeTruthy();
  expect(view.getByTestId('chat-move-project-p3')).toBeTruthy();
  rtl.fireEvent.press(view.getByTestId('chat-move-cancel'));
  view.unmount();
});

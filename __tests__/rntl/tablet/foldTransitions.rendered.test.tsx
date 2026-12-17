/**
 * Folding, unfolding, rotating and resizing keep the open chat: the chat screen is never re-created, so its scroll position,
 * open sheets and the text being typed stay. Rendered through the real chat list and the real pane host; only the chat
 * screen is replaced by a stand-in that counts how often it is created and holds a text field.
 */
import React from 'react';
import { FlatList } from 'react-native';
import { render, fireEvent, act } from '@testing-library/react-native';
import { useChatStore } from '../../../src/stores/chatStore';
import { useWindowInfo } from '../../../src/design/windowInfo';
import { useShellPrefs } from '../../../src/design/shellPrefs';
import { resetWorkspace, useWorkspace, openBeside } from '../../../src/tablet/workspaceStore';
import type { FoldFeature } from '../../../src/design/shell';
import { resetStores } from '../../utils/testHelpers';
import { createConversation } from '../../utils/factories';

const mockNavigate = jest.fn();
let mockMounts = 0;
// Chat naming runs on a timer after a chat leaves the pane; it needs a model and would fire after the test ends.
jest.mock('../../../src/services/autoChatTitle', () => ({ nameChatsInBackground: jest.fn(() => Promise.resolve()) }));
jest.mock('@react-navigation/native', () => {
  const actual = jest.requireActual('@react-navigation/native');
  return {
    ...actual,
    useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn(), setOptions: jest.fn(), addListener: jest.fn(() => jest.fn()) }),
    useFocusEffect: jest.fn(),
    useIsFocused: () => true,
  };
});
jest.mock('../../../src/screens/ChatScreen', () => {
  const { createElement, useEffect, useState } = require('react');
  const { TextInput: Input, View } = require('react-native');
  return {
    ChatScreen: () => {
      useEffect(() => { mockMounts += 1; }, []);
      const [text, setText] = useState('');
      return createElement(View, { testID: 'embedded-chat' }, createElement(Input, { testID: 'pane-draft', value: text, onChangeText: setText }));
    },
  };
});
jest.mock('../../../src/components/CodePreviewScreen', () => {
  const { createElement } = require('react');
  const { Text } = require('react-native');
  return { CodePreviewScreen: ({ route }: any) => createElement(Text, { testID: 'beside-preview' }, route?.params?.code) };
});

import { ChatsListScreen } from '../../../src/screens/ChatsListScreen';

let width = 1280;
let height = 800;
const book = (left: number, hinge = 0): FoldFeature => ({ state: 'halfOpened', orientation: 'vertical', isSeparating: true, bounds: { left, top: 0, width: hinge, height } });
const tabletop = (top: number): FoldFeature => ({ state: 'halfOpened', orientation: 'horizontal', isSeparating: true, bounds: { left: 0, top, width, height: 0 } });

function resize(view: ReturnType<typeof render>, w: number, h: number, folds: FoldFeature[] = []) {
  width = w; height = h;
  act(() => { useWindowInfo.setState({ folds }); });
  view.rerender(<ChatsListScreen />);
}

const visible = (view: ReturnType<typeof render>, id: string): boolean => {
  const node = view.getByTestId(`chats-workspace-${id}`, { includeHiddenElements: true });
  const style = Array.isArray(node.props.style) ? Object.assign({}, ...node.props.style.filter(Boolean)) : node.props.style;
  return style?.display !== 'none';
};

describe('tablet and foldable transitions keep the open chat', () => {
  beforeEach(() => {
    resetStores();
    resetWorkspace();
    mockMounts = 0;
    width = 1280; height = 800;
    jest.clearAllMocks();
    useWindowInfo.setState({ folds: [] });
    useShellPrefs.setState({ inspectorOpen: false });
    jest.spyOn(require('react-native'), 'useWindowDimensions').mockImplementation(() => ({ width, height, scale: 2, fontScale: 1 }));
    useChatStore.setState({ conversations: [createConversation({ title: 'Trip plan' })] } as any);
  });

  it('unfolded, folded to the cover screen, rotated and unfolded again: one chat, the same draft', () => {
    const view = render(<ChatsListScreen />);
    fireEvent.press(view.getByTestId('conversation-item-0'));
    fireEvent.changeText(view.getByTestId('pane-draft'), 'half-typed reply');
    expect(visible(view, 'list') && visible(view, 'main')).toBe(true);

    resize(view, 360, 780); // folded: cover screen, phone layout
    expect(visible(view, 'main')).toBe(true);
    expect(visible(view, 'list')).toBe(false);
    expect(view.getByTestId('pane-draft', { includeHiddenElements: true }).props.value).toBe('half-typed reply');

    resize(view, 780, 360); // cover screen rotated
    resize(view, 830, 690, [book(415)]); // half open, book posture
    expect(visible(view, 'list') && visible(view, 'main')).toBe(true);
    resize(view, 830, 690, [tabletop(345)]); // tabletop
    resize(view, 1280, 800); // flat again, landscape
    expect(view.getByTestId('pane-draft', { includeHiddenElements: true }).props.value).toBe('half-typed reply');
    expect(mockMounts).toBe(1);
    expect(mockNavigate).not.toHaveBeenCalledWith('Chat', expect.anything());
  });

  it('the chat list itself is never re-created, so its scroll position stays', () => {
    const view = render(<ChatsListScreen />);
    const before = view.UNSAFE_getAllByType(FlatList)[0];
    resize(view, 360, 780);
    resize(view, 830, 690, [book(415)]);
    resize(view, 1280, 800);
    expect(view.UNSAFE_getAllByType(FlatList)[0]).toBe(before);
  });

  it('a chat closed on the cover screen stays closed when unfolding', () => {
    const view = render(<ChatsListScreen />);
    fireEvent.press(view.getByTestId('conversation-item-0'));
    resize(view, 360, 780);
    act(() => { useWorkspace.getState().setChat(null); });
    resize(view, 1280, 800);
    expect(view.getByTestId('chat-pane-empty')).toBeTruthy();
  });

  it('a preview opened from the chat shows beside it on a tablet and keeps the chat', () => {
    width = 1000; height = 700;
    const view = render(<ChatsListScreen />);
    fireEvent.press(view.getByTestId('conversation-item-0'));
    let where = '';
    act(() => { where = openBeside('CodePreview', { language: 'html', code: '<p>hi</p>' }); });
    expect(where).toBe('beside');
    expect(view.getByTestId('beside-preview')).toBeTruthy();
    expect(visible(view, 'main') && visible(view, 'context')).toBe(true);
    expect(visible(view, 'list')).toBe(false); // two panes: the panel replaces the list, not the chat
    fireEvent.press(view.getByTestId('context-close'));
    expect(visible(view, 'list') && visible(view, 'main')).toBe(true);
    expect(mockMounts).toBe(1);
  });

  it('on a phone the preview opens full screen as before', () => {
    width = 390; height = 844;
    render(<ChatsListScreen />);
    expect(openBeside('CodePreview', { language: 'html', code: 'x' })).not.toBe('beside');
  });

  it('a large tablet shows the side panel toggle and opens a third pane with it', () => {
    const view = render(<ChatsListScreen />);
    fireEvent.press(view.getByTestId('conversation-item-0'));
    expect(visible(view, 'context')).toBe(false);
    fireEvent.press(view.getByTestId('side-panel-toggle'));
    view.rerender(<ChatsListScreen />);
    expect(visible(view, 'list') && visible(view, 'main') && visible(view, 'context')).toBe(true);
    expect(mockMounts).toBe(1);
  });

  it('a hinge is left empty between the panes', () => {
    width = 1114; height = 720;
    useWindowInfo.setState({ folds: [book(540, 34)] });
    const view = render(<ChatsListScreen />);
    expect(view.getByTestId('chats-workspace-hinge')).toBeTruthy();
  });
});

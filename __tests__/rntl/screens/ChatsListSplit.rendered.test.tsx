/**
 * On a wide window the chat list keeps the list on the left and opens the chosen chat in a pane on the right.
 * On a phone-width window the chat opens full screen, as before.
 */
import React from 'react';
import { Dimensions } from 'react-native';
import { render, fireEvent } from '@testing-library/react-native';
import { useChatStore } from '../../../src/stores/chatStore';
import { resetStores } from '../../utils/testHelpers';
import { createConversation } from '../../utils/factories';

const mockNavigate = jest.fn();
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
  const { createElement, useContext } = require('react');
  const { Text } = require('react-native');
  const { NavigationContext } = require('@react-navigation/native');
  return {
    ChatScreen: () => {
      const navigation = useContext(NavigationContext);
      return createElement(Text, { testID: 'embedded-chat', onPress: () => navigation.goBack() }, 'embedded chat');
    },
  };
});

import { ChatsListScreen } from '../../../src/screens/ChatsListScreen';

describe('ChatsListScreen split layout', () => {
  const realWidth = Dimensions.get('window').width;
  let width = 1280;
  beforeEach(() => {
    resetStores();
    jest.clearAllMocks();
    jest.spyOn(require('react-native'), 'useWindowDimensions').mockImplementation(() => ({ width, height: 800, scale: 1, fontScale: 1 }));
    useChatStore.setState({ conversations: [createConversation({ title: 'Trip plan' })] } as any);
  });
  afterAll(() => { width = realWidth; });

  it('keeps both New chat actions visible beside an open chat pane', () => {
    width = 1280;
    const { getByTestId } = render(<ChatsListScreen />);
    fireEvent.press(getByTestId('conversation-item-0'));
    expect(getByTestId('chat-pane')).toBeTruthy();
    expect(getByTestId('new-chat-fab')).toBeTruthy();
    expect(getByTestId('chats-new-chat-header')).toBeTruthy();
    require('../../../src/tablet/workspaceStore').useWorkspace.getState().setChat(null);
  });

  it('opens the chat in the right pane on a wide window instead of navigating', () => {
    width = 1280;
    const { getByTestId, queryByTestId } = render(<ChatsListScreen />);
    expect(queryByTestId('chat-pane')).toBeNull();
    fireEvent.press(getByTestId('conversation-item-0'));
    expect(getByTestId('chat-pane')).toBeTruthy();
    expect(getByTestId('embedded-chat')).toBeTruthy();
    expect(mockNavigate).not.toHaveBeenCalledWith('Chat', expect.anything());
  });

  it('back in the pane closes the pane and does not leave the tab', () => {
    width = 1280;
    const { getByTestId, queryByTestId } = render(<ChatsListScreen />);
    fireEvent.press(getByTestId('conversation-item-0'));
    fireEvent.press(getByTestId('embedded-chat'));
    expect(queryByTestId('chat-pane')).toBeNull();
    expect(mockNavigate).not.toHaveBeenCalledWith('Chat', expect.anything());
  });

  it('stops read-aloud when the pane chat closes', () => {
    width = 1280;
    const { registerHook, HOOKS } = require('../../../src/bootstrap/hookRegistry');
    let stopped = 0;
    registerHook(HOOKS.audioStop, () => { stopped += 1; });
    const { getByTestId } = render(<ChatsListScreen />);
    fireEvent.press(getByTestId('conversation-item-0'));
    expect(stopped).toBe(0);
    fireEvent.press(getByTestId('embedded-chat'));
    expect(stopped).toBe(1);
  });

  it('still opens the chat full screen on a phone-width window', () => {
    width = 390;
    const conv = useChatStore.getState().conversations[0];
    const { getByTestId, queryByTestId } = render(<ChatsListScreen />);
    fireEvent.press(getByTestId('conversation-item-0'));
    expect(queryByTestId('chat-pane')).toBeNull();
    expect(mockNavigate).toHaveBeenCalledWith('Chat', { conversationId: conv.id });
  });
});

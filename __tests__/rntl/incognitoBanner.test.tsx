import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { ChatHeader } from '../../src/screens/ChatScreen/ChatScreenComponents';

jest.mock('react-native-spotlight-tour', () => ({ AttachStep: ({ children }: any) => children }));
jest.mock('../../src/screens/ChatScreen/HeaderVoiceAction', () => ({ HeaderVoiceAction: () => null }), { virtual: true });

const colors: any = { text: '#000', textMuted: '#777', textSecondary: '#555', primary: '#06c', background: '#fff', success: '#0a0' };
const base = { styles: new Proxy({}, { get: () => ({}) }) as any, colors, navigation: { goBack: jest.fn() }, onOpenModels: jest.fn(), setShowSettingsPanel: jest.fn(), setShowProjectSelector: jest.fn(), activeProject: null };

describe('incognito chats are unmistakable', () => {
  it('shows a persistent "Incognito mode" band that says nothing is saved', () => {
    const { getByTestId, getByText } = render(<ChatHeader {...base} activeConversation={{ isPrivate: true, title: 'x' }} />);
    expect(getByTestId('incognito-banner')).toBeTruthy();
    expect(getByText('Incognito mode · not saved')).toBeTruthy();
    expect(getByText('Nothing from this chat is saved. It is gone when you close it.')).toBeTruthy();
    expect(getByText('Incognito chat')).toBeTruthy();
  });
  it('says a remote model still receives the messages', () => {
    const { getByText } = render(<ChatHeader {...base} isRemote activeConversation={{ isPrivate: true }} />);
    expect(getByText(/Remote model still receives your messages/)).toBeTruthy();
  });
  it('is not shown for an ordinary chat', () => {
    const { queryByTestId } = render(<ChatHeader {...base} activeConversation={{ isPrivate: false, title: 'Hello' }} />);
    expect(queryByTestId('incognito-banner')).toBeNull();
  });
});

describe('coding chats are unmistakable', () => {
  it('shows a Coding mode band that says what the Coder does', () => {
    const { getByTestId, getByText } = render(<ChatHeader {...base} activeConversation={{ title: 'Fix it', kind: 'coding' }} />);
    expect(getByTestId('coding-mode-banner')).toBeTruthy();
    expect(getByText('Coding mode')).toBeTruthy();
    expect(getByText(/The Coder/)).toBeTruthy();
    expect(getByTestId('coding-chat-indicator')).toBeTruthy();
  });
  it('is not shown for an ordinary chat', () => {
    const { queryByTestId } = render(<ChatHeader {...base} activeConversation={{ title: 'Hello' }} />);
    expect(queryByTestId('coding-mode-banner')).toBeNull();
  });
});

describe('agent mode is visible in the chat', () => {
  it('shows a compact agent mode band with its scope, and pressing it opens chat settings', () => {
    const onOpen = jest.fn();
    const { getByTestId, getByText } = render(<ChatHeader {...base} setShowSettingsPanel={onOpen} activeConversation={{ title: 'Do it', agentMode: true }} />);
    expect(getByTestId('agent-mode-banner')).toBeTruthy();
    expect(getByText(/^Agent mode · /)).toBeTruthy();
    fireEvent.press(getByTestId('agent-mode-banner'));
    expect(onOpen).toHaveBeenCalledWith(true);
  });
  it('is not shown when agent mode is off', () => {
    const { queryByTestId } = render(<ChatHeader {...base} activeConversation={{ title: 'Hello' }} />);
    expect(queryByTestId('agent-mode-banner')).toBeNull();
  });
  it('has its own header button that turns agent mode on and off, and a Long tasks button in every mode', () => {
    const onToggle = jest.fn();
    const onLongTasks = jest.fn();
    const { getByTestId, queryByTestId, rerender } = render(<ChatHeader {...base} activeConversation={{ title: 'Hello' }}
      onToggleAgentMode={onToggle} onOpenLongTasks={onLongTasks} />);
    expect(queryByTestId('agent-chat-indicator')).toBeNull();
    fireEvent.press(getByTestId('chat-agent-mode-toggle'));
    expect(onToggle).toHaveBeenCalled();
    fireEvent.press(getByTestId('chat-long-tasks'));
    expect(onLongTasks).toHaveBeenCalled();
    rerender(<ChatHeader {...base} activeConversation={{ title: 'Hello', kind: 'agent', agentMode: true }} onToggleAgentMode={onToggle} />);
    expect(getByTestId('agent-chat-indicator')).toBeTruthy();
    expect(getByTestId('chat-agent-mode-toggle').props.accessibilityState.selected).toBe(true);
    expect(getByTestId('agent-mode-banner')).toBeTruthy();
  });
});

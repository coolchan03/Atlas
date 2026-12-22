/**
 * ChatInput draft recovery: the unsent text of a chat is back in the composer when the chat opens again,
 * but an expired draft is not. Rendered through ChatInput, the same entry point the person types into.
 */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { NEW_CHAT_DRAFT, useChatDrafts } from '../../../src/chats/draftStore';
import { DRAFT_MAX_AGE_MS } from '../../../src/chats/draftRecovery';
import { ChatInput } from '../../../src/components/ChatInput';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ goBack: () => {}, navigate: () => {} }),
}));

jest.mock('../../../src/stores', () => {
  const useUiModeStore = (selector?: (s: { interfaceMode: string }) => unknown) => {
    const state = { interfaceMode: 'chat' };
    return selector ? selector(state) : state;
  };
  useUiModeStore.getState = () => ({ interfaceMode: 'chat' });
  useUiModeStore.subscribe = jest.fn(() => () => undefined);
  const appState = {
    settings: { thinkingEnabled: false },
    updateSettings: jest.fn(),
    downloadedModels: [],
    activeModelId: null,
    downloadedImageModels: [],
    setActiveImageModelId: jest.fn(),
  };
  const useAppStore = () => appState;
  useAppStore.getState = () => appState;
  return {
    useWhisperStore: () => ({ downloadedModelId: null }),
    useAppStore,
    useUiModeStore,
  };
});

jest.mock('../../../src/hooks/useWhisperTranscription', () => ({
  useWhisperTranscription: () => ({
    isRecording: false,
    isModelLoaded: false,
    isModelLoading: false,
    isTranscribing: false,
    partialResult: '',
    finalResult: null,
    error: null,
    startRecording: jest.fn(),
    stopRecording: jest.fn(),
    clearResult: jest.fn(),
  }),
}));

const DAY_AGO = Date.now() - DRAFT_MAX_AGE_MS - 60_000;

describe('ChatInput draft recovery', () => {
  beforeEach(() => {
    useChatDrafts.setState({ drafts: {}, savedAt: {} });
  });

  it('puts back the unsent text of the same chat when it is opened again', () => {
    useChatDrafts.setState({ drafts: { 'chat-1': 'half a thought' }, savedAt: { 'chat-1': Date.now() } });
    const { getByTestId } = render(<ChatInput onSend={jest.fn()} conversationId="chat-1" />);
    expect(getByTestId('chat-input').props.value).toBe('half a thought');
  });

  it('does not restore a draft that has been saved for more than a day', () => {
    useChatDrafts.setState({ drafts: { 'chat-2': 'stale words' }, savedAt: { 'chat-2': DAY_AGO } });
    const { getByTestId } = render(<ChatInput onSend={jest.fn()} conversationId="chat-2" />);
    expect(getByTestId('chat-input').props.value).toBe('');
    expect(useChatDrafts.getState().drafts['chat-2']).toBeUndefined();
  });

  it('keeps each chat draft separate', () => {
    useChatDrafts.setState({ drafts: { 'chat-3': 'for chat three' }, savedAt: { 'chat-3': Date.now() } });
    const { getByTestId } = render(<ChatInput onSend={jest.fn()} conversationId="chat-4" />);
    expect(getByTestId('chat-input').props.value).toBe('');
  });

  it('does not recover or persist an incognito chat draft', () => {
    useChatDrafts.setState({ drafts: { 'private-chat': 'old private draft' }, savedAt: { 'private-chat': Date.now() } });
    const { getByTestId } = render(<ChatInput onSend={jest.fn()} conversationId="private-chat" privateChat />);
    const input = getByTestId('chat-input');
    expect(input.props.value).toBe('');
    expect(useChatDrafts.getState().drafts['private-chat']).toBeUndefined();

    fireEvent.changeText(input, 'new private thought');

    expect(useChatDrafts.getState().drafts['private-chat']).toBeUndefined();
  });

  it('clears the new-chat draft when its first message is sent, so the next new chat starts empty', () => {
    const onSend = jest.fn();
    const first = render(<ChatInput onSend={onSend} />);
    fireEvent.changeText(first.getByTestId('chat-input'), 'the first thing I typed into an old chat');
    expect(useChatDrafts.getState().drafts[NEW_CHAT_DRAFT]).toBe('the first thing I typed into an old chat');

    fireEvent.press(first.getByTestId('send-button'));

    expect(onSend).toHaveBeenCalledTimes(1);
    expect(onSend.mock.calls[0][0]).toBe('the first thing I typed into an old chat');
    expect(useChatDrafts.getState().drafts[NEW_CHAT_DRAFT]).toBeUndefined();
    first.unmount();
    // Opening another new chat now shows an empty box, not the text sent in the old one.
    const next = render(<ChatInput onSend={jest.fn()} />);
    expect(next.getByTestId('chat-input').props.value).toBe('');
  });

  it('does not bring a sent starter text back in the next new chat', () => {
    const first = render(<ChatInput onSend={jest.fn()} starterText="Summarise this page" />);
    expect(first.getByTestId('chat-input').props.value).toBe('Summarise this page');
    fireEvent.press(first.getByTestId('send-button'));
    expect(useChatDrafts.getState().drafts[NEW_CHAT_DRAFT]).toBeUndefined();
    first.unmount();
    const next = render(<ChatInput onSend={jest.fn()} />);
    expect(next.getByTestId('chat-input').props.value).toBe('');
  });

  it('clears a new-chat draft when that composer becomes an incognito chat', () => {
    const { getByTestId, rerender } = render(<ChatInput onSend={jest.fn()} />);
    fireEvent.changeText(getByTestId('chat-input'), 'private thought before creating chat');
    expect(useChatDrafts.getState().drafts[NEW_CHAT_DRAFT]).toBe('private thought before creating chat');

    rerender(<ChatInput onSend={jest.fn()} conversationId="private-chat" privateChat />);

    expect(getByTestId('chat-input').props.value).toBe('');
    expect(useChatDrafts.getState().drafts[NEW_CHAT_DRAFT]).toBeUndefined();
    expect(useChatDrafts.getState().drafts['private-chat']).toBeUndefined();
  });
});

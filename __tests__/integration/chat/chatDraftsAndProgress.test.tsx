/**
 * S2-03 navigation safety: each chat keeps its own unsent draft, and a running task keeps its progress and
 * generating session when another chat is opened.
 */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { NEW_CHAT_DRAFT, useChatDrafts } from '../../../src/chats/draftStore';
import { useStableComposerKey } from '../../../src/screens/ChatScreen/useStableComposerKey';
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

const SwitchingComposer: React.FC<{ chatId: string | null }> = ({ chatId }) => {
  const key = useStableComposerKey(chatId, chatId ?? NEW_CHAT_DRAFT);
  return <ChatInput key={key} onSend={jest.fn()} conversationId={chatId ?? undefined} />;
};

describe('S2-03 drafts across chat navigation', () => {
  beforeEach(() => { useChatDrafts.setState({ drafts: {}, savedAt: {} }); });

  it('restores each chat draft on return and never shows another chat draft', async () => {
    const view = render(<SwitchingComposer chatId="chat-a" />);
    fireEvent.changeText(view.getByTestId('chat-input'), 'draft for chat A');
    expect(useChatDrafts.getState().drafts['chat-a']).toBe('draft for chat A');

    view.rerender(<SwitchingComposer chatId="chat-b" />);
    await waitFor(() => { expect(view.getByTestId('chat-input').props.value).toBe(''); });
    fireEvent.changeText(view.getByTestId('chat-input'), 'draft for chat B');

    view.rerender(<SwitchingComposer chatId="chat-a" />);
    await waitFor(() => { expect(view.getByTestId('chat-input').props.value).toBe('draft for chat A'); });
    expect(useChatDrafts.getState().drafts).toMatchObject({
      'chat-a': 'draft for chat A',
      'chat-b': 'draft for chat B',
    });
  });
});

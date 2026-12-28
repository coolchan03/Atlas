/**
 * Phase 1 failure paths: a crash in one screen stays inside its boundary, Try Again and
 * Go back work, unrelated drafts are kept, and a typed draft survives a composer remount
 * (rotate, fold or resize) without leaking into another chat.
 */
import React from 'react';
import { Text } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { NEW_CHAT_DRAFT, useChatDrafts } from '../../../src/chats/draftStore';
import { ChatInput } from '../../../src/components/ChatInput';
import { ErrorBoundary } from '../../../src/components/ErrorBoundary';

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

describe('phase 1 crash isolation', () => {
  beforeEach(() => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    useChatDrafts.setState({ drafts: {}, savedAt: {} });
  });
  afterEach(() => { (console.error as jest.Mock).mockRestore(); });

  it('recovers on Try Again and keeps unrelated drafts', () => {
    useChatDrafts.setState({ drafts: { 'other-chat': 'UNIQUE_PHASE1_DRAFT_KEEP' }, savedAt: { 'other-chat': Date.now() } });
    let shouldThrow = true;
    const Screen = () => {
      if (shouldThrow) throw new Error('screen failed');
      return <Text>Screen is back</Text>;
    };
    const view = render(<ErrorBoundary onBack={() => undefined}><Screen /></ErrorBoundary>);
    expect(view.getByTestId('error-boundary-fallback')).toBeTruthy();
    expect(view.getByText('This screen could not open')).toBeTruthy();
    expect(useChatDrafts.getState().drafts['other-chat']).toBe('UNIQUE_PHASE1_DRAFT_KEEP');

    shouldThrow = false;
    fireEvent.press(view.getByTestId('error-boundary-retry'));
    expect(view.getByText('Screen is back')).toBeTruthy();
    expect(view.queryByTestId('error-boundary-fallback')).toBeNull();
    expect(useChatDrafts.getState().drafts['other-chat']).toBe('UNIQUE_PHASE1_DRAFT_KEEP');
  });

  it('stays safe when Try Again fails again and keeps Go back working', () => {
    let wentBack = false;
    const AlwaysBroken = () => { throw new Error('still broken'); };
    const view = render(<ErrorBoundary onBack={() => { wentBack = true; }}><AlwaysBroken /></ErrorBoundary>);
    expect(view.getByTestId('error-boundary-fallback')).toBeTruthy();
    fireEvent.press(view.getByTestId('error-boundary-retry'));
    expect(view.getByTestId('error-boundary-fallback')).toBeTruthy();
    fireEvent.press(view.getByTestId('error-boundary-back'));
    expect(wentBack).toBe(true);
  });
});

describe('phase 1 draft through a layout remount', () => {
  beforeEach(() => { useChatDrafts.setState({ drafts: {}, savedAt: {} }); });

  it('keeps the typed draft after the composer unmounts and mounts again, only in its own chat', () => {
    const first = render(<ChatInput onSend={jest.fn()} conversationId="chat-rotate" />);
    fireEvent.changeText(first.getByTestId('chat-input'), 'half-written after fold');
    expect(useChatDrafts.getState().drafts['chat-rotate']).toBe('half-written after fold');
    first.unmount();

    const remounted = render(<ChatInput onSend={jest.fn()} conversationId="chat-rotate" />);
    expect(remounted.getByTestId('chat-input').props.value).toBe('half-written after fold');
    remounted.unmount();

    const otherChat = render(<ChatInput onSend={jest.fn()} conversationId="chat-other" />);
    expect(otherChat.getByTestId('chat-input').props.value).toBe('');
    otherChat.unmount();

    // A new-chat draft is separate from a saved chat draft.
    const fresh = render(<ChatInput onSend={jest.fn()} />);
    expect(fresh.getByTestId('chat-input').props.value).toBe('');
    expect(useChatDrafts.getState().drafts[NEW_CHAT_DRAFT]).toBeUndefined();
    fresh.unmount();
  });
});

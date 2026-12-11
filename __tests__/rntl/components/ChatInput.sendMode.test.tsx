/**
 * Long-pressing the send button switches between queueing a message while a reply is written and
 * interrupting that reply to send now. The choice is saved in settings and the person is told which one is on.
 */
import React from 'react';
import { Alert } from 'react-native';
import { render, fireEvent } from '@testing-library/react-native';
import { ChatInput } from '../../../src/components/ChatInput';

const mockUpdateSettings = jest.fn();
const mockSettings: { sendWhileBusy?: 'queue' | 'interrupt'; thinkingEnabled: boolean } = { thinkingEnabled: false };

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
  const appState = () => ({
    settings: mockSettings,
    updateSettings: mockUpdateSettings,
    downloadedModels: [],
    activeModelId: null,
    downloadedImageModels: [],
    setActiveImageModelId: jest.fn(),
  });
  const useAppStore = () => appState();
  useAppStore.getState = () => appState();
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

describe('ChatInput send button long press', () => {
  beforeEach(() => {
    mockUpdateSettings.mockClear();
    jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it('switches from queue to interrupt and says so', () => {
    mockSettings.sendWhileBusy = undefined;
    const { getByTestId } = render(<ChatInput onSend={jest.fn()} conversationId="chat-1" />);
    fireEvent.changeText(getByTestId('chat-input'), 'hello');
    fireEvent(getByTestId('send-button'), 'longPress');
    expect(mockUpdateSettings).toHaveBeenCalledWith({ sendWhileBusy: 'interrupt' });
    expect(Alert.alert).toHaveBeenCalledWith('Send button', expect.stringContaining('stops that reply'));
  });

  it('switches from interrupt back to queue', () => {
    mockSettings.sendWhileBusy = 'interrupt';
    const { getByTestId } = render(<ChatInput onSend={jest.fn()} conversationId="chat-1" />);
    fireEvent.changeText(getByTestId('chat-input'), 'hello');
    fireEvent(getByTestId('send-button'), 'longPress');
    expect(mockUpdateSettings).toHaveBeenCalledWith({ sendWhileBusy: 'queue' });
    expect(Alert.alert).toHaveBeenCalledWith('Send button', expect.stringContaining('adds your message to the queue'));
  });
});

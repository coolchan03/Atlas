/**
 * Improve prompt draft guard: a pending rewrite is bound to the draft id and its revision. Typing changed the draft
 * even when the words return to the old text, so a stale proposal cannot overwrite it. The full editor also offers Undo.
 */
import React from 'react';
import { Keyboard } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { ChatInput } from '../../../src/components/ChatInput';
import { RewriteButton } from '../../../src/components/RewriteButton';
import { useChatDrafts } from '../../../src/chats/draftStore';
import { completeSmallTask } from '../../../src/services/engines';
import { ensureTextModel } from '../../../src/atlasTools/models';
import { clearAppliedImagePrompts } from '../../../src/prompts/appliedImagePrompts';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ goBack: jest.fn(), navigate: jest.fn() }),
}));
jest.mock('react-native-image-picker', () => ({ launchImageLibrary: jest.fn(), launchCamera: jest.fn() }));
jest.mock('@react-native-documents/picker', () => ({
  pick: jest.fn(),
  isErrorWithCode: jest.fn(() => false),
  types: { allFiles: '*/*' },
  errorCodes: { OPERATION_CANCELED: 'OPERATION_CANCELED' },
}));
jest.mock('../../../src/services/documentService', () => ({
  documentService: { isSupported: () => true, processDocumentFromPath: jest.fn() },
  readableFileName: (name: string) => name,
}));

const mockUpdateSettings = jest.fn();
let mockSettings: any = { thinkingEnabled: false, improvePromptMode: 'always', imagePromptPresets: {} };
let mockAppState: any;
const setSettings = (patch: any) => {
  mockSettings = { ...mockSettings, ...patch };
  if (mockAppState) mockAppState.settings = mockSettings;
};
const buildAppState = () => ({
  settings: mockSettings,
  updateSettings: mockUpdateSettings,
  downloadedModels: [],
  activeModelId: null,
  downloadedImageModels: [],
  setActiveImageModelId: jest.fn(),
  activeImageModelId: null,
});

jest.mock('../../../src/stores', () => {
  const useUiModeStore = (selector?: (s: { interfaceMode: string }) => unknown) => {
    const state = { interfaceMode: 'chat' };
    return selector ? selector(state) : state;
  };
  useUiModeStore.getState = () => ({ interfaceMode: 'chat' });
  useUiModeStore.subscribe = jest.fn(() => () => undefined);
  const useAppStore = () => mockAppState;
  useAppStore.getState = () => mockAppState;
  return {
    useWhisperStore: () => ({ downloadedModelId: null }),
    useAppStore,
    useUiModeStore,
  };
});

jest.mock('../../../src/hooks/useWhisperTranscription', () => ({
  useWhisperTranscription: () => ({
    isRecording: false, isModelLoaded: false, isModelLoading: false, isTranscribing: false,
    partialResult: '', finalResult: null, error: null,
    startRecording: jest.fn(), stopRecording: jest.fn(), clearResult: jest.fn(),
  }),
}));
jest.mock('../../../src/components/VoiceRecordButton', () => ({
  VoiceRecordButton: ({ disabled }: any) => {
    const { TouchableOpacity, Text } = require('react-native');
    return <TouchableOpacity testID="voice-record-button" disabled={disabled}><Text>Mic</Text></TouchableOpacity>;
  },
}));
jest.mock('../../../src/services/haptics', () => ({ triggerHaptic: jest.fn() }));
jest.mock('../../../src/services/engines', () => ({
  ...jest.requireActual('../../../src/services/engines'),
  completeSmallTask: jest.fn(),
  isRemoteTextModelActive: jest.fn(() => false),
  isAnyTextModelLoaded: jest.fn(() => false),
}));
jest.mock('../../../src/atlasTools/models', () => ({
  ...jest.requireActual('../../../src/atlasTools/models'),
  ensureTextModel: jest.fn(),
}));

const mockComplete = completeSmallTask as jest.Mock;
const mockEnsure = ensureTextModel as jest.Mock;
const PROPOSAL = 'Write a clear request about report.pdf and the 12 kg limit for "exact quote".';
const DRAFT = 'Make this clearer with "exact quote" and report.pdf under 12 kg. No tables.';

const runAction = async (view: any) => {
  fireEvent.press(view.getByTestId('improve-action-organize'));
  await waitFor(() => expect(view.getByTestId('improve-preview')).toBeTruthy());
};

beforeEach(() => {
  jest.clearAllMocks();
  jest.useRealTimers();
  clearAppliedImagePrompts();
  useChatDrafts.setState({ drafts: {} });
  mockSettings = { thinkingEnabled: false, improvePromptMode: 'always', imagePromptPresets: {} };
  mockAppState = buildAppState();
  mockUpdateSettings.mockImplementation((patch: any) => setSettings(patch));
  mockComplete.mockReset().mockResolvedValue(PROPOSAL);
  mockEnsure.mockReset().mockResolvedValue(undefined);
  jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => undefined);
});

describe('rewrite draft id and revision guard', () => {
  it('rejects a proposal when typing changed the draft and returned it to the same words', async () => {
    const onSend = jest.fn();
    const view = render(<ChatInput onSend={onSend} conversationId="chat-1" />);
    fireEvent.changeText(view.getByTestId('chat-input'), DRAFT);
    fireEvent.press(view.getByTestId('improve-prompt-inline'));
    await runAction(view);

    fireEvent.changeText(view.getByTestId('chat-input'), `${DRAFT} edit`);
    fireEvent.changeText(view.getByTestId('chat-input'), DRAFT);
    expect(view.getByTestId('improve-stale-note')).toBeTruthy();
    expect(view.getByTestId('improve-apply').props.accessibilityState).toMatchObject({ disabled: true });
    fireEvent.press(view.getByTestId('improve-apply'));
    expect(view.getByTestId('chat-input').props.value).toBe(DRAFT);
    expect(onSend).not.toHaveBeenCalled();
  });

  it('rejects a proposal when the draft belongs to another conversation or draft id', async () => {
    const view = render(<ChatInput onSend={jest.fn()} conversationId="chat-1" />);
    fireEvent.changeText(view.getByTestId('chat-input'), DRAFT);
    fireEvent.press(view.getByTestId('improve-prompt-inline'));
    await runAction(view);

    view.rerender(<ChatInput onSend={jest.fn()} conversationId="chat-1" privateChat />);
    expect(view.getByTestId('improve-stale-note')).toBeTruthy();
    expect(view.getByTestId('improve-apply').props.accessibilityState).toMatchObject({ disabled: true });
  });

  it('RewriteButton offers Undo after applying and retires it when the editor text changes', async () => {
    const onResult = jest.fn();
    const view = render(<RewriteButton text="Make this clearer" onResult={onResult} />);
    fireEvent.press(view.getByTestId('rewrite-button'));
    await runAction(view);
    expect(view.queryByTestId('rewrite-button-undo')).toBeNull();

    fireEvent.press(view.getByTestId('improve-apply'));
    expect(onResult).toHaveBeenCalledWith(PROPOSAL);
    expect(view.getByTestId('rewrite-button-undo')).toBeTruthy();

    fireEvent.press(view.getByTestId('rewrite-button-undo'));
    expect(onResult).toHaveBeenLastCalledWith('Make this clearer');
    expect(view.queryByTestId('rewrite-button-undo')).toBeNull();
  });

  it('RewriteButton rejects a proposal when the editor text changed and returned to the same words', async () => {
    const onResult = jest.fn();
    const view = render(<RewriteButton text="Make this clearer" onResult={onResult} />);
    fireEvent.press(view.getByTestId('rewrite-button'));
    await runAction(view);

    view.rerender(<RewriteButton text="temporary edit" onResult={onResult} />);
    view.rerender(<RewriteButton text="Make this clearer" onResult={onResult} />);
    expect(view.getByTestId('improve-stale-note')).toBeTruthy();
    expect(view.getByTestId('improve-apply').props.accessibilityState).toMatchObject({ disabled: true });
    fireEvent.press(view.getByTestId('improve-apply'));
    expect(onResult).not.toHaveBeenCalled();
  });
});

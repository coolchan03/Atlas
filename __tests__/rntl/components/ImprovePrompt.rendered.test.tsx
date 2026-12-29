/**
 * Improve prompt, rendered through the real ChatInput: when the shortcut shows, the composer menu,
 * preview actions (Apply, Edit, Undo, Cancel), stale-draft protection, no auto-send, no inference on
 * typing, unavailable-model recovery, image presets and the custom preset per image model.
 */
import React from 'react';
import { Keyboard } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { ChatInput } from '../../../src/components/ChatInput';
import { RewriteButton } from '../../../src/components/RewriteButton';
import { useChatDrafts } from '../../../src/chats/draftStore';
import { completeSmallTask } from '../../../src/services/engines';
import { ensureTextModel } from '../../../src/atlasTools/models';
import { navigationRef } from '../../../src/utils/navigationRef';
import { clearAppliedImagePrompts, consumeAppliedImagePrompt } from '../../../src/prompts/appliedImagePrompts';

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
let mockSettings: any = { thinkingEnabled: false, improvePromptMode: 'auto', imagePromptPresets: {} };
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

const type = (view: any, text: string) => fireEvent.changeText(view.getByTestId('chat-input'), text);
const openInline = (view: any) => fireEvent.press(view.getByTestId('improve-prompt-inline'));
const runAction = async (view: any, id = 'organize') => {
  fireEvent.press(view.getByTestId(`improve-action-${id}`));
  await waitFor(() => expect(view.getByTestId('improve-preview')).toBeTruthy());
};
const openFromMenu = async (view: any) => {
  fireEvent.press(view.getByTestId('quick-settings-button'));
  fireEvent.press(view.getByTestId('quick-improve-prompt'));
  await act(async () => { jest.advanceTimersByTime(300); });
};

beforeEach(() => {
  jest.clearAllMocks();
  jest.useRealTimers();
  clearAppliedImagePrompts();
  useChatDrafts.setState({ drafts: {} });
  mockSettings = { thinkingEnabled: false, improvePromptMode: 'auto', imagePromptPresets: {} };
  mockAppState = buildAppState();
  mockUpdateSettings.mockImplementation((patch: any) => setSettings(patch));
  mockComplete.mockReset().mockResolvedValue(PROPOSAL);
  mockEnsure.mockReset().mockResolvedValue(undefined);
  jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => undefined);
});

describe('Improve prompt shortcut visibility', () => {
  it('Auto shows it after 120 characters or two lines and never runs inference by itself', () => {
    const view = render(<ChatInput onSend={jest.fn()} />);
    expect(view.queryByTestId('improve-prompt-inline')).toBeNull();
    type(view, 'a'.repeat(119));
    expect(view.queryByTestId('improve-prompt-inline')).toBeNull();
    type(view, 'a'.repeat(120));
    expect(view.getByTestId('improve-prompt-inline')).toBeTruthy();
    type(view, 'one line');
    expect(view.queryByTestId('improve-prompt-inline')).toBeNull();
    type(view, 'first line\nsecond line');
    expect(view.getByTestId('improve-prompt-inline')).toBeTruthy();
    type(view, '   ');
    expect(view.queryByTestId('improve-prompt-inline')).toBeNull();
    expect(mockComplete).not.toHaveBeenCalled();
    expect(mockEnsure).not.toHaveBeenCalled();
  });

  it('shows it at once for a short image prompt in forced image mode', () => {
    const view = render(<ChatInput onSend={jest.fn()} imageModelLoaded />);
    type(view, 'red fox');
    expect(view.queryByTestId('improve-prompt-inline')).toBeNull();
    fireEvent.press(view.getByTestId('quick-settings-button'));
    fireEvent.press(view.getByTestId('quick-image-mode'));
    expect(view.getByTestId('improve-prompt-inline')).toBeTruthy();
  });

  it('Always shows it for any non-empty draft; Menu only hides it inline', () => {
    setSettings({ improvePromptMode: 'always' });
    const always = render(<ChatInput onSend={jest.fn()} />);
    type(always, 'hi');
    expect(always.getByTestId('improve-prompt-inline')).toBeTruthy();
    always.unmount();

    setSettings({ improvePromptMode: 'menu' });
    const menuOnly = render(<ChatInput onSend={jest.fn()} />);
    type(menuOnly, 'a'.repeat(200));
    expect(menuOnly.queryByTestId('improve-prompt-inline')).toBeNull();
  });

  it('keeps Improve prompt in the composer menu for a non-empty draft, and hides it for an empty one', async () => {
    jest.useFakeTimers();
    setSettings({ improvePromptMode: 'menu' });
    const empty = render(<ChatInput onSend={jest.fn()} />);
    fireEvent.press(empty.getByTestId('quick-settings-button'));
    expect(empty.queryByTestId('quick-improve-prompt')).toBeNull();
    empty.unmount();

    const view = render(<ChatInput onSend={jest.fn()} />);
    type(view, 'make this clear');
    await openFromMenu(view);
    expect(view.getByTestId('improve-sheet')).toBeTruthy();
  });
});

describe('Improve prompt preview and editing', () => {
  it('previews Original and Proposed, keeps protected details, applies without sending, and Undo restores', async () => {
    setSettings({ improvePromptMode: 'always' });
    mockComplete.mockResolvedValue(`${PROPOSAL}\nAmbiguities:\n- Which output format?`);
    const onSend = jest.fn();
    const view = render(<ChatInput onSend={onSend} conversationId="chat-1" />);
    type(view, DRAFT);
    openInline(view);
    await runAction(view, 'organize');

    expect(mockEnsure).toHaveBeenCalledWith(null, expect.any(Function));
    expect(mockComplete).toHaveBeenCalledTimes(1);
    const [messages] = mockComplete.mock.calls[0];
    expect(messages[0].content).toMatch(/Organize for AI|Goal, Inputs, Constraints, Output/);
    expect(messages[1].content).toBe(DRAFT);
    expect(view.getByTestId('improve-original')).toHaveTextContent(/Make this clearer with "exact quote" and report\.pdf under 12 kg\. No tables\./);
    const proposed = view.getByTestId('improve-proposed').props.children as string;
    expect(proposed).toContain(PROPOSAL);
    expect(proposed).toContain('"exact quote"');
    expect(proposed).toContain('report.pdf');
    expect(proposed).toContain('12 kg');
    expect(proposed).toContain('Keep these limits: No tables');
    expect(proposed).not.toContain('Ambiguities:');
    expect(view.getByTestId('improve-kept-note')).toBeTruthy();
    expect(view.getByTestId('improve-ambiguities')).toHaveTextContent(/Which output format\?/);
    expect(onSend).not.toHaveBeenCalled();
    expect(view.getByTestId('chat-input').props.value).toBe(DRAFT);

    fireEvent.press(view.getByTestId('improve-apply'));
    expect(onSend).not.toHaveBeenCalled();
    expect(view.getByTestId('chat-input').props.value).toBe(proposed);
    expect(view.queryByTestId('improve-sheet')).toBeNull();
    expect(view.getByTestId('improve-undo-row')).toBeTruthy();

    fireEvent.press(view.getByTestId('improve-undo-applied'));
    expect(view.getByTestId('chat-input').props.value).toBe(DRAFT);
    expect(view.queryByTestId('improve-undo-row')).toBeNull();
  });

  it('Edit changes the proposal, Undo reverts edits, and Cancel keeps the draft', async () => {
    setSettings({ improvePromptMode: 'always' });
    mockComplete.mockResolvedValue('First proposed wording.');
    const view = render(<ChatInput onSend={jest.fn()} />);
    type(view, 'original draft');
    openInline(view);
    await runAction(view, 'better');

    fireEvent.press(view.getByTestId('improve-edit'));
    expect(view.getByTestId('improve-proposed-input').props.value).toBe('First proposed wording.');
    fireEvent.changeText(view.getByTestId('improve-proposed-input'), 'My edited wording.');
    fireEvent.press(view.getByTestId('improve-edit'));
    expect(view.getByTestId('improve-proposed')).toHaveTextContent('My edited wording.');
    fireEvent.press(view.getByTestId('improve-undo'));
    expect(view.getByTestId('improve-proposed')).toHaveTextContent('First proposed wording.');

    fireEvent.press(view.getByTestId('improve-cancel'));
    expect(view.queryByTestId('improve-sheet')).toBeNull();
    expect(view.getByTestId('chat-input').props.value).toBe('original draft');
  });

  it('never overwrites newer typing: a stale proposal disables Apply', async () => {
    setSettings({ improvePromptMode: 'always' });
    const onSend = jest.fn();
    const view = render(<ChatInput onSend={onSend} />);
    type(view, 'first draft');
    openInline(view);
    await runAction(view, 'better');

    type(view, 'newer typing');
    expect(view.getByTestId('improve-stale-note')).toBeTruthy();
    expect(view.getByTestId('improve-apply').props.accessibilityState).toMatchObject({ disabled: true });
    fireEvent.press(view.getByTestId('improve-apply'));
    expect(view.getByTestId('chat-input').props.value).toBe('newer typing');
    expect(onSend).not.toHaveBeenCalled();
  });

  it('binds the proposal to its conversation as well as the draft text', async () => {
    setSettings({ improvePromptMode: 'always' });
    const view = render(<ChatInput onSend={jest.fn()} conversationId="chat-1" />);
    type(view, 'same words');
    openInline(view);
    await runAction(view, 'better');
    view.rerender(<ChatInput onSend={jest.fn()} conversationId="chat-2" />);
    expect(view.getByTestId('improve-stale-note')).toBeTruthy();
    expect(view.getByTestId('improve-apply').props.accessibilityState).toMatchObject({ disabled: true });
  });

  it('shows the wording as it streams while improving, then opens the preview', async () => {
    setSettings({ improvePromptMode: 'always' });
    let stream: ((token: string) => void) | undefined;
    let resolveTask: (value: string) => void = (_value: string) => undefined;
    mockComplete.mockImplementation((_messages: any, _busy: any, onToken?: (token: string) => void) => {
      stream = onToken;
      return new Promise<string>((resolve) => { resolveTask = resolve; });
    });
    const view = render(<ChatInput onSend={jest.fn()} />);
    type(view, DRAFT);
    openInline(view);
    fireEvent.press(view.getByTestId('improve-action-better'));
    await waitFor(() => expect(view.getByTestId('improve-loading')).toBeTruthy());
    await act(async () => { stream?.('A clearer request about report.pdf '); });
    expect(view.getByTestId('improve-stream-preview')).toHaveTextContent('A clearer request about report.pdf');
    await act(async () => { resolveTask(PROPOSAL); });
    await waitFor(() => expect(view.getByTestId('improve-preview')).toBeTruthy());
    expect(view.queryByTestId('improve-loading')).toBeNull();
  });

  it('offers Open Models or Keep original when no text model is ready', async () => {
    setSettings({ improvePromptMode: 'always' });
    mockEnsure.mockRejectedValueOnce(new Error('No model downloaded. Download a text model first (Models tab).'));
    const view = render(<ChatInput onSend={jest.fn()} />);
    type(view, 'make this better');
    openInline(view);
    fireEvent.press(view.getByTestId('improve-action-better'));
    await waitFor(() => expect(view.getByTestId('improve-error')).toBeTruthy());
    expect(view.getByTestId('improve-error').props.children).toMatch(/No text model is ready/);
    expect(view.getByTestId('improve-open-models')).toBeTruthy();
    fireEvent.press(view.getByTestId('improve-keep-original'));
    expect(view.queryByTestId('improve-sheet')).toBeNull();
    expect(view.getByTestId('chat-input').props.value).toBe('make this better');
  });

  it('Open Models closes the sheet and goes to the Models tab', async () => {
    setSettings({ improvePromptMode: 'always' });
    mockEnsure.mockRejectedValueOnce(new Error('No model downloaded. Download a text model first (Models tab).'));
    const ready = jest.spyOn(navigationRef, 'isReady').mockReturnValue(true);
    const navigate = jest.spyOn(navigationRef, 'navigate').mockImplementation(() => undefined);
    const view = render(<ChatInput onSend={jest.fn()} />);
    type(view, 'make this better');
    openInline(view);
    fireEvent.press(view.getByTestId('improve-action-better'));
    await waitFor(() => expect(view.getByTestId('improve-open-models')).toBeTruthy());
    fireEvent.press(view.getByTestId('improve-open-models'));
    expect(navigate).toHaveBeenCalledWith('ModelsTab', { initialTab: 'text' });
    expect(view.queryByTestId('improve-sheet')).toBeNull();
    ready.mockRestore();
    navigate.mockRestore();
  });

  it('keeps a busy error and retries the same action', async () => {
    setSettings({ improvePromptMode: 'always' });
    mockComplete.mockRejectedValueOnce(new Error('The model is busy. Try again in a moment.')).mockResolvedValueOnce('Second try works.');
    const view = render(<ChatInput onSend={jest.fn()} />);
    type(view, 'make this better');
    openInline(view);
    fireEvent.press(view.getByTestId('improve-action-better'));
    await waitFor(() => expect(view.getByTestId('improve-retry')).toBeTruthy());
    expect(view.getByTestId('improve-error')).toHaveTextContent(/The model is busy/);
    fireEvent.press(view.getByTestId('improve-retry'));
    await waitFor(() => expect(view.getByTestId('improve-proposed')).toHaveTextContent('Second try works.'));
  });

  it('explains that loading a text model may unload a selected image model', () => {
    setSettings({ improvePromptMode: 'always' });
    mockAppState = { ...buildAppState(), activeImageModelId: 'img-1' };
    const view = render(<ChatInput onSend={jest.fn()} />);
    type(view, 'make this better');
    openInline(view);
    expect(view.getByTestId('improve-image-model-note')).toHaveTextContent(/image model may unload/);
  });

  it('switches the shortcut preference from the sheet and hides the inline shortcut in Menu only', async () => {
    setSettings({ improvePromptMode: 'always' });
    const view = render(<ChatInput onSend={jest.fn()} />);
    type(view, 'hello');
    openInline(view);
    expect(view.getByTestId('improve-mode-always').props.accessibilityState).toMatchObject({ selected: true });
    fireEvent.press(view.getByTestId('improve-mode-menu'));
    expect(mockUpdateSettings).toHaveBeenCalledWith({ improvePromptMode: 'menu' });
    view.rerender(<ChatInput onSend={jest.fn()} />);
    expect(view.queryByTestId('improve-prompt-inline')).toBeNull();
  });
});

describe('Improve prompt in image mode', () => {
  const foxes = 'two red foxes in snow, no buildings';
  const forceImageMode = (view: any) => {
    fireEvent.press(view.getByTestId('quick-settings-button'));
    fireEvent.press(view.getByTestId('quick-image-mode'));
  };

  it('offers Original, Realistic, Cartoon, Anime and Custom with final wording and no model call', async () => {
    const onSend = jest.fn();
    const view = render(<ChatInput onSend={onSend} imageModelLoaded />);
    type(view, foxes);
    forceImageMode(view);
    openInline(view);
    expect(view.getByTestId('improve-sheet')).toBeTruthy();
    expect(view.getByTestId('improve-style-original')).toBeTruthy();
    expect(view.getByTestId('improve-proposed')).toHaveTextContent(
      'Two red foxes in snow, natural winter light, fine fur detail, eye-level wildlife photograph. No buildings.',
    );
    fireEvent.press(view.getByTestId('improve-style-cartoon'));
    expect(view.getByTestId('improve-proposed')).toHaveTextContent(
      'Two red foxes in snow, rounded silhouettes, expressive faces, clean outlines and flat warm colors. No buildings.',
    );
    fireEvent.press(view.getByTestId('improve-style-anime'));
    expect(view.getByTestId('improve-proposed')).toHaveTextContent(
      'Two red foxes in snow, fine linework, cel shading, blue reflected light and a painted winter landscape. No buildings.',
    );
    fireEvent.press(view.getByTestId('improve-style-original'));
    expect(view.getByTestId('improve-proposed')).toHaveTextContent(foxes);
    expect(view.getByTestId('improve-apply').props.accessibilityState).toMatchObject({ disabled: true });
    expect(view.getByTestId('improve-original-note')).toBeTruthy();

    fireEvent.press(view.getByTestId('improve-style-custom'));
    const preset = view.getByTestId('improve-custom-preset');
    fireEvent.changeText(preset, '{subject}, oil painting. {exclusions}');
    expect(view.getByTestId('improve-proposed')).toHaveTextContent('Two red foxes in snow, oil painting. No buildings.');
    expect(mockUpdateSettings).toHaveBeenCalledWith({ imagePromptPresets: { default: '{subject}, oil painting. {exclusions}' } });
    expect(mockComplete).not.toHaveBeenCalled();
    expect(mockEnsure).not.toHaveBeenCalled();

    fireEvent.press(view.getByTestId('improve-apply'));
    expect(onSend).not.toHaveBeenCalled();
    expect(view.getByTestId('chat-input').props.value).toBe('Two red foxes in snow, oil painting. No buildings.');
    expect(consumeAppliedImagePrompt('Two red foxes in snow, oil painting. No buildings.')).toBe(true);
    expect(consumeAppliedImagePrompt('Two red foxes in snow, oil painting. No buildings.')).toBe(false);
  });

  it('uses a saved custom preset for the selected image model', () => {
    mockAppState = { ...buildAppState(), activeImageModelId: 'img-7', settings: mockSettings };
    mockSettings = { ...mockSettings, imagePromptPresets: { 'img-7': '{subject}, ink comic. {exclusions}' } };
    mockAppState.settings = mockSettings;
    const view = render(<ChatInput onSend={jest.fn()} imageModelLoaded />);
    type(view, foxes);
    forceImageMode(view);
    openInline(view);
    fireEvent.press(view.getByTestId('improve-style-custom'));
    expect(view.getByTestId('improve-custom-preset').props.value).toBe('{subject}, ink comic. {exclusions}');
    expect(view.getByTestId('improve-proposed')).toHaveTextContent('Two red foxes in snow, ink comic. No buildings.');
  });
});

describe('Improve prompt in the full editor', () => {
  it('RewriteButton previews, applies to the editor text and never sends by itself', async () => {
    const onResult = jest.fn();
    const view = render(<RewriteButton text="Make this clearer" onResult={onResult} />);
    expect(mockComplete).not.toHaveBeenCalled();
    fireEvent.press(view.getByTestId('rewrite-button'));
    expect(view.getByTestId('improve-action-organize')).toBeTruthy();
    expect(view.getByTestId('improve-action-grammar')).toBeTruthy();
    await runAction(view, 'organize');
    expect(onResult).not.toHaveBeenCalled();
    fireEvent.press(view.getByTestId('improve-apply'));
    expect(onResult).toHaveBeenCalledWith(PROPOSAL);
  });
});

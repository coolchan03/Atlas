import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';

jest.mock('../../../src/services', () => ({
  WHISPER_MODELS: [
    { id: 'tiny.en', name: 'Tiny', size: 75, lang: 'en', url: 'https://x/ggml-tiny.en.bin', description: 'Fastest, English only' },
    { id: 'small', name: 'Small', size: 466, lang: 'multi', url: 'https://x/ggml-small.bin', description: 'High accuracy, 99 languages' },
  ],
}));

const mockClearError = jest.fn();
jest.mock('../../../src/stores', () => ({
  useWhisperStore: () => ({
    downloadedModelId: null,
    isModelLoaded: false,
    presentModelIds: [],
    downloadModel: jest.fn(async () => {}),
    selectModel: jest.fn(async () => {}),
    deleteModelById: jest.fn(async () => {}),
    refreshPresentModels: jest.fn(async () => {}),
    error: 'Download failed: no space left',
    clearError: mockClearError,
    downloadProgressById: {},
  }),
}));

jest.mock('../../../src/components', () => {
  const { Text, TouchableOpacity } = require('react-native');
  return {
    ModelCard: ({ model, testID, onDownload, onDelete }: any) => (
      <TouchableOpacity testID={testID} onPress={onDownload}>
        <Text>{model.name}</Text>
        {onDelete ? <Text>{'delete'}</Text> : null}
      </TouchableOpacity>
    ),
  };
});

jest.mock('../../../src/components/CustomAlert', () => {
  const { View } = require('react-native');
  return {
    CustomAlert: () => <View testID="custom-alert" />,
    showAlert: jest.fn(() => ({ visible: true, title: '', message: '', buttons: [] })),
    hideAlert: () => ({ visible: false }),
    initialAlertState: { visible: false },
  };
});

import { TranscriptionModelsTab } from '../../../src/screens/ModelsScreen/TranscriptionModelsTab';

it('labels transcription sections as headers and announces the full error on the dismiss control', () => {
  const screen = render(<TranscriptionModelsTab />);
  expect(screen.getByRole('header', { name: 'English only' })).toBeTruthy();
  expect(screen.getByRole('header', { name: 'Multilingual - 99 languages' })).toBeTruthy();
  const dismiss = screen.getByTestId('transcription-error-dismiss');
  expect(dismiss.props.accessibilityLabel).toBe('Transcription error: Download failed: no space left. Dismiss error.');
  expect(dismiss.props.accessibilityLiveRegion).toBe('polite');
  fireEvent.press(dismiss);
  expect(mockClearError).toHaveBeenCalledTimes(1);
});

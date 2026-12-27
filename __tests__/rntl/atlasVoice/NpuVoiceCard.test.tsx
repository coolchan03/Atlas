/** The experimental NPU voice card: download, test a phrase on the NPU, and play it. */
jest.mock('llama.rn', () => ({ initLlama: jest.fn() }));
jest.mock('react-native-fs', () => ({
  DocumentDirectoryPath: '/docs', CachesDirectoryPath: '/cache',
}));
jest.mock('../../../src/atlasVoice/npuTts', () => {
  const actual = jest.requireActual('../../../src/atlasVoice/npuTts');
  return {
    ...actual,
    refreshInstalledNpuVoices: jest.fn(async () => undefined),
    downloadNpuVoice: jest.fn(async () => undefined),
    deleteNpuVoice: jest.fn(async () => undefined),
    synthesizeNpuVoice: jest.fn(async () => ({
      path: '/cache/npu-voice/test.wav', usedNpu: true, sampleRate: 24000, seconds: 1.5,
    })),
    playNpuAudio: jest.fn(async () => undefined),
    stopNpuAudio: jest.fn(),
  };
});

import React from 'react';
import { Platform } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { NpuVoiceCard } from '../../../src/atlasVoice/NpuVoiceCard';
import * as npu from '../../../src/atlasVoice/npuTts';

const originalOS = Platform.OS;
beforeEach(() => {
  Platform.OS = 'android' as typeof Platform.OS;
  npu.useNpuVoiceState.setState({ installed: {}, progress: {}, synthesizing: false, status: null, error: null });
  jest.clearAllMocks();
});
afterEach(() => { Platform.OS = originalOS; });

it('shows a download action, then tests a phrase and reports the NPU result', async () => {
  const view = render(<NpuVoiceCard />);
  expect(view.getByText('Natural voice on the NPU (experimental)')).toBeTruthy();
  fireEvent.press(view.getByTestId('npu-voice-download-outetts-03-1b'));
  await waitFor(() => expect(npu.downloadNpuVoice).toHaveBeenCalledWith('outetts-03-1b'));

  act(() => {
    npu.useNpuVoiceState.setState({ installed: { 'outetts-03-1b': true } });
  });
  fireEvent.press(view.getByTestId('npu-voice-test-outetts-03-1b'));
  await waitFor(() => expect(npu.synthesizeNpuVoice).toHaveBeenCalledWith('outetts-03-1b', npu.NPU_VOICE_TEST_TEXT));
  expect(await view.findByText('Made 1.5 s of speech on the NPU.')).toBeTruthy();
  expect(npu.playNpuAudio).toHaveBeenCalledWith('/cache/npu-voice/test.wav');
});

it('shows download progress and hides the controls on non-mobile platforms', () => {
  act(() => {
    npu.useNpuVoiceState.setState({ progress: { 'qwen3-tts-06b': 0.42 } });
  });
  const view = render(<NpuVoiceCard />);
  expect(view.getByTestId('npu-voice-progress-qwen3-tts-06b')).toBeTruthy();
  expect(view.getByText('42%')).toBeTruthy();
  view.unmount();

  Platform.OS = 'web' as typeof Platform.OS;
  expect(render(<NpuVoiceCard />).queryByTestId('npu-voice-card')).toBeNull();
});

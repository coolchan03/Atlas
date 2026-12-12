/**
 * A speech model that is on the phone but was downloaded outside the store (for example from the Download Manager) must be
 * recognised, so phone call mode and voice input stop asking for a download.
 */
jest.mock('../../../src/services/whisperService', () => ({
  whisperService: { isModelDownloaded: jest.fn(async (id: string) => id === 'tiny') },
  WHISPER_MODELS: [
    { id: 'tiny.en', lang: 'en' },
    { id: 'tiny', lang: 'multi' },
    { id: 'base', lang: 'multi' },
  ],
}));

import { useWhisperStore } from '../../../src/stores/whisperStore';

describe('speech model presence', () => {
  beforeEach(() => {
    useWhisperStore.setState({ downloadedModelId: null, presentModelIds: [], isModelLoaded: false });
  });

  it('adopts a downloaded multilingual tiny model when none is active', async () => {
    await useWhisperStore.getState().refreshPresentModels();
    expect(useWhisperStore.getState().presentModelIds).toEqual(['tiny']);
    expect(useWhisperStore.getState().downloadedModelId).toBe('tiny');
  });

  it('keeps an active model that is still on disk', async () => {
    useWhisperStore.setState({ downloadedModelId: 'tiny', isModelLoaded: true });
    await useWhisperStore.getState().refreshPresentModels();
    expect(useWhisperStore.getState().downloadedModelId).toBe('tiny');
    expect(useWhisperStore.getState().isModelLoaded).toBe(true);
  });

  it('clears the active model when its file is gone and nothing else is present', async () => {
    useWhisperStore.setState({ downloadedModelId: 'base', isModelLoaded: true });
    await useWhisperStore.getState().refreshPresentModels();
    expect(useWhisperStore.getState().downloadedModelId).toBe('tiny');
    expect(useWhisperStore.getState().isModelLoaded).toBe(false);
  });
});

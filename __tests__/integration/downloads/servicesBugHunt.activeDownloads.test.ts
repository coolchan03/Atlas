import AsyncStorage from '@react-native-async-storage/async-storage';
import { hydrateDownloadStore } from '../../../src/services/downloadHydration';
import { loadActiveDownloads, saveActiveDownloads } from '../../../src/services/activeDownloadPersistence';
import { useDownloadStore } from '../../../src/stores/downloadStore';

jest.mock('../../../src/services/backgroundDownloadService', () => ({
  backgroundDownloadService: { isAvailable: jest.fn(), getActiveDownloads: jest.fn() },
}));

const { backgroundDownloadService } = jest.requireMock('../../../src/services/backgroundDownloadService');

const inflight = {
  downloadId: 'dl-inflight',
  modelId: 'author/model',
  modelKey: 'author/model/model.gguf',
  fileName: 'model.gguf',
  quantization: 'Q4_K_M',
  modelType: 'text' as const,
  status: 'running' as const,
  bytesDownloaded: 500,
  totalBytes: 1000,
  combinedTotalBytes: 1000,
  progress: 0.5,
  createdAt: 1000,
};

beforeEach(async () => {
  jest.clearAllMocks();
  useDownloadStore.setState({ downloads: {}, downloadIdIndex: {} });
  await AsyncStorage.clear();
});

describe('services bug hunt: in-flight download snapshot', () => {
  it('clears a stale snapshot after stranding the interrupted download as failed', async () => {
    await saveActiveDownloads([inflight]);
    backgroundDownloadService.isAvailable.mockReturnValue(true);
    backgroundDownloadService.getActiveDownloads.mockResolvedValue([]);

    await hydrateDownloadStore();

    expect(useDownloadStore.getState().downloads[inflight.modelKey].status).toBe('failed');
    await expect(loadActiveDownloads()).resolves.toEqual([]);
  });

  it('saves the downloads that are still running after hydration', async () => {
    backgroundDownloadService.isAvailable.mockReturnValue(true);
    backgroundDownloadService.getActiveDownloads.mockResolvedValue([
      { downloadId: 'dl-live', modelKey: inflight.modelKey, modelId: inflight.modelId, fileName: inflight.fileName, quantization: 'Q4_K_M', modelType: 'text', status: 'running', bytesDownloaded: 400, totalBytes: 1000, combinedTotalBytes: 1000, createdAt: 1000 },
    ]);

    await hydrateDownloadStore();

    const saved = await loadActiveDownloads();
    expect(saved).toHaveLength(1);
    expect(saved[0].downloadId).toBe('dl-live');
  });
});

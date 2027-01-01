/** Image retry must fail loudly when the saved download details are missing instead of silently doing nothing. */
const mockCancelDownload = jest.fn<Promise<void>, unknown[]>(async () => undefined);
const mockGetActiveDownloads = jest.fn<Promise<Array<{ downloadId: string; status: string }>>, []>(async () => []);
const mockStartProgressPolling = jest.fn();
const mockProceedWithDownload = jest.fn<Promise<void>, unknown[]>(async () => undefined);
const mockResumeImageDownload = jest.fn<Promise<void>, unknown[]>(async () => undefined);

jest.mock('../../../../src/services', () => ({
  backgroundDownloadService: {
    cancelDownload: (...args: unknown[]) => mockCancelDownload(...args),
    getActiveDownloads: () => mockGetActiveDownloads(),
    startProgressPolling: () => mockStartProgressPolling(),
  },
}));
jest.mock('../../../../src/stores', () => ({
  useAppStore: {
    getState: () => ({
      addDownloadedImageModel: jest.fn(), activeImageModelId: null, setActiveImageModelId: jest.fn(),
      onboardingChecklist: { triedImageGen: false },
    }),
  },
}));
jest.mock('../../../../src/screens/ModelsScreen/imageDownloadActions', () => ({
  proceedWithDownload: (...args: unknown[]) => mockProceedWithDownload(...args),
}));
jest.mock('../../../../src/screens/ModelsScreen/imageDescriptor', () => ({
  imageDescriptorFromMetadata: (id: string, metadata: unknown) => ({ id, metadata }),
}));
jest.mock('../../../../src/screens/ModelsScreen/imageDownloadResume', () => ({
  resumeImageDownload: (...args: unknown[]) => mockResumeImageDownload(...args),
}));
jest.mock('../../../../src/utils/logger', () => ({
  __esModule: true, default: { log: jest.fn(), error: jest.fn(), warn: jest.fn() },
}));

import { parseEntryMetadata, retryImageDownload } from '../../../../src/screens/DownloadManagerScreen/retryHandlers';

const item = {
  type: 'active' as const, modelType: 'image' as const, downloadId: 'd1', modelId: 'image:sdxl', fileName: 'model.zip',
  author: 'a', quantization: '', fileSize: 100, bytesDownloaded: 0, progress: 0, status: 'failed',
};
const entry = (metadataJson?: string) => ({
  modelKey: 'image:sdxl', modelId: 'image:sdxl', downloadId: 'd1', fileName: 'model.zip', bytesDownloaded: 0,
  totalBytes: 100, combinedTotalBytes: 100, status: 'failed', metadataJson,
}) as never;

beforeEach(() => {
  jest.clearAllMocks();
  mockGetActiveDownloads.mockResolvedValue([]);
});

it('parses metadata safely and returns null on missing or broken JSON', () => {
  expect(parseEntryMetadata(entry())).toBeNull();
  expect(parseEntryMetadata(entry('{bad'))).toBeNull();
  expect(parseEntryMetadata(entry('{"imageDownloadType":"zip"}'))).toEqual({ imageDownloadType: 'zip' });
});

it('rejects a corrupt record instead of pretending the retry started', async () => {
  await expect(retryImageDownload(item, entry('{bad'), jest.fn())).rejects.toThrow(/download details could not be read/i);
  expect(mockProceedWithDownload).not.toHaveBeenCalled();
  expect(mockStartProgressPolling).not.toHaveBeenCalled();
});

it('rejects a zip record with no download link', async () => {
  await expect(retryImageDownload(item, entry('{"imageDownloadType":"zip"}'), jest.fn())).rejects.toThrow(/download link is missing/i);
  expect(mockProceedWithDownload).not.toHaveBeenCalled();
});

it('rejects when the download record is gone', async () => {
  await expect(retryImageDownload(item, undefined, jest.fn())).rejects.toThrow(/download record is missing/i);
  expect(mockStartProgressPolling).not.toHaveBeenCalled();
});

it('cancels the stale row and starts a fresh download for a valid failed image', async () => {
  const meta = JSON.stringify({ imageDownloadType: 'zip', imageModelDownloadUrl: 'https://example.com/model.zip' });
  await retryImageDownload(item, entry(meta), jest.fn());
  expect(mockCancelDownload).toHaveBeenCalledWith('d1');
  expect(mockProceedWithDownload).toHaveBeenCalledTimes(1);
  expect(mockStartProgressPolling).toHaveBeenCalledTimes(1);
});

it('resumes finalization when all bytes are already present', async () => {
  const meta = JSON.stringify({ imageDownloadType: 'zip', imageModelDownloadUrl: 'https://example.com/model.zip' });
  await retryImageDownload({ ...item, bytesDownloaded: 100, status: 'processing' }, entry(meta), jest.fn());
  expect(mockResumeImageDownload).toHaveBeenCalledTimes(1);
  expect(mockProceedWithDownload).not.toHaveBeenCalled();
  expect(mockCancelDownload).not.toHaveBeenCalled();
});

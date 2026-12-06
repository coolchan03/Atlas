import { startModelDownload } from '../../../src/services/startModelDownload';
import { useDownloadStore } from '../../../src/stores/downloadStore';
import { modelManager } from '../../../src/services/modelManager';

describe('downloading a split model', () => {
  it('refuses it with the way forward and starts nothing', async () => {
    const start = jest.spyOn(modelManager, 'downloadModelBackground');
    const onError = jest.fn();
    await startModelDownload('org/split-model-GGUF', {
      name: 'split-Q4_K_M-00001-of-00002.gguf', size: 200, quantization: 'Q4_K_M', downloadUrl: 'https://x/1',
      shards: [
        { name: 'split-Q4_K_M-00001-of-00002.gguf', size: 100, downloadUrl: 'https://x/1' },
        { name: 'split-Q4_K_M-00002-of-00002.gguf', size: 100, downloadUrl: 'https://x/2' },
      ],
    }, { onError });
    expect(onError.mock.calls[0][0].message).toMatch(/split into 2 parts/);
    expect(start).not.toHaveBeenCalled();
    expect(Object.keys(useDownloadStore.getState().downloads)).toHaveLength(0);
    start.mockRestore();
  });
});

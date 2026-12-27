/** F12: deleting an installed model does the same cleanup everywhere and always asks first. */
import { Alert } from 'react-native';
import type { DownloadedModel } from '../../../src/types';

const mockUnload: jest.Mock<Promise<void>, unknown[]> = jest.fn(async () => undefined);
const mockDelete: jest.Mock<Promise<void>, unknown[]> = jest.fn(async () => undefined);
const mockDownloadRemove: jest.Mock<Promise<unknown>, unknown[]> = jest.fn(async () => undefined);
const mockRemoveDownloadedModel = jest.fn();

jest.mock('../../../src/services/activeModelService', () => ({
  activeModelService: { unloadTextModel: (...args: unknown[]) => mockUnload(...args) },
}));
jest.mock('../../../src/services/modelManager', () => ({
  modelManager: { deleteModel: (...args: unknown[]) => mockDelete(...args) },
}));
jest.mock('../../../src/services/modelDownloadService', () => ({
  modelDownloadService: { remove: (...args: unknown[]) => mockDownloadRemove(...args) },
}));
jest.mock('../../../src/stores/appStore', () => ({
  useAppStore: { getState: () => ({ removeDownloadedModel: (id: string) => mockRemoveDownloadedModel(id) }) },
}));

import { confirmDeleteInstalledTextModel, deleteInstalledTextModel, modelSizeBytes } from '../../../src/modelManager/modelActions';
import { useModelTierOverrides } from '../../../src/services/models/modelTierOverrides';

const llama: DownloadedModel = {
  id: 'm1', name: 'Small chat', author: 'test', filePath: '/models/m1.gguf', fileName: 'm1.gguf',
  fileSize: 1_000_000_000, mmProjFileSize: 100_000_000, quantization: 'Q4_K_M', downloadedAt: '2026-01-01', engine: 'llama',
};
const lite: DownloadedModel = {
  id: 'm2', name: 'Phone model', author: 'test', filePath: '/models/m2.litertlm', fileName: 'm2.litertlm',
  fileSize: 500_000_000, quantization: 'mixed', downloadedAt: '2026-01-01', engine: 'litert', liteRTVision: false,
};

beforeEach(async () => {
  jest.clearAllMocks();
  await useModelTierOverrides.getState().clearOverrides();
});

describe('installed model actions (F12)', () => {
  it('sizes a model with its vision file and a LiteRT model without one', () => {
    expect(modelSizeBytes(llama)).toBe(1_100_000_000);
    expect(modelSizeBytes(lite)).toBe(500_000_000);
  });

  it('unloads the active model, deletes it and clears its download record and tier override', async () => {
    await useModelTierOverrides.getState().setOverride('m1', 'small');
    await deleteInstalledTextModel({ model: llama, activeId: 'm1' });
    expect(mockUnload).toHaveBeenCalledTimes(1);
    expect(mockDelete).toHaveBeenCalledWith('m1');
    expect(mockRemoveDownloadedModel).toHaveBeenCalledWith('m1');
    expect(mockDownloadRemove).toHaveBeenCalledWith('text:m1');
    expect(useModelTierOverrides.getState().overrides.m1).toBeUndefined();

    await deleteInstalledTextModel({ model: lite, activeId: 'm1' });
    expect(mockUnload).toHaveBeenCalledTimes(1);
    expect(mockDelete).toHaveBeenCalledWith('m2');
  });

  it('asks before deleting and reports a failure without claiming success', async () => {
    let pressed: (() => void) | undefined;
    const alert = jest.spyOn(Alert, 'alert').mockImplementation((_title: string, _message?: string, buttons?: Array<{ text?: string; onPress?: () => void }>) => {
      pressed = buttons?.find((button) => button.text === 'Delete')?.onPress;
    });
    const onDeleted = jest.fn();
    const onError = jest.fn();
    confirmDeleteInstalledTextModel({ model: llama, activeId: 'other', onDeleted, onError });
    expect(alert).toHaveBeenCalledWith('Delete model?', expect.stringContaining('1.0 GB'), expect.any(Array));
    pressed?.();
    await new Promise((resolve) => setImmediate(resolve));
    expect(mockDelete).toHaveBeenCalledWith('m1');
    expect(onDeleted).toHaveBeenCalledTimes(1);
    expect(onError).not.toHaveBeenCalled();
    expect(mockUnload).not.toHaveBeenCalled();

    mockDelete.mockRejectedValueOnce(new Error('file is in use'));
    confirmDeleteInstalledTextModel({ model: lite, onError });
    pressed?.();
    await new Promise((resolve) => setImmediate(resolve));
    expect(onError).toHaveBeenCalledWith('file is in use');
    alert.mockRestore();
  });
});

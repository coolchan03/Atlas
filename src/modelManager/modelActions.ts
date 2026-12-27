/**
 * Shared actions for installed text models. Both the Models hub and the files screen call these,
 * so deleting a model has the same result everywhere: unload it if loaded, remove the files and
 * download record, clear its saved tool-budget override, and refresh the installed list.
 */
import { Alert } from 'react-native';
import type { DownloadedModel } from '../types';
import { formatBytes } from '../utils/formatBytes';

/** Bytes on disk for a model and its attached vision file. */
export function modelSizeBytes(model: DownloadedModel): number {
  const vision = 'mmProjFileSize' in model ? model.mmProjFileSize ?? 0 : 0;
  return (model.fileSize || 0) + vision;
}

export interface DeleteInstalledModelInput {
  model: DownloadedModel;
  activeId?: string | null;
}

/** Removes an installed text model and every per-model record tied to it. */
export async function deleteInstalledTextModel(input: DeleteInstalledModelInput): Promise<void> {
  const { model, activeId } = input;
  if (activeId === model.id) {
    const active = require('../services/activeModelService') as typeof import('../services/activeModelService');
    try { await active.activeModelService.unloadTextModel(); } catch { /* the model was not loaded */ }
  }
  const manager = require('../services/modelManager') as typeof import('../services/modelManager');
  await manager.modelManager.deleteModel(model.id);
  const app = require('../stores/appStore') as typeof import('../stores/appStore');
  app.useAppStore.getState().removeDownloadedModel(model.id);
  try {
    const downloads = require('../services/modelDownloadService') as typeof import('../services/modelDownloadService');
    const ids = require('../services/modelDownloadService/uniformId') as typeof import('../services/modelDownloadService/uniformId');
    await downloads.modelDownloadService.remove(ids.uniformDownloadId('text', model.id));
  } catch { /* no download record to remove */ }
  try {
    const tiers = require('../services/models/modelTierOverrides') as typeof import('../services/models/modelTierOverrides');
    await tiers.useModelTierOverrides.getState().setOverride(model.id, null);
  } catch { /* no saved override to clear */ }
}

export interface ConfirmDeleteInput extends DeleteInstalledModelInput {
  onDeleted?: () => void;
  onError: (message: string) => void;
}

/** Asks the person, then deletes one installed model. The same question and result on every screen. */
export function confirmDeleteInstalledTextModel(input: ConfirmDeleteInput): void {
  const { model, activeId, onDeleted, onError } = input;
  const size = modelSizeBytes(model);
  const message = size > 0
    ? `${model.name} (${formatBytes(size)}) will be removed from this device.`
    : `${model.name} will be removed from this device.`;
  Alert.alert('Delete model?', message, [
    { text: 'Cancel', style: 'cancel' },
    {
      text: 'Delete',
      style: 'destructive',
      onPress: () => {
        void deleteInstalledTextModel({ model, ...(activeId !== undefined ? { activeId } : {}) })
          .then(() => onDeleted?.())
          .catch((error: unknown) => onError(error instanceof Error ? error.message : String(error)));
      },
    },
  ]);
}

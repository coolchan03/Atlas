/**
 * Safe removal of a downloaded text model: release the engine, delete the files and saved list entry, then clear the
 * download record. A failed download-record removal is retried and reconciled so a restart cannot bring back a model
 * that is no longer on the device. Every side effect is injected so the rules can be tested without a device.
 */
import { uniformDownloadId } from '../services/modelDownloadService/uniformId';

export interface TextModelRemovalDeps {
  /** True when the model is selected or loaded and must be unloaded first. */
  inUse: (modelId: string) => boolean;
  /** Release the text engine. A rejection stops the deletion. */
  unload: () => Promise<void>;
  /** True while the app still reports the model as selected or loaded. */
  stillLoaded: (modelId: string) => boolean;
  /** True while the saved model list still contains the model. */
  stillSaved: (modelId: string) => Promise<boolean>;
  /** Delete the model files and its saved-list entry. */
  removeModel: (modelId: string) => Promise<void>;
  /** Remove the download record for this model (uniform id). */
  removeDownloadRecord: (modelId: string) => Promise<void>;
  /** Remaining download-record ids, for example "text:org/repo/file.gguf". */
  downloadRecordIds: () => Promise<string[]>;
  /** Cancel or forget a local download record that the download service could not remove. */
  reconcileDownloadRecord: (modelId: string) => Promise<void>;
  /** Remove the model row from the live app list. */
  forgetFromApp: (modelId: string) => void;
  /** The uniform download id for a text model. */
  recordId: (modelId: string) => string;
}

export interface TextModelRemovalResult {
  /** True when the download record needed a retry or local reconciliation. */
  reconciled: boolean;
}

async function stillSavedOrUnknown(deps: TextModelRemovalDeps, modelId: string): Promise<boolean> {
  try { return await deps.stillSaved(modelId); } catch { return true; }
}

async function recordPresent(deps: TextModelRemovalDeps, recordId: string): Promise<boolean> {
  try { return (await deps.downloadRecordIds()).includes(recordId); } catch { return true; }
}

/**
 * Removes one text model. The engine must be released first (an unload error or a model that is still loaded stops
 * the deletion). Files are deleted and verified. A download record that is still present is retried, then reconciled
 * locally; a record that still cannot be cleared is reported as an error so the caller does not show a false success.
 */
export async function removeTextModel(modelId: string, deps: TextModelRemovalDeps): Promise<TextModelRemovalResult> {
  if (deps.inUse(modelId)) {
    await deps.unload();
    if (deps.stillLoaded(modelId)) throw new Error('The model is still loaded. Close the chat that uses it and try again.');
  }
  const recordId = deps.recordId(modelId);
  let recordTrouble = false;
  try { await deps.removeDownloadRecord(modelId); } catch { recordTrouble = true; }

  if (await stillSavedOrUnknown(deps, modelId)) {
    await deps.removeModel(modelId);
    if (await stillSavedOrUnknown(deps, modelId)) throw new Error('The model files could not be removed. Try again.');
  }
  deps.forgetFromApp(modelId);

  let remaining = await recordPresent(deps, recordId);
  if (remaining) {
    recordTrouble = true;
    try { await deps.removeDownloadRecord(modelId); } catch { /* verified below and reconciled next */ }
    remaining = await recordPresent(deps, recordId);
  }
  if (remaining) {
    try { await deps.reconcileDownloadRecord(modelId); } catch { /* verified below */ }
    remaining = await recordPresent(deps, recordId);
  }
  if (remaining) {
    throw new Error('The model was removed, but its download record is still present. Open Download Manager and remove the stale entry, then try again.');
  }
  return { reconciled: recordTrouble };
}

/** The real device services for removing a downloaded text model. */
export function defaultTextModelRemovalDeps(): TextModelRemovalDeps {
  const app = () => require('../stores').useAppStore.getState();
  return {
    inUse: (id) => app().activeModelId === id || app().loadedTextModelId === id,
    unload: () => require('../services/activeModelService').activeModelService.unloadTextModel(),
    stillLoaded: (id) => app().activeModelId === id || app().loadedTextModelId === id,
    stillSaved: async (id) => (await require('../services').modelManager.getDownloadedModels()).some((m: { id: string }) => m.id === id),
    removeModel: (id) => require('../services').modelManager.deleteModel(id),
    removeDownloadRecord: async (id) => {
      await require('../services/modelDownloadService').modelDownloadService.remove(uniformDownloadId('text', id));
    },
    downloadRecordIds: async () => (await require('../services/modelDownloadService').modelDownloadService.list()).map((d: { id: string }) => d.id),
    reconcileDownloadRecord: async (id) => {
      const { useDownloadStore } = require('../stores/downloadStore');
      const manager = require('../services').modelManager;
      const entry = useDownloadStore.getState().downloads[id];
      if (entry?.downloadId) await manager.cancelBackgroundDownload(entry.downloadId).catch(() => undefined);
      if (entry?.mmProjDownloadId) await manager.cancelBackgroundDownload(entry.mmProjDownloadId).catch(() => undefined);
      useDownloadStore.getState().remove(id);
      await require('../services/modelDownloadService').modelDownloadService.remove(uniformDownloadId('text', id)).catch(() => undefined);
    },
    forgetFromApp: (id) => app().removeDownloadedModel(id),
    recordId: (id) => uniformDownloadId('text', id),
  };
}

/** Removes a downloaded text model with the real device services. */
export async function deleteTextModel(modelId: string): Promise<TextModelRemovalResult> {
  return removeTextModel(modelId, defaultTextModelRemovalDeps());
}

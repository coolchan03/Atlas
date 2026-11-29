/**
 * The vision projector (the "picture file" a model needs to read images) can be archived to save a decision for later. When the person
 * then attaches a picture, the app offers to bring it back. Bringing it back means reconnecting the file to the model and loading the
 * model again, because a model reads its projector only while loading. This module owns both questions (is there an archived projector,
 * and "restore it and reload") so the chat screen only asks and shows the result.
 */
import { modelManager } from './modelManager';
import { activeModelService } from './activeModelService';
import { activeLocalTextCapabilities } from './engines';
import { useAppStore } from '../stores';
import type { DownloadedModel } from '../types';

/** True when the model is a local llama model whose vision file has been set aside (archived) and not yet restored. */
export function hasArchivedVision(model: DownloadedModel | null | undefined): boolean {
  return !!model && model.engine === 'llama' && !!model.archivedAttachments?.vision && !model.mmProjPath;
}

export const ARCHIVED_VISION_TITLE = 'Restore the vision file?';
export const ARCHIVED_VISION_MESSAGE = 'This model\'s vision file is archived, so it cannot read pictures yet.\n\nRestoring it reconnects the file, then the model has to be unloaded and loaded again. That takes a moment and any reply in progress is stopped.';

/**
 * Reconnects the archived vision file and reloads the model so it is used. Returns whether the model can now read pictures. Throws a
 * readable message when the file is gone from the phone or the reload fails; the file stays archived in the first case.
 */
export async function restoreVisionAndReload(modelId: string, reload: () => Promise<void>): Promise<boolean> {
  await modelManager.restoreAttachment(modelId, 'vision');
  if (activeModelService.getActiveModels().text.isLoaded || useAppStore.getState().activeModelId === modelId) await reload();
  const fresh = useAppStore.getState().downloadedModels.find((m) => m.id === modelId);
  return activeLocalTextCapabilities(fresh).vision;
}

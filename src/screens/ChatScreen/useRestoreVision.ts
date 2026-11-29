import { useCallback } from 'react';
import type { DownloadedModel } from '../../types';
import { hasArchivedVision, restoreVisionAndReload } from '../../services/visionProjector';

/** Attaching a picture to a model whose vision file is archived: bring the file back and reload the model (the person was warned first). */
export function useRestoreVision(model: { id: string | null; isRemote: boolean; local?: DownloadedModel }, reload: () => Promise<void>, setSupportsVision: (v: boolean) => void) {
  const { id, isRemote } = model;
  const restoreVision = useCallback(async () => {
    if (!id || isRemote) return;
    setSupportsVision(await restoreVisionAndReload(id, reload));
  }, [id, isRemote, reload, setSupportsVision]);
  return { visionArchived: !isRemote && hasArchivedVision(model.local), restoreVision };
}

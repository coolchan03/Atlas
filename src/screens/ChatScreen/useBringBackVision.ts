import { useMemo } from 'react';
import type { DownloadedModel } from '../../types';
import { visionCanComeBack, reloadWithVision } from '../../services/visionComeback';
import { showToast } from '../../utils/toast';

/**
 * The picture button's way back to vision: when the model's vision file was switched off, archived or detached, it comes back on and the
 * model is loaded again with it (the person agrees first, in the chat input's notice). Undefined when there is nothing to bring back.
 */
export function useBringBackVision(model: DownloadedModel | null | undefined, isRemote: boolean): (() => Promise<boolean>) | undefined {
  return useMemo(() => {
    if (isRemote || !model || !visionCanComeBack(model)) return undefined;
    const id = model.id;
    return async () => {
      const result = await reloadWithVision(id);
      if (!result.ok && result.message) showToast(result.message);
      return result.ok;
    };
  }, [model, isRemote]);
}

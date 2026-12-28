import { ensureTextModel } from '../../atlasTools/models';
import * as engines from '../../services/engines';
import { useAppStore } from '../../stores';

/** Loads a text model for a rewrite, unless a remote text model is already handling the work. */
export async function prepareImproveModel(onStatus: (status: string) => void): Promise<void> {
  const state: any = useAppStore.getState?.() ?? {};
  const hasLocal = (state.downloadedModels?.length ?? 0) > 0;
  const remoteActive = typeof engines.isRemoteTextModelActive === 'function' && engines.isRemoteTextModelActive();
  if (!hasLocal && remoteActive) return;
  await ensureTextModel(null, onStatus);
}

/** True when the failure means no text model can run the rewrite right now. */
export function isModelUnavailableError(message: string): boolean {
  return /no model downloaded|no text model|download a text model|model is no longer downloaded|not downloaded/i.test(message);
}

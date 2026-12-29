import { ensureTextModel } from '../../atlasTools/models';
import * as engines from '../../services/engines';

/** True when a rewrite can run now: a remote text model is active, or any local text model is already loaded. */
export function hasReadyTextModel(): boolean {
  const remoteActive = typeof engines.isRemoteTextModelActive === 'function' && engines.isRemoteTextModelActive();
  const localLoaded = typeof engines.isAnyTextModelLoaded === 'function' && engines.isAnyTextModelLoaded();
  return remoteActive || localLoaded;
}

/**
 * Loads a text model for a rewrite only when no remote model or loaded local model can do the work.
 * A downloaded but idle local model must not replace an active remote model or a model that is already loaded.
 */
export async function prepareImproveModel(onStatus: (status: string) => void): Promise<void> {
  if (hasReadyTextModel()) return;
  await ensureTextModel(null, onStatus);
}

/** True when the failure means no text model can run the rewrite right now. */
export function isModelUnavailableError(message: string): boolean {
  return /no model downloaded|no text model|download a text model|model is no longer downloaded|not downloaded/i.test(message);
}

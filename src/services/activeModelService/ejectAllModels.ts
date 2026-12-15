import { useRemoteServerStore } from '../../stores';
import logger from '../../utils/logger';
import { remoteServerManager } from '../remoteServerManager';
import { modelResidencyManager } from '../modelResidency';

/** Frees local models and sidecars, then disconnects the selected remote model. */
export async function ejectAllModels(
  unloadModels: (keepSelection: boolean) => Promise<{ textUnloaded: boolean; imageUnloaded: boolean }>,
): Promise<{ count: number }> {
  const remote = useRemoteServerStore.getState();
  const hasRemote = !!(remote.activeRemoteTextModelId || remote.activeRemoteImageModelId);
  logger.log(`[MODEL-SM] ejectAll → start hasRemote=${hasRemote}`);
  const results = await unloadModels(true);
  let count = Number(results.textUnloaded) + Number(results.imageUnloaded);
  for (const resident of modelResidencyManager.getResidents()) {
    const ejected = await modelResidencyManager.evictByKey(resident.key);
    logger.log(`[MODEL-SM] ejectAll → sidecar ${resident.type} (${resident.key}) evicted=${ejected}`);
    if (ejected) count += 1;
  }
  if (hasRemote) {
    remoteServerManager.clearActiveRemoteModel();
    count += 1;
  }
  logger.log(`[MODEL-SM] ejectAll → done count=${count}`);
  return { count };
}

import { Platform } from 'react-native';
import { useAppStore } from '../stores/appStore';
import { hardwareService } from '../services/hardware';
import { INFERENCE_BACKENDS, type DownloadedModel } from '../types';
import { automaticBackendForModel } from '../utils/acceleration';
import logger from '../utils/logger';
import { chooseBackend, useAccelRecord } from './accelRecord';
import { useTuned } from './speed';

/**
 * Atlas automatic acceleration policy.
 *
 * - Never overrides a backend the user explicitly picked.
 * - At startup, prefer Android GPU/OpenCL when the device probe says it is available.
 * - NPU/HTP is selected per-model (not blindly at boot) because it is experimental
 *   and only a subset of model families/quantizations benefit from it.
 * - Existing installs are re-evaluated too: the old atlasAccelChecked boolean is kept
 *   only as migration/diagnostic state, not as a permanent "never check again" gate.
 */
export function autoPickAcceleration(): void {
  if (Platform.OS !== 'android') return;

  const run = async () => {
    try {
      const st = useAppStore.getState();
      if (st.settings.backendUserChosen || st.settings.inferenceBackend === INFERENCE_BACKENDS.AUTO) return;

      const capability = await hardwareService.getAccelerationCapability();
      const settings = useAppStore.getState().settings;
      if (settings.backendUserChosen || settings.inferenceBackend === INFERENCE_BACKENDS.AUTO) return;
      const patch: Partial<typeof settings> = { atlasAccelChecked: true };

      if (capability.hasGpu && settings.inferenceBackend === INFERENCE_BACKENDS.CPU) {
        patch.inferenceBackend = INFERENCE_BACKENDS.OPENCL;
        patch.gpuLayers = 99;
        logger.log('[Atlas] Automatic acceleration: GPU/OpenCL selected');
      } else if (!capability.hasGpu && settings.inferenceBackend === INFERENCE_BACKENDS.OPENCL) {
        // Repair a stale automatic OpenCL selection when the current device probe says
        // there is no compatible GPU. Explicit user selections never reach this branch.
        patch.inferenceBackend = INFERENCE_BACKENDS.CPU;
        logger.log('[Atlas] Automatic acceleration: OpenCL unavailable; restored CPU');
      }

      st.updateSettings(patch);
    } catch (error) {
      logger.warn('[Atlas] Automatic acceleration probe failed; keeping current backend:', error);
    }
  };

  const persist: any = (useAppStore as any).persist;
  if (persist?.hasHydrated?.()) void run();
  else persist?.onFinishHydration?.(() => { void run(); });
}

/**
 * Re-evaluate the automatic backend for the exact llama model being loaded.
 * This is where NPU selection belongs because model family + quantization are known.
 */
export async function autoPickAccelerationForModel(model: DownloadedModel): Promise<void> {
  if (Platform.OS !== 'android' || model.engine !== 'llama') return;

  const st = useAppStore.getState();
  if (st.settings.backendUserChosen || st.settings.inferenceBackend === INFERENCE_BACKENDS.AUTO) return;
  // This model's own speed test already chose its backend: leave it, and do not change the global backend under it (that would also change other models).
  if (useTuned.getState().memory[model.id]?.inferenceBackend) return;

  try {
    const capability = await hardwareService.getAccelerationCapability();
    const current = useAppStore.getState();
    if (current.settings.backendUserChosen || current.settings.inferenceBackend === INFERENCE_BACKENDS.AUTO || useTuned.getState().memory[model.id]?.inferenceBackend) return;
    const suggested = automaticBackendForModel(capability, model.name, model.quantization);
    // The hardware rules suggest; what this model has actually done on this phone corrects it (an accelerator that keeps failing, or a slower one).
    const available = [INFERENCE_BACKENDS.CPU, ...(capability.hasGpu ? [INFERENCE_BACKENDS.OPENCL] : []), ...(capability.hasNpu ? [INFERENCE_BACKENDS.HTP] : [])] as string[];
    const choice = chooseBackend({ file: model.filePath, suggested, candidates: available, records: useAccelRecord.getState().byKey });
    const target = choice.backend as typeof suggested;
    if (choice.why) logger.log(`[Atlas] Automatic acceleration for ${model.name} adjusted from what this phone has measured: ${choice.why}`);
    if (target === current.settings.inferenceBackend) return;

    st.updateSettings({
      inferenceBackend: target,
      gpuLayers: target === INFERENCE_BACKENDS.CPU ? current.settings.gpuLayers : 99,
      atlasAccelChecked: true,
    });

    const label = target === INFERENCE_BACKENDS.HTP
      ? 'NPU/HTP'
      : target === INFERENCE_BACKENDS.OPENCL
        ? 'GPU/OpenCL'
        : 'CPU';
    logger.log(`[Atlas] Automatic acceleration for ${model.name}: ${label} (quant=${model.quantization || 'unknown'})`);
  } catch (error) {
    logger.warn('[Atlas] Per-model acceleration probe failed; keeping current backend:', error);
  }
}

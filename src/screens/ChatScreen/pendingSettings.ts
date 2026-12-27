import { effectiveCacheType } from '../../services/llmHelpers';

/**
 * Whether live settings differ from what the loaded model was loaded with — drives the
 * "settings changed, tap to reload" banner. A field only counts as changed when the
 * snapshot actually CAPTURED it: comparing a live value against an `undefined` snapshot
 * field is a false positive, not a change. This happens across engines — the llama loader
 * snapshots only the llama fields (so liteRTBackend/liteRTMaxTokens are undefined), and
 * loadedSettings is persisted, so a relaunch or a llama→LiteRT switch would otherwise pop
 * the banner with nothing changed.
 */
export function computePendingSettings(
  engine: string | undefined,
  settings: Record<string, unknown>,
  loadedSettings: Record<string, unknown> | null | undefined,
): boolean {
  if (!loadedSettings) return false;
  // Pending only if BOTH sides are defined AND differ.
  const changed = (live: unknown, loaded: unknown) => loaded !== undefined && live !== loaded;
  if (engine === 'litert') {
    // Compare the EFFECTIVE token budget (unset = native default 4096) so an
    // undefined→explicit change still flags a reload (mirror of the false-positive fix).
    const liveTokens = (settings.liteRTMaxTokens as number | undefined) ?? 4096;
    const loadedTokens = (loadedSettings.liteRTMaxTokens as number | undefined) ?? 4096;
    return changed(settings.liteRTBackend, loadedSettings.liteRTBackend) ||
           (loadedSettings.liteRTBackend !== undefined && liveTokens !== loadedTokens);
  }
  // Compare the EFFECTIVE cache on BOTH sides (OpenCL + HTP coerce to f16). Comparing the
  // effective live value against the RAW stored value falsely flagged "settings changed"
  // right after every accelerated load (live f16 vs stored q8_0). Symmetric via the single
  // llmHelpers source — also robust to snapshots persisted before this fix.
  const effCache = effectiveCacheType(settings.inferenceBackend as string | undefined, settings.cacheType as string | undefined);
  const loadedEffCache = effectiveCacheType(loadedSettings.inferenceBackend as string | undefined, loadedSettings.cacheType as string | undefined);
  return (
    changed(settings.nThreads, loadedSettings.nThreads) ||
    changed(settings.nBatch, loadedSettings.nBatch) ||
    changed(settings.contextLength, loadedSettings.contextLength) ||
    changed(settings.enableGpu, loadedSettings.enableGpu) ||
    changed(settings.inferenceBackend, loadedSettings.inferenceBackend) ||
    changed(settings.gpuLayers, loadedSettings.gpuLayers) ||
    changed(settings.flashAttn, loadedSettings.flashAttn) ||
    (loadedSettings.cacheType !== undefined && effCache !== loadedEffCache)
  );
}

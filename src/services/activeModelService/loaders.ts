/**
 * Low-level load/unload helpers for ActiveModelService.
 * Extracted to keep index.ts under the max-lines limit.
 */

import { Platform, ToastAndroid } from 'react-native';
import { useAppStore } from '../../stores';
import { DownloadedModel, LlamaDownloadedModel, ONNXImageModel, INFERENCE_BACKENDS } from '../../types';
import { llmService } from '../llm';
import { liteRTService } from '../litert';
import { unloadAllTextEngines } from '../engines';
import { localDreamGeneratorService as onnxImageGeneratorService } from '../localDreamGenerator';
import { modelManager } from '../modelManager';
import { hardwareService } from '../hardware';
import { modelResidencyManager } from '../modelResidency';
import logger from '../../utils/logger';
import { beginLoad, loadWorked, loadFailed } from '../../atlasTools/ctxGuard';
import { nativeLoadGate } from '../nativeLoadGate';
import { warmUpTextModel, hasWarmupHeadroom } from '../modelWarmUp';
import { enterStage, isQuarantined, recordLoadSuccess, recordLoadFailure, recoverFromPreviousRun } from '../loadGuard';
import RNFS from 'react-native-fs';
import { isMMProjFile, mmProjBelongsToModel, pickMmProjForModel } from '../mmproj';
import { isAttachmentActive, mayAutoAttach } from '../modelManager/attachments';

async function scanDirForMmProj(modelFilePath: string): Promise<RNFS.ReadDirResItemT | undefined> {
  const modelDir = modelFilePath.substring(0, modelFilePath.lastIndexOf('/'));
  const modelName = modelFilePath.substring(modelFilePath.lastIndexOf('/') + 1);
  const files = await RNFS.readDir(modelDir);
  const mmProjFiles = files.filter((f: { name: string; isFile: () => boolean }) => f.isFile() && isMMProjFile(f.name));
  const chosen = pickMmProjForModel(modelName, mmProjFiles.map(f => f.name));
  return mmProjFiles.find(f => f.name === chosen);
}

export async function resolveMmProjPath(
  model: LlamaDownloadedModel,
  modelId: string,
): Promise<string | undefined> {
  // A picture file that is switched off, detached or archived is not started and not looked for: the folder scan
  // below would otherwise attach it again behind the user's back.
  if (model.mmProjPath ? !isAttachmentActive(model, 'vision') : !mayAutoAttach(model, 'vision')) return undefined;
  // Fast path: a persisted mmProjPath that still exists AND actually belongs to this model. The old
  // first-match scan could persist a MISMATCHED projector (E2B model → E4B mmproj); without the belongs-to
  // check the fast path would keep returning that stale wrong path forever, so the vision fix never lands on
  // an already-broken install. Validate the stem and re-scan (self-heal) when it doesn't match.
  if (model.mmProjPath && (await RNFS.exists(model.mmProjPath))) {
    const persistedName = model.mmProjPath.substring(model.mmProjPath.lastIndexOf('/') + 1);
    const modelName = model.filePath.substring(model.filePath.lastIndexOf('/') + 1);
    if ((model as any).mmProjManual || modelId.startsWith('local_import/') || mmProjBelongsToModel(modelName, persistedName)) {
      return model.mmProjPath;
    }
    logger.warn(`[LLM] persisted mmproj "${persistedName}" does not belong to model "${modelName}" — rescanning`);
  }

  try {
    const mmProjFile = await scanDirForMmProj(model.filePath);
    if (!mmProjFile) {
      return undefined;
    }

    const { downloadedModels, setDownloadedModels } = useAppStore.getState();
    const updatedModels = downloadedModels.map(m => {
      if (m.id !== modelId) {
        return m;
      }
      return {
        ...m,
        mmProjPath: mmProjFile.path,
        mmProjFileName: mmProjFile.name,
        mmProjFileSize:
          typeof mmProjFile.size === 'string'
            ? Number.parseInt(mmProjFile.size, 10)
            : mmProjFile.size,
        isVisionModel: true,
      };
    });
    setDownloadedModels(updatedModels);
    await modelManager.saveModelWithMmproj(modelId, mmProjFile.path);
    return mmProjFile.path;
  } catch {
    return undefined;
  }
}

// ---------------------------------------------------------------------------
// Text model loader
// ---------------------------------------------------------------------------

export interface TextLoadContext {
  preserveSelection?: boolean;
  model: DownloadedModel;
  modelId: string;
  store: ReturnType<typeof useAppStore.getState>;
  timeoutMs: number;
  loadedTextModelId: string | null;
  /** User forced this load ("Load Anyway"/continue) — skip the conservative native
   *  memory gate so the loader's own fallbacks try instead of a hard block. */
  override?: boolean;
  onLoaded: (modelId: string) => void;
  onError: () => void;
  onFinally: () => void;
}

// Native load timeouts and orphan cleanup share the same gate across all engines.

const fileNameOf = (p: string | undefined): string => String(p ?? '').substring(String(p ?? '').lastIndexOf('/') + 1);

/** One log line per load with what decides whether it fits in time: file, size, the time limit and free memory. No chat content. */
function noteLoadStart(model: DownloadedModel, timeoutMs: number): number {
  let free = 'unknown';
  try { const gb = Number(hardwareService.getAvailableMemoryGB()); if (Number.isFinite(gb) && gb > 0) free = `${gb.toFixed(1)} GB`; } catch { /* no memory info */ }
  logger.log(`[LOAD] ${fileNameOf(model.filePath)}: ${Math.round((Number(model.fileSize) || 0) / (1024 * 1024))} MB, limit ${Math.round(timeoutMs / 1000)} s, free memory ${free}`);
  return Date.now();
}

async function doLoadLiteRTModel(ctx: TextLoadContext): Promise<void> {
  if (ctx.model.engine !== 'litert') {
    throw new Error('doLoadLiteRTModel called with non-LiteRT model');
  }
  const liteRTModel = ctx.model;
  try {
    if (ctx.loadedTextModelId && ctx.loadedTextModelId !== ctx.modelId) {
      await unloadAllTextEngines(); // cross-engine switch → no co-residence (engine set owned by engines.ts)
      ctx.onError();
    }

    const preferredBackend = ctx.store.settings.safeModelLoading ? 'cpu' : ctx.store.settings.liteRTBackend;
    const requested = { modelPath: ctx.model.filePath, backend: `litert-${preferredBackend ?? 'cpu'}`, mtp: false, vision: !!(liteRTModel.liteRTVision || liteRTModel.liteRTAudio) };
    await recoverFromPreviousRun();
    if (isQuarantined(requested)) throw new Error('This LiteRT configuration previously closed Atlantis. Choose CPU or Safe Model Loading, or review crash history before retrying.');

    await beginLoad('litert', ctx.modelId);
    const maxTokens = useAppStore.getState().settings.liteRTMaxTokens ?? 4096;
    const contextScalar = Math.max(1, maxTokens / 4096);
    const baseTimeoutMs = 90_000;
    const timeoutMs = Math.min(Math.ceil(baseTimeoutMs * contextScalar), 180_000);

    let stage: 'init' | 'output-check' = 'init';
    let config = requested;
    await enterStage({ ...config, stage, contextLength: maxTokens });
    try {
      await nativeLoadGate.run(async () => {
        await liteRTService.loadModel(ctx.model.filePath, preferredBackend, { supportsVision: liteRTModel.liteRTVision ?? false, supportsAudio: liteRTModel.liteRTAudio ?? false, maxNumTokens: maxTokens });
        const backend = liteRTService.getActiveBackend();
        config = { ...requested, backend: `litert-${backend ?? preferredBackend ?? 'cpu'}` };
        if ((backend === 'gpu' || backend === 'npu') && ctx.store.settings.warmUpAfterLoad && !ctx.store.settings.safeModelLoading && await hasWarmupHeadroom()) {
          stage = 'output-check';
          await enterStage({ ...config, stage, contextLength: maxTokens });
          await liteRTService.warmup();
        }
      }, { timeoutMs, message: 'LiteRT model load timed out.', cleanup: () => liteRTService.unloadModel(true) });
      await recordLoadSuccess(config);
    } catch (error) {
      if (!/timed out/i.test(String(error))) await recordLoadFailure({ ...config, stage, message: String(error) });
      throw error;
    }

    const actualBackend = liteRTService.getActiveBackend();
    if (preferredBackend === 'gpu' && actualBackend === 'cpu' && maxTokens > 8192 && Platform.OS === 'android') {
      ToastAndroid.showWithGravity(
        `GPU unavailable at ${maxTokens.toLocaleString()} token context. Running on CPU - reduce context length to use GPU.`,
        ToastAndroid.LONG,
        ToastAndroid.BOTTOM,
      );
    }

    // Snapshot the settings that require a full engine reload so the pending-settings
    // banner appears if the user changes them while the model is loaded.
    // Snapshot the RAW setting the banner compares against, NOT the normalized `maxTokens`
    // (`settings.liteRTMaxTokens ?? 4096`): the banner checks `settings.liteRTMaxTokens
    // !== loadedSettings.liteRTMaxTokens`, so if the setting is undefined here we'd store
    // 4096 and it would never equal undefined — a false mismatch that pops the banner the
    // instant a LiteRT model loads, with nothing actually changed.
    ctx.store.setLoadedSettings({
      liteRTBackend: ctx.store.settings.liteRTBackend,
      liteRTMaxTokens: useAppStore.getState().settings.liteRTMaxTokens,
      // Fields not used by LiteRT — set to current values so llama checks don't misfire
      contextLength: ctx.store.settings.contextLength,
      enableGpu: ctx.store.settings.enableGpu,
      gpuLayers: ctx.store.settings.gpuLayers,
      nThreads: ctx.store.settings.nThreads,
      nBatch: ctx.store.settings.nBatch,
      flashAttn: ctx.store.settings.flashAttn,
      cacheType: ctx.store.settings.cacheType,
    });

    await loadWorked('litert', ctx.modelId);
    ctx.onLoaded(ctx.modelId);
    if (!ctx.preserveSelection) ctx.store.setActiveModelId(ctx.modelId);
  } catch (error) {
    ctx.onError();
    // Preserve selection on failed load; a retry after correcting backend settings
    // must not require re-selecting the model or hide the chat composer.
    throw error;
  }
}

/** Atlas: if a bigger memory size (context) broke the load, go back to the last size that worked and try once more. */
/** The MTP options of a model, only the ones it has (so a model without MTP loads exactly as before). */
function mtpOptions(model: DownloadedModel): { draftPath?: string; embeddedMtp?: boolean } {
  if (model.engine !== 'llama') return {};
  // A draft file that is switched off stays attached but is not handed to the engine, so no draft runtime or memory is set up.
  const draftOn = model.draftPath && isAttachmentActive(model, 'draft');
  return { ...(draftOn ? { draftPath: model.draftPath } : {}), ...(model.embeddedMtp ? { embeddedMtp: true } : {}) };
}

/** The attached parts the user has switched off for this model, so the load report can say why they are not running. */
function switchedOffOption(model: LlamaDownloadedModel): { switchedOff?: { vision?: boolean; mtp?: boolean } } {
  const switchedOff = {
    ...(model.mmProjPath && model.mmProjDisabled ? { vision: true } : {}),
    ...(model.draftPath && model.draftDisabled ? { mtp: true } : {}),
  };
  // Left out entirely when nothing is switched off, so a model with no disabled parts loads exactly as it always did.
  return Object.keys(switchedOff).length ? { switchedOff } : {};
}

export async function doLoadTextModel(ctx: TextLoadContext): Promise<void> {
  const engine = ctx.model.engine === 'litert' ? 'litert' : 'llama';
  try {
    nativeLoadGate.assertIdle();
    return await (engine === 'litert' ? doLoadLiteRTModel(ctx) : doLoadTextModelOnce(ctx));
  } catch (error) {
    const back = await loadFailed(engine, ctx.modelId);
    // A timeout does not mean native code has stopped. Never immediately retry it.
    if (back === null || /timed out/i.test(String(error))) throw error;
    return await (engine === 'litert' ? doLoadLiteRTModel(ctx) : doLoadTextModelOnce(ctx));
  } finally {
    ctx.onFinally();
  }
}

async function doLoadTextModelOnce(ctx: TextLoadContext): Promise<void> {
  const model = ctx.model;
  if (model.engine === 'litert') return doLoadLiteRTModel(ctx);

  try {
    if (ctx.loadedTextModelId && ctx.loadedTextModelId !== ctx.modelId) {
      await unloadAllTextEngines(); // cross-engine switch → no co-residence (engine set owned by engines.ts)
      ctx.onError(); // resets loadedTextModelId to null before reassignment
    }

    const mmProjPath = await resolveMmProjPath(model, ctx.modelId);
    await beginLoad('llama', ctx.modelId);
    const began = noteLoadStart(model, ctx.timeoutMs);

    await nativeLoadGate.run(async () => {
      await llmService.loadModel(ctx.model.filePath, mmProjPath, { override: ctx.override, ...mtpOptions(ctx.model), ...switchedOffOption(model), ...(useAppStore.getState().settings.visionOnDemand ? { deferVision: true } : {}) });
      // Do not publish readiness until optional accelerator initialization has finished.
      if (ctx.store.settings.warmUpAfterLoad && !ctx.store.settings.safeModelLoading) await warmUpTextModel();
    }, {
      timeoutMs: ctx.timeoutMs,
      message: `Text model loading timed out after ${ctx.timeoutMs / 1000}s. Try a smaller model or reduce context length in settings.`,
      abandon: () => llmService.abandonPendingLoad(),
      cleanup: () => llmService.unloadModel(),
    });
    const multimodalSupport = llmService.getMultimodalSupport();

    // If the model had a pre-existing stored mmproj link but the native layer rejected it
    // (incompatible file), clear it so the eye icon reappears for repair.
    // Only applies when the link was already persisted before this load attempt — not
    // when resolveMmProjPath just discovered the file via directory scan.
    // The Vulkan engine is text only by design, so it reports no picture support for a model whose
    // picture file is fine: leave the link in place for the engines that can use it.
    const onVulkan = /vulkan/i.test(llmService.getGpuInfo?.()?.gpuBackend ?? '');
    // A picture file that was left out on purpose (Safe Model Loading, a crash last time, switched off) is not a broken
    // link: only forget the association when the engine really tried it and could not use it.
    const visionLeftOut = !!llmService.getLoadReport?.()?.vision.skippedBecause && llmService.getLoadReport?.()?.vision.skippedBecause !== 'the engine could not start it';
    if (model.mmProjPath && isAttachmentActive(model, 'vision') && !multimodalSupport?.vision && !onVulkan && !visionLeftOut) {
      await modelManager.clearMmProjLink(ctx.modelId);
    }

    await loadWorked('llama', ctx.modelId);
    logger.log(`[LOAD] ${fileNameOf(model.filePath)} ready in ${Date.now() - began} ms on ${llmService.getSelectedBackend?.() ?? 'unknown'}`);
    // Capture settings that require model reload (read fresh: the memory-size guard may have changed them)
    const settings = useAppStore.getState().settings;
    const reloadSettings = {
      enableGpu: settings.enableGpu,
      inferenceBackend: settings.inferenceBackend,
      gpuLayers: settings.gpuLayers,
      nThreads: settings.nThreads,
      nBatch: settings.nBatch,
      contextLength: settings.contextLength,
      flashAttn: settings.flashAttn,
      // Store the effective cache type (f16 may be forced for OpenCL) so the
      // banner doesn't show a false mismatch when the user setting differs.
      cacheType: settings.inferenceBackend === INFERENCE_BACKENDS.OPENCL ? 'f16' : settings.cacheType,
    };
    ctx.store.setLoadedSettings(reloadSettings);

    ctx.onLoaded(ctx.modelId);
    if (!ctx.preserveSelection) ctx.store.setActiveModelId(ctx.modelId);
  } catch (error) {
    ctx.onError();
    // Preserve selection on failed load; a retry after correcting backend settings
    // must not require re-selecting the model or hide the chat composer.
    throw error;
  }
}

// ---------------------------------------------------------------------------
// Image model loader
// ---------------------------------------------------------------------------

export interface ImageLoadContext {
  model: ONNXImageModel;
  modelId: string;
  imageThreads: number;
  needsThreadReload: boolean;
  cpuOnly: boolean;
  /** iOS Core ML: prefer the GPU over the Neural Engine (chosen by RAM tier). */
  preferGpu: boolean;
  store: ReturnType<typeof useAppStore.getState>;
  timeoutMs: number;
  loadedImageModelId: string | null;
  onLoaded: (modelId: string, threads: number) => void;
  onError: () => void;
  onFinally: () => void;
}

export async function doLoadImageModel(ctx: ImageLoadContext): Promise<void> {
  try {
    nativeLoadGate.assertIdle();
    if (
      ctx.loadedImageModelId &&
      (ctx.loadedImageModelId !== ctx.modelId || ctx.needsThreadReload)
    ) {
      await onnxImageGeneratorService.unloadModel();
      ctx.onError(); // resets loadedImageModelId/threads to null
    }

    await nativeLoadGate.run(async () => { await onnxImageGeneratorService.loadModel(
      ctx.model.modelPath,
      ctx.imageThreads,
      {
        backend: ctx.model.backend === 'sdcpp' ? 'sdcpp' : (ctx.cpuOnly ? 'mnn' : (ctx.model.backend === 'mnn' || ctx.model.backend === 'qnn' ? ctx.model.backend : 'auto')),
        cpuOnly: ctx.cpuOnly,
        attentionVariant: ctx.model.attentionVariant,
        preferGpu: ctx.preferGpu,
      },
    ); }, {
      timeoutMs: ctx.timeoutMs,
      message: 'Image model loading timed out',
      cleanup: async () => {
        if (!await onnxImageGeneratorService.unloadModel()) throw new Error('Image model release failed.');
      },
    });

    ctx.onLoaded(ctx.modelId, ctx.imageThreads);
    ctx.store.setActiveImageModelId(ctx.modelId);
  } catch (error) {
    // If the outer JS timeout/error wins a race with native startup, explicitly
    // tear native state down before clearing JS bookkeeping. This prevents a
    // late native success from leaving an unmanaged image model resident.
    // A timed-out native initializer must settle before it is destroyed.
    if (!/timed out|still being released|Native model cleanup failed/i.test(String(error))) {
      await onnxImageGeneratorService.unloadModel().catch(() => nativeLoadGate.block('Native image cleanup failed. Restart Atlantis before loading another model.'));
    }
    ctx.onError();
    throw error;
  } finally {
    ctx.onFinally();
  }
}

/**
 * Gate an image-model load: hardware-capability check (NPU) + residency memory fit
 * (evicting others to make room). Returns whether the load may proceed, and — on a
 * refusal — whether it is overridable ("Load Anyway"). Extracted from ActiveModelService
 * to keep index.ts under the max-lines limit; behavior is unchanged.
 */
export async function checkImageModelCanLoad(
  modelId: string,
  model: ONNXImageModel,
  opts?: { override?: boolean },
): Promise<{ canLoad: boolean; error?: string; overridable?: boolean }> {
  if (model.backend === 'qnn') {
    const socInfo = await hardwareService.getSoCInfo();
    if (!socInfo.hasNPU) {
      return {
        canLoad: false,
        // A missing NPU is a hardware capability gap, not a memory budget — not overridable.
        error:
          'NPU models require a Qualcomm Snapdragon processor. Your device does not have a compatible NPU. Please use a GPU model instead.',
      };
    }
  }
  // Residency manager is authoritative for memory: evict others to fit the budget
  // before loading. If it can't fit even after eviction, block — unless "Load Anyway".
  const { fits } = await modelResidencyManager.makeRoomFor(
    {
      key: 'image',
      type: 'image',
      modelId: model.id,
      sizeMB: Math.round((hardwareService.estimateImageModelRam(model) || 0) / (1024 * 1024)),
      // CoreML/ONNX image weights are dirty (jetsam-counted) memory → gate on real free RAM.
      dirtyMemory: true,
    },
    { override: opts?.override },
  );
  if (!fits) {
    // Refusal UNDER override = survival floor (hard limit) → non-overridable, so the
    // UI stops re-offering "Load Anyway" as a no-op that re-runs the same failing load.
    const overridable = !opts?.override;
    return { canLoad: false, overridable, error: overridable
      ? `Not enough memory to load ${model.name}. Free up space or choose a smaller model.`
      : `Not enough memory to load ${model.name}, even after freeing other models. Close other apps or choose a smaller model.` };
  }
  return { canLoad: true };
}

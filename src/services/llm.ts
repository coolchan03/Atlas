import { logIgnored } from '../utils/logIgnored';
import { LlamaContext, RNLlamaOAICompatibleMessage } from 'llama.rn';
import { recordLlamaTimings } from '../atlasTools/speedHooks';
import { useAccelRecord } from '../atlasTools/accelRecord';
import { useSpecBenefit } from '../atlasTools/specBenefit';
import { noteStage } from '../atlasTools/stageTimes';
import { noteMemory, setFootprintReader } from '../atlasTools/perfSnapshot';
import { nativeLoadGate } from './nativeLoadGate';
import { loadFallbackNotes } from './fallbackNotes';
import { buildFeature } from './buildCapabilities';
import { AppState, Platform } from 'react-native';
import { vulkanEngine, describeVulkanStatus } from './vulkanEngine';
import { modelLayerTotal, effectiveOffloadedLayers, embeddedMtpLayers } from './gpuOffload';
import { fastestBackend, setBackendProvider, useSpeedStats, useTuned, withModelMemory } from '../atlasTools/speed';
import { acceleratorCandidates, preferMeasured, requireGpuLayers, isExplicitAndroidAccelerator } from './acceleratorSelection';
import { cpuOnlyQuantOf, cpuOnlyNote, cacheBasisBytes } from './cpuOnlyQuants';
import { isHtpEligibleFileName, HTP_QUANT_LABEL } from '../utils/acceleration';
import type { InferenceBackend } from '../types';
import RNFS from 'react-native-fs';
import { Message, INFERENCE_BACKENDS } from '../types';
/** How long the vision file stays attached with no picture in the conversation (on-demand vision only). */
const VISION_IDLE_MS = 3 * 60_000;
import { APP_CONFIG } from '../constants';
import { callHook, HOOKS } from '../bootstrap/hookRegistry';
import { useAppStore } from '../stores/appStore';
import { activeAgentOverrides } from '../agents/activeAgentOverrides';
import {
  initContextWithFallback, captureGpuInfo, logContextMetadata, getModelMaxContext,
  initMultimodal, checkContextMultimodal, recordGenerationStats, getStreamingDelta, nextStreamedContent,
  hashString, ensureSessionCacheDir, getSessionPath, buildModelParams,
  buildCompletionParams, buildThinkingCompletionParams, supportsNativeThinking,
  getMaxContextForDevice, getGpuLayersForDevice, BYTES_PER_GB,
  validateModelFile, checkMemoryForModel, safeCompletion, resolveSafeContext,
  describeGpuFallback, isTruncatedResult, mtpParams, loadMemoryFor, replyTokensFor,
} from './llmHelpers';
import { residentWeightBytes } from './llmSafetyChecks';
import { readGgufArch, kvBytesPerToken } from './ggufHeader';
import { autoContextLength } from '../utils/contextLimits';
import { awaitMemoryReclaim, effectiveAvailableMB } from './memoryBudget';
import { holdScreenAwake, releaseScreenAwake } from '../atlasTools/runtimePower';
import { modelResidencyManager } from './modelResidency';
import { isOverridableMemoryError } from '../utils/modelLoadErrors';
import { hardwareService } from './hardware';
import { formatLlamaMessages, buildOAIMessages } from './llmMessages';
import { finalizeModelRequest } from './promptComposer';
import { generateWithToolsImpl } from './llmToolGeneration';
import { fitMessagesToContext, capOlderMessages, capNewestMessage } from './contextWindow';
import type { ToolCall } from './tools/types';
import type { MultimodalSupport, LLMPerformanceSettings, LLMPerformanceStats, LoadReport } from './llmTypes';
import { ensureNativeLogCapture, recentNativeLog, resetNativeLogCapture } from './llmNativeLog';
import { noteReplyPrompt, recoverFromPreviousRun, enterStage, leaveStage, recordLoadSuccess, recordLoadFailure, planLoad, type LoadStage } from './loadGuard';
import logger from '../utils/logger';
import { isGemma4Path, knownVerdict, recordVerdict, runOutputCheck, logOutputReport, describeBadOutput, primeFirstWord, estimatePromptTokens, scanPromptLengths, SHORT_PROMPT_TOKENS, createNoiseWatch, describeBadReply, judgeText, type OutputCheck, type VerdictKey } from './outputHealth';
;
import { currentTarget } from '../platform/featureSupport';
import { parseModelOutput } from '../utils/messageContent';
import { GemmaChannelStreamParser } from '../utils/gemmaChannelStream';
import { LocalOutputStreamSanitizer, sanitizeLocalAnswer, sanitizeLocalReasoning, sanitizeLocalStreamText } from './llmOutputSanitizer';
import { recordGenerationFailure, shouldRecordGenerationFailure } from './llmFailureDiagnostics';
import type { GenerationStage } from './llmFailureDiagnostics';
import { NativeTaskError } from './nativeTaskGuard';
import { classifyModelError, recordModelHealth } from './modelHealth';
import { recordCompatibilityOutcome } from './modelCompatibility';
import type { StreamToken } from './llmStreamTypes';
export type { StreamToken };
type StreamCallback = (data: StreamToken) => void;
/** parsedContent: llama.rn's final parsed answer (no reasoning or tool markup), when it reported one. */
type CompleteCallback = (result: { content: string; reasoningContent: string; parsedContent?: string }) => void;
function resolveGpuBackend(enabled: boolean, devices: string[]): string {
  if (!enabled) return 'CPU';
  return Platform.OS === 'ios' ? 'Metal' : (devices.length > 0 ? devices.join(', ') : 'OpenCL');
}
/**
 * Forwards visible tokens while holding trailing whitespace until the next real text, so a trimmed final answer
 * and the joined token stream match. A trailing space before a stripped control marker is never shown.
 */
function createTrimmedTokenWriter(onToken?: (token: string) => void): { push: (text: string) => void; finish: () => void } {
  let held = '';
  const emit = (text: string, final: boolean) => {
    if (!onToken) return;
    held += text;
    if (final) {
      const out = held.replace(/\s+$/, '');
      held = '';
      if (out) onToken(out);
      return;
    }
    const trailing = /\s+$/.exec(held);
    if (trailing) {
      const ready = held.slice(0, trailing.index);
      held = trailing[0];
      if (ready) onToken(ready);
    } else if (held) {
      const out = held;
      held = '';
      onToken(out);
    }
  };
  return { push: (text) => emit(text, false), finish: () => emit('', true) };
}

class LLMService {
  private context: LlamaContext | null = null;
  private vulkanLoaded = false;
  private vulkanFallbackReason: string | null = null;
  private selectedBackend: InferenceBackend = INFERENCE_BACKENDS.CPU;
  private requestedBackendAtLoad: InferenceBackend | null = null;
  private acceleratorAttempts: string[] = [];
  private cpuForFileType = false;
  /** True while the loaded context drafts with an attached MTP file. */
  private lastOutputCheck: OutputCheck | null = null;
  /** True when the GPU only writes this model's first word correctly after the prompt was run once (outputHealth.primeFirstWord). */
  private firstWordWorkaround = false;
  /** How very short prompts behave on this accelerated load: fine, fine with the workaround, or still wrong. */
  private shortPromptStatus: 'ok' | 'workaround' | 'unreliable' = 'ok';
  private mtpActive = false;
  /** What identifies the loaded setup in the saved output verdicts (set when a Gemma 4 file loads), so a reply that turns out to be noise can mark it. */
  private verdictKey: VerdictKey | null = null;
  /** What the last load really started (picture file, MTP), why anything was left out, and whether Safe Model Loading was on. */
  private loadReport: LoadReport | null = null;
  /** Bumped when a caller gives up on a load that is still running; that load then releases what it built instead of publishing it. */
  private loadEpoch = 0;
  private currentModelPath: string | null = null;
  private isGenerating: boolean = false;
  /** When the last token of the current reply arrived. Used to notice a reply that Android froze while the app was away. */
  private lastTokenAt = 0;
  /** Stalled after the app was in the background: longer than this without a token, the reply is treated as lost. */
  private static readonly STALL_MS = 20000;
  /** Longest stopGeneration waits for an in-flight native completion to unwind before reporting a timeout. */
  private static readonly STOP_UNWIND_MS = 15000;
  /** Time given to tokens and a completion that arrived while the app was away to reach JS before the reply counts as lost. */
  private static readonly STALL_GRACE_MS = 3000;
  private readonly backgroundWatch = (() => {
    try { return AppState.addEventListener('change', (state) => { if (state === 'active') this.recoverStalledReply(); }); }
    catch { return null; }
  })();
  private activeCompletionPromise: Promise<void> | null = null;
  private multimodalSupport: MultimodalSupport | null = null;
  private multimodalInitialized: boolean = false;
  /** A vision file kept for later: the model loaded without it (to keep memory free) and it is attached when a picture is first used. */
  private pendingProjector: string | null = null;
  private visionIdleTimer: ReturnType<typeof setTimeout> | null = null;
  private performanceStats: LLMPerformanceStats = { lastTokensPerSecond: 0, lastDecodeTokensPerSecond: 0, lastTimeToFirstToken: 0, lastGenerationTime: 0, lastTokenCount: 0 };
  private currentSettings: LLMPerformanceSettings = { nThreads: Platform.OS === 'android' ? 6 : 4, nBatch: 512, contextLength: 2048 };
  /** The KV cache type and flash attention the loaded model really uses (the crash guard keys on them). */
  private loadedMemory: { cache?: string; flash?: boolean } = {};
  /** What the model file's header said at the last load (trained context, KV cache bytes per token), for Diagnostics. */
  private loadShape: { trainedContext: number | null; kvBytesPerToken: number | null; cacheType: string } | null = null;
  private gpuEnabled: boolean = false;
  private gpuReason: string = '';
  private gpuDevices: string[] = [];
  private activeGpuLayers: number = 0;
  /** Offloadable layers in the loaded model (block_count + 1); -1 when unknown. */
  private totalModelLayers: number = -1;
  private gpuAttemptFailed: boolean = false;
  private toolCallingSupported: boolean = false;
  private thinkingSupported: boolean = false;
  /** GPU layers the user's settings asked for at load time (pre device-cap/backend resolution).
   *  >0 with activeGpuLayers 0 means the load silently downgraded to CPU — the fallback-notice verdict. */
  private requestedGpuLayers: number = 0;
  private sessionCacheDir: string = `${RNFS.CachesDirectoryPath}/llm-sessions`;
  /** Serializes loadModel / unloadModel / reloadWithSettings to prevent concurrent native context init. */
  private contextMutexPromise: Promise<void> = Promise.resolve();
  private acquireContextMutex(): { release: () => void; ready: Promise<void> } {
    let release: () => void = () => {};
    const prev = this.contextMutexPromise;
    this.contextMutexPromise = new Promise<void>(resolve => { release = resolve; });
    return { release, ready: prev.catch(logIgnored('release, ready: prev')) };
  }
  private hashString(value: string): string { return hashString(value); }
  private ensureSessionCacheDir(): Promise<void> { return ensureSessionCacheDir(this.sessionCacheDir); }
  private getSessionPath(promptHash: string): string { return getSessionPath(this.sessionCacheDir, promptHash); }
  private async validateAndPrepareModel(modelPath: string, load: { override?: boolean; backendOverride?: InferenceBackend; memoryOverride?: { cacheType: string; flashAttn: boolean } } = {}): Promise<{ fileSize: number; memCheck: Awaited<ReturnType<typeof checkMemoryForModel>>; params: ReturnType<typeof buildModelParams> }> {
    const { override = false, backendOverride, memoryOverride } = load;
    logger.log(`[LLM] validateAndPrepareModel: ${modelPath}`);
    if (!await RNFS.exists(modelPath)) throw new Error(`Model file not found at: ${modelPath}`);
    const validation = await validateModelFile(modelPath);
    if (!validation.valid) throw new Error(`Cannot load model: ${validation.reason}`);
    const baseSettings = useAppStore.getState().settings;
    // The memory settings that timed fastest for THIS model (Find the best settings) apply to it alone.
    const modelId = useAppStore.getState().downloadedModels.find((m) => m.filePath === modelPath)?.id;
    const rawSettings = withModelMemory(baseSettings, modelId);
    const backend = backendOverride ?? rawSettings.inferenceBackend;
    // HTP accelerates the quants llama.cpp's Hexagon backend repacks. OpenCL is tried for
    // the same list (plus whatever the native loader accepts); let its load probe decide.
    const accelerated = backend === INFERENCE_BACKENDS.OPENCL || backend === INFERENCE_BACKENDS.HTP;
    const quant = modelPath.split('/').pop() ?? '';
    const htpEligible = isHtpEligibleFileName(quant);
    this.cpuForFileType = false;
    if (Platform.OS === 'android' && accelerated && backend === INFERENCE_BACKENDS.HTP && !htpEligible) {
      throw new Error(`This quantization is not supported by the NPU. The NPU runs ${HTP_QUANT_LABEL} text models. Choose Auto to try another accelerator or explicitly select CPU.`);
    }
    // The model's own header: its trained context and its real KV cache size per token (see ggufHeader.ts). Null when unreadable.
    const header = await readGgufArch(modelPath);
    // Automatic context never goes past what the model was trained for: the extra cache would cost memory and give nothing usable.
    const contextLength = rawSettings.contextMode === 'auto'
      ? autoContextLength((await hardwareService.getDeviceInfo()).totalMemory, header?.contextLength)
      : rawSettings.contextLength;
    // A step-down chosen by the load guard (an f16 cache, flash attention off) replaces the cache and flash settings for this load only.
    const settings = { ...rawSettings, inferenceBackend: backend, contextLength, ...(memoryOverride ?? {}) };
    logger.log(`[LLM] User settings: threads=${settings.nThreads}, batch=${settings.nBatch}, ctx=${settings.contextLength}, gpu=${settings.enableGpu}, flashAttn=${settings.flashAttn}, cache=${settings.cacheType}`);
    const recommendedThreads = await hardwareService.getRecommendedThreadCount();
    // nThreads === 0 is the "auto" sentinel — substitute the hardware-recommended count.
    // Any explicit user choice (1–12) is respected as-is.
    const effectiveNThreads = settings.nThreads === 0 ? recommendedThreads : settings.nThreads;
    const params = buildModelParams(modelPath, { ...settings, nThreads: effectiveNThreads });
    logger.log(`[LLM] Resolved params: threads=${params.nThreads}, batch=${params.nBatch}, ctx=${params.ctxLen}, gpuLayers=${params.nGpuLayers}`);
    const fileStat = await RNFS.stat(modelPath);
    const fileSize = typeof fileStat.size === 'string' ? Number.parseInt(fileStat.size, 10) : fileStat.size;
    // Storage-backed (MoE) models only keep their resident part in RAM; the rest is paged from storage.
    const residentBytes = residentWeightBytes(modelPath, fileSize);
    // Use the EFFECTIVE cache type, not the raw setting: OpenCL/HTP coerce the KV cache
    // to f16 (see buildModelParams), so keying off settings.cacheType alone would let the
    // guard use the cheaper quantized estimate and approve a context that then OOMs.
    const quantizedCache = !params.usesF16Cache;
    // Feed the pre-load gate the SAME reclaim-aware available RAM the residency gate uses (the single owner,
    // effectiveAvailableMB) so the two can never disagree. On Android the raw os_proc snapshot under-counts a
    // foreground load (the LMK hands background apps' physical pages to us), so a raw gate REFUSED a model
    // residency ADMITTED — 12GB Android Aggressive, device qwythos. iOS returns raw unchanged (no reclaim —
    // jetsam kills us), so iOS is untouched. Policy comes from the residency manager (the authoritative owner).
    const getMem = async (): Promise<{ available: number; total: number; used: number }> => {
      const raw = await hardwareService.getAppMemoryUsage();
      const availableMB = effectiveAvailableMB(raw.available / (1024 * 1024), raw.total / (1024 * 1024), {
        platform: Platform.OS,
        policy: modelResidencyManager.getLoadPolicy(),
      });
      return { ...raw, available: availableMB * 1024 * 1024 };
    };
    const cacheBasis = cacheBasisBytes(modelPath, residentBytes);
    const cacheType = String((params.baseParams as { cache_type_k?: string }).cache_type_k ?? 'f16');
    const kvPerToken = header ? kvBytesPerToken(header, cacheType) : null;
    this.loadShape = { trainedContext: header?.contextLength ?? null, kvBytesPerToken: kvPerToken, cacheType };
    let memCheck = await checkMemoryForModel({ modelFileSize: residentBytes, contextLength: params.ctxLen, getAvailableMemory: getMem, quantizedCache, cacheBasisBytes: cacheBasis, kvBytesPerToken: kvPerToken });
    if (!memCheck.safe) {
      // Don't just warn and load into a near-certain native allocator crash (the iOS
      // metal_buffer_type_alloc_buffer / Android litert OOM clusters). Reduce context
      // to the largest size that fits; only block when the weights alone can't fit.
      const downgrade = await resolveSafeContext({ fileSize: residentBytes, requestedCtx: params.ctxLen, quantizedCache, cacheBasisBytes: cacheBasis, kvBytesPerToken: kvPerToken, override, getAvailableMemory: getMem });
      params.ctxLen = downgrade.ctxLen;
      memCheck = downgrade.memCheck;
    }
    logger.log(`[LLM] Memory check: estimatedMB=${memCheck.estimatedMB.toFixed(0)}, availableMB=${memCheck.availableMB.toFixed(0)}, safe=${memCheck.safe}, ctx=${params.ctxLen}`);
    return { fileSize, memCheck, params };
  }
  private async applyLoadedContext(opts: { context: LlamaContext; actualLength: number; gpuAttemptFailed: boolean; nGpuLayers: number; requestedGpuLayers: number; modelPath: string; mmProjPath?: string; epoch?: number }): Promise<void> {
    const { context, actualLength, gpuAttemptFailed, nGpuLayers, requestedGpuLayers, modelPath, mmProjPath } = opts;
    logContextMetadata(context, actualLength);
    logger.log(`[LLM] Native lib: ${(context as any).androidLib || 'N/A'}`);
    // Derive EVERYTHING on the local context first; publish in one synchronous block at the end.
    // isModelLoaded() (context !== null) is the readiness signal ensureModelReady trusts — publishing
    // it before the (seconds-long on device) multimodal probe + capability detection let a racing send
    // generate with stale thinkingSupported/toolCallingSupported (device log 2026-07-13 18:50: send at
    // :27.7 saw thinkingSupported=false; detection logged thinking:true at :30.4).
    const multimodal = mmProjPath
      ? await this.deriveMultimodalFromProjector(context, modelPath, mmProjPath)
      : { initialized: false, support: await checkContextMultimodal(context) };
    const toolCallingSupported = this.deriveToolCallingSupport(context);
    const thinkingSupported = supportsNativeThinking(context);
    // Nothing awaits between this check and the publish below, so a load that was given up on can never become the live context.
    if (opts.epoch !== undefined) this.assertNotAbandoned(opts.epoch);
    this.context = context;
    this.currentModelPath = modelPath;
    if (actualLength !== this.currentSettings.contextLength) this.currentSettings.contextLength = actualLength;
    this.multimodalInitialized = multimodal.initialized;
    this.multimodalSupport = multimodal.support;
    this.toolCallingSupported = toolCallingSupported;
    this.thinkingSupported = thinkingSupported;
    this.requestedGpuLayers = requestedGpuLayers;
    Object.assign(this, captureGpuInfo(context, gpuAttemptFailed, nGpuLayers));
    this.totalModelLayers = modelLayerTotal((context as any).model?.metadata);
    this.activeGpuLayers = effectiveOffloadedLayers(this.activeGpuLayers, this.totalModelLayers);
    useAppStore.getState().setModelMaxContext(getModelMaxContext(context));
    logger.log(`[LLM] Model loaded, vision: ${this.supportsVision()}, tools: ${this.toolCallingSupported}, thinking: ${this.thinkingSupported}`);
  }
  /** A caller gave up on a load that is still running (it timed out): that load releases what it built instead of publishing it. */
  abandonPendingLoad(): void { this.loadEpoch++; }
  private assertNotAbandoned(epoch: number): void {
    if (epoch !== this.loadEpoch) throw new Error('The model load was cancelled before it finished (it took too long), so what it had started was released.');
  }
  /** Release a context that will not be used, and wait for its memory to actually come back (a failed load must not leave an allocation behind). */
  private async discardContext(context: LlamaContext): Promise<void> {
    try { await context.release(); } catch (e) { logger.warn('[LLM] Error releasing a context that was not used:', e); }
    await awaitMemoryReclaim(() => hardwareService.getProcessMemory()).catch(logIgnored('awaitMemoryReclaim(() => hardwareService.getProcessMemory())'));
  }
  private async fileMB(path?: string): Promise<number> {
    if (!path) return 0;
    try { return Math.round(Number((await RNFS.stat(path)).size) / (1024 * 1024)); } catch { return 0; }
  }
  /** What the last load really started, for the model card: loaded or not, and roughly what each optional part costs. */
  getLoadReport(): LoadReport | null { return this.loadReport; }
  /** The last load's trained context and KV cache size per token, from the model file's header (null parts were unreadable). */
  getLoadShape(): { trainedContext: number | null; kvBytesPerToken: number | null; cacheType: string } | null { return this.loadShape; }
  /** MTP layers inside the loaded model file, from its metadata; null when no model is loaded or its metadata is unreadable. */
  getEmbeddedMtpLayers(): number | null {
    return this.context ? embeddedMtpLayers((this.context as any).model?.metadata) : null;
  }
  async loadModel(modelPath: string, mmProjPath?: string, opts?: { override?: boolean; forceCpu?: boolean; draftPath?: string; embeddedMtp?: boolean; switchedOff?: { vision?: boolean; mtp?: boolean }; /** Load without the vision file and attach it when a picture is first used. */ deferVision?: boolean }): Promise<void> {
    const absent = buildFeature('localAi');
    if (!absent.available) throw new Error(absent.missing); // this version of Atlas was built without the on-device engine: say so instead of a native error
    const epoch = this.loadEpoch;
    const loadBegan = Date.now();
    const mutex = this.acquireContextMutex();
    try {
      await mutex.ready;
      this.assertNotAbandoned(epoch);
      await recoverFromPreviousRun();
      // The model being loaded, found by its file: the "active model" is only updated after the load, so during it that still names the previous model.
      const loadingId = useAppStore.getState().downloadedModels.find((m) => m.filePath === modelPath)?.id;
      // The backend, threads and memory settings its own speed test kept apply to this model alone (withModelMemory); other models keep the global ones.
      const settings = withModelMemory(useAppStore.getState().settings, loadingId);
      const safeMode = settings.safeModelLoading === true;
      const notes: string[] = [];
      const requested: InferenceBackend = (opts?.forceCpu || safeMode)
        ? INFERENCE_BACKENDS.CPU : settings.inferenceBackend;
      if (mmProjPath && !await RNFS.exists(mmProjPath)) {
        logger.warn('[LLM] MMProj file not found, disabling vision support');
        mmProjPath = undefined;
      }
      // On-demand vision: the model loads text-only and the vision file waits (see attachPendingVision). Not with Safe Model Loading, which leaves it out anyway.
      const deferredProjector = opts?.deferVision && !safeMode && mmProjPath ? mmProjPath : undefined;
      if (deferredProjector) { mmProjPath = undefined; notes.push('The vision file is loaded when a picture is used, to keep memory free.'); }
      const visionAttached = !!mmProjPath;
      const mtpAttached = !!opts?.draftPath || !!opts?.embeddedMtp;
      if (safeMode) {
        notes.push('Safe Model Loading is on: this model runs on the CPU, without the picture file and without MTP drafting.');
        mmProjPath = undefined;
      }
      // Speculative decoding that has been measured slower for this model on this phone is left off (and said so). Switching it on again by hand starts the measuring over.
      const speed = mtpAttached && !safeMode && settings.useMtp !== false && loadingId ? useSpecBenefit.getState().decide(loadingId) : { off: false } as { off: boolean; note?: string };
      if (speed.off && speed.note) notes.push(speed.note);
      const wantsMtp = !safeMode && settings.useMtp !== false && !speed.off;
      const mtpWanted = wantsMtp && mtpAttached;
      if (this.currentModelPath === modelPath && this.requestedBackendAtLoad === requested &&
          (this.context || this.vulkanLoaded) && (!mmProjPath || this.multimodalInitialized) &&
          // A part that is running but has since been switched off must be reloaded away so its memory is freed.
          (mmProjPath || !this.multimodalInitialized || !!deferredProjector) && (mtpWanted || !this.mtpActive)) return;
      if (this.context || this.vulkanLoaded) await this.doUnloadModel();
      noteMemory('beforeLoad'); // after the previous model's memory came back, before this one is read in
      this.vulkanFallbackReason = null;
      this.lastOutputCheck = null;
      this.firstWordWorkaround = false;
      this.shortPromptStatus = 'ok';
      this.acceleratorAttempts = [];
      this.selectedBackend = INFERENCE_BACKENDS.CPU;
      this.requestedBackendAtLoad = null;
      this.mtpActive = false;
      this.loadReport = null;
      this.clearPendingVision();

      const windowsApp = currentTarget() === 'windows';
      const auto = Platform.OS === 'android' && requested === INFERENCE_BACKENDS.AUTO;
      let candidates: InferenceBackend[] = [requested];
      if (auto) {
        if (windowsApp) {
          // The Windows llama-server manager tries CUDA, then Vulkan, then the CPU inside one start call.
          candidates = [INFERENCE_BACKENDS.AUTO];
        } else {
          const [acceleration, vulkanFound, slowGpu] = await Promise.all([
            hardwareService.getAccelerationCapability(),
            vulkanEngine.isAvailable(),
            vulkanEngine.isSlowTextGpu(),
          ]);
          // The Mali-G57 runs text slower than the CPU (see isSlowTextGpu): Automatic uses the CPU there.
          candidates = acceleratorCandidates(
            { npu: acceleration.hasNpu, opencl: acceleration.hasGpu, vulkan: vulkanFound && !slowGpu },
            modelPath, !!mmProjPath,
          );
          candidates.push(INFERENCE_BACKENDS.CPU);
          // Measured speed on this phone beats a guess: the backend that wrote fastest for this model in real runs goes first.
          try {
            const id = loadingId; // not activeModelId: that still names the previous model until this load finishes
            if (id) candidates = preferMeasured(candidates, useTuned.getState().accelerator[id] ?? fastestBackend(useSpeedStats.getState().byConfig, id)?.backend);
          } catch (skippedError) { /* no speed history: keep the default order */ logIgnored('llm.ts line 295')(skippedError); }
        }
      }
      // A CPU-only quantization (Q1_0, Q2_0, PQ2_0, PTQ1_0 ...) has no GPU or NPU kernel in the engine. An explicit GPU or NPU choice
      // fails with the reason; Automatic (and any other choice) runs on the CPU and says so on the load report.
      const cpuOnly = cpuOnlyQuantOf(modelPath);
      if (cpuOnly && candidates.some(c => c !== INFERENCE_BACKENDS.CPU)) {
        const explicitAccelerator = candidates.find(c => isExplicitAndroidAccelerator(c));
        if (explicitAccelerator) throw new Error(`${cpuOnly} has no ${String(explicitAccelerator).toUpperCase()} kernel yet. Choose Automatic or CPU for this model.`);
        candidates = [INFERENCE_BACKENDS.CPU];
        notes.push(cpuOnlyNote(cpuOnly));
      }
      // Only Auto may try a different engine. Explicit NPU, GPU, and Vulkan
      // selections fail visibly rather than silently running on CPU.
      const failures: string[] = [];
      for (const backend of candidates) {
        this.assertNotAbandoned(epoch);
        // Where the load is, for the breadcrumb and for the failure record. `attempt` is what this try really switches on.
        let stage: LoadStage = 'check';
        let attempt = { mtp: false, vision: false };
        let refused = false;
        try {
          const draftCandidate = wantsMtp && opts?.draftPath && await RNFS.exists(opts.draftPath) ? opts.draftPath : undefined;
          const embeddedCandidate = wantsMtp && !!opts?.embeddedMtp;
          // A configuration that killed the app last time is not repeated: leave out the optional parts, then the accelerator.
          const memory = loadMemoryFor(backend, settings, modelPath);
          const plan = planLoad(
            { modelPath, backend, mtp: !!draftCandidate || embeddedCandidate, vision: !!mmProjPath, cache: memory.cache, flash: memory.flash },
            { explicitBackend: !auto && !(windowsApp && backend === INFERENCE_BACKENDS.VULKAN), cpuBackend: INFERENCE_BACKENDS.CPU },
          );
          notes.push(...plan.notes);
          if (plan.blocked || plan.backend !== backend) {
            refused = true;
            throw new Error(plan.notes[0] ?? 'This setup crashed Atlantis before.');
          }
          const attemptMmProj = plan.vision ? mmProjPath : undefined;
          const draftFile = plan.mtp ? draftCandidate : undefined;
          const embeddedOn = plan.mtp && embeddedCandidate;
          const draftOn = !!draftFile || embeddedOn;
          attempt = { mtp: draftOn, vision: !!attemptMmProj };
          const { fileSize, memCheck, params } = await this.validateAndPrepareModel(modelPath, {
            override: opts?.override, backendOverride: backend,
            memoryOverride: plan.cache !== undefined && plan.flash !== undefined ? { cacheType: plan.cache, flashAttn: plan.flash } : undefined,
          });
          const { baseParams, nThreads, nBatch, ctxLen, nGpuLayers } = params;
          this.currentSettings = { nThreads, nBatch, contextLength: ctxLen };
          this.loadedMemory = { cache: plan.cache, flash: plan.flash };
          logger.log(`[LLM] Trying ${backend}: ctx=${ctxLen}, file=${(fileSize / (1024 * 1024)).toFixed(0)}MB, RAM=${memCheck.availableMB.toFixed(0)}MB`);
          let mtpStarted = false;
          let mtpLayersMissing = false;
          if (backend === INFERENCE_BACKENDS.VULKAN && !windowsApp) {
            attempt = { mtp: false, vision: false };
            const runtime = await vulkanEngine.runtimeStatus();
            if (runtime.status !== 'ok') throw new Error(describeVulkanStatus(runtime));
            // Same device-RAM cap as OpenCL; 99 means "all layers that are safe here".
            const deviceInfo = await hardwareService.getDeviceInfo();
            const requestedLayers = getGpuLayersForDevice(deviceInfo.totalMemory,
              nGpuLayers || 99, // this model's own layer count (what its speed test kept), not only the global setting
              { modelBytes: fileSize, availableBytes: deviceInfo.availableMemory });
            requireGpuLayers('vulkan', requestedLayers);
            const contextLength = Math.min(ctxLen, 32768);
            stage = 'vulkan';
            await enterStage({ modelPath, backend, ...attempt, stage, contextLength, gpuLayers: requestedLayers });
            // nThreads already counts only the fast cores on a big.LITTLE chip (see getRecommendedThreadCount).
            const loaded = await vulkanEngine.loadModel(modelPath, { gpuLayers: requestedLayers, context: contextLength, threads: nThreads });
            await leaveStage();
            this.assertNotAbandoned(epoch);
            if (!/vulkan/i.test(loaded.backend)) throw new Error(
              `Native model reported ${loaded.backend}, not Vulkan`,
            );
            if (loaded.offloadedGpuLayers === 0) throw new Error('Vulkan loaded the model with no GPU layers');
            this.vulkanLoaded = true;
            this.currentModelPath = modelPath;
            this.gpuEnabled = true;
            this.gpuDevices = [loaded.backend];
            this.totalModelLayers = loaded.totalLayers;
            this.requestedGpuLayers = requestedLayers;
            this.activeGpuLayers = loaded.offloadedGpuLayers > 0 ? loaded.offloadedGpuLayers : requestedLayers;
            this.gpuReason = loaded.offloadedGpuLayers > 0 ? ''
              : 'Model header unreadable; showing the requested Vulkan layer count';
            // The Vulkan engine (llama.kt) is text only: a model's picture file is not loaded.
            if (attemptMmProj) {
              this.gpuReason = 'Pictures are off on the Vulkan GPU engine (text only). Choose CPU for pictures.';
              logger.log('[LLM] Vulkan: loaded text only; the picture file is not used on this engine');
            }
            this.currentSettings.contextLength = contextLength;
            this.toolCallingSupported = false;
            this.thinkingSupported = false;
            this.multimodalInitialized = false;
            this.multimodalSupport = null;
          } else {
            // An explicitly selected GPU/NPU must not silently initialize on CPU.
            // Auto may try other candidate engines, including CPU, and report the choice.
            const requireAcceleration = !windowsApp && Platform.OS === 'android' &&
              backend !== INFERENCE_BACKENDS.CPU;
            const checkOutput = isGemma4Path(modelPath);
            const verdictKey = { model: modelPath, size: fileSize, backend, gpuLayers: nGpuLayers, variant: `batch ${nBatch}${settings.cpuRepack === false ? ', CPU kernels off' : ''}` };
            if (checkOutput) {
              const known = await knownVerdict(verdictKey);
              if (known && !known.ok) throw new Error(describeBadOutput(backend, `${known.reason}; found by an earlier test on this phone`, !auto));
            }
            let init;
            stage = draftOn ? 'draft' : 'init';
            // Saved BEFORE the native call: if the process dies inside it, the next launch knows where.
            await enterStage({ modelPath, backend, ...attempt, stage, contextLength: ctxLen, gpuLayers: nGpuLayers });
            try {
              init = await this.initWithAutoContext(
                { baseParams: { ...baseParams, ...mtpParams(draftFile, draftOn, embeddedOn) }, ctxLen, nGpuLayers, fileSize },
                backend, requireAcceleration,
              );
              mtpStarted = draftOn;
            } catch (mtpError) {
              // An attached MTP file speeds replies up; if the engine cannot start with it, load without it.
              if (!draftOn || isOverridableMemoryError(mtpError)) throw mtpError;
              logger.warn('[LLM] MTP file could not be used, loading without it:', mtpError);
              notes.push('MTP drafting could not start on this model, so it loaded without it.');
              attempt = { mtp: false, vision: attempt.vision };
              stage = 'init';
              await enterStage({ modelPath, backend, ...attempt, stage, contextLength: ctxLen, gpuLayers: nGpuLayers });
              init = await this.initWithAutoContext({ baseParams, ctxLen, nGpuLayers, fileSize }, backend, requireAcceleration);
              mtpStarted = false;
            }
            await leaveStage();
            const { context, gpuAttemptFailed, actualLength, attemptedGpuLayers } = init;
            notes.push(...loadFallbackNotes({ requestedContext: ctxLen, actualContext: actualLength, gpuAttemptFailed, backend, requestedGpuLayers: nGpuLayers, attemptedGpuLayers }));
            // From here a context exists. Whatever goes wrong next, it is released (never left half-initialized behind).
            try {
              this.assertNotAbandoned(epoch);
              // Gemma 4 has produced noise ("<unused19><unused10>...", "<pad><pad>...") on a phone from a file that decodes correctly elsewhere.
              // Look at one short reply before anything else (pictures included) is set up on top of it; a bad one is a failed load.
              if (checkOutput) {
                stage = 'output-check';
                await enterStage({ modelPath, backend, ...attempt, stage, contextLength: actualLength, gpuLayers: attemptedGpuLayers });
                // 1. The check that decides: a reply to a prompt of realistic length (a real chat always has a system prompt).
                const check = await runOutputCheck(context, { isGemma4: true, long: true });
                this.lastOutputCheck = check;
                logOutputReport(check, { model: modelPath.split('/').pop(), backend, gpuLayers: attemptedGpuLayers, context: actualLength, kvCache: 'f16', devices: String((context as any).devices ?? '') });
                await recordVerdict(verdictKey, check);
                if (!check.ok) throw new Error(describeBadOutput(backend, check.reason, !auto));
                // 2. Very short prompts (a phone report: a 14-token prompt got a wrong first word on the OpenCL GPU while real chats
                //    were fine). That never blocks the load; if the first-word workaround fixes it, short prompts use it.
                this.shortPromptStatus = 'ok';
                if (context.gpu) {
                  const short = await runOutputCheck(context, { isGemma4: true, strictAnswer: true });
                  if (!short.ok) {
                    const primedShort = await runOutputCheck(context, { isGemma4: true, primed: true, strictAnswer: true });
                    this.shortPromptStatus = primedShort.ok ? 'workaround' : 'unreliable';
                    logger.warn(`[LLM][OUTPUT-CHECK] very short prompts: ${short.reason}; ${primedShort.ok ? ["the first-word workaround fixes it and is on for prompts under ~", String(SHORT_PROMPT_TOKENS), " tokens"].join("") : 'the workaround does not fix it, so very short prompts may start with a wrong word'}`);
                  }
                }
                this.firstWordWorkaround = this.shortPromptStatus === 'workaround';
                await leaveStage();
              }
              if (attemptMmProj) {
                stage = 'vision';
                await enterStage({ modelPath, backend, ...attempt, stage, contextLength: actualLength, gpuLayers: attemptedGpuLayers });
              }
              await this.applyLoadedContext({
                context, actualLength, gpuAttemptFailed,
                nGpuLayers: attemptedGpuLayers, requestedGpuLayers: nGpuLayers,
                modelPath, mmProjPath: attemptMmProj, epoch,
              });
              if (attemptMmProj) await leaveStage();
            } catch (error) {
              await this.discardContext(context);
              throw error;
            }
            // "Built-in MTP" is only real when the model file contains MTP layers. Say so honestly when it does not (the engine may have
            // started without error and simply have nothing to draft with); unreadable metadata is left as unknown, not as a "no".
            if (mtpStarted && embeddedOn && !draftFile && embeddedMtpLayers((context as any).model?.metadata) === 0) {
              mtpStarted = false;
              mtpLayersMissing = true;
              notes.push('MTP drafting is switched on, but this model file has no MTP layers built in, so nothing is drafting. Attach an MTP file or turn the switch off.');
            }
            this.mtpActive = mtpStarted;
            this.verdictKey = verdictKey;
            attempt = { mtp: mtpStarted, vision: this.multimodalInitialized };
          }
          this.selectedBackend = backend;
          this.requestedBackendAtLoad = requested;
          this.acceleratorAttempts = failures;
          // With the cache and flash settings it ran with: the crash records carry them, and a success recorded without them
          // never cleared the record of the very configuration that just loaded (it stayed "suspected" until it expired).
          await recordLoadSuccess({ modelPath, backend, mtp: attempt.mtp, vision: attempt.vision, cache: this.loadedMemory.cache, flash: this.loadedMemory.flash });
          void recordCompatibilityOutcome({ modelFile: modelPath, modelId: loadingId, backend, result: 'loaded' });
          this.pendingProjector = deferredProjector && backend !== INFERENCE_BACKENDS.VULKAN ? deferredProjector : null; // the Vulkan engine is text only: nothing to keep ready
          useAccelRecord.getState().recordLoad(modelPath, backend, Date.now() - loadBegan);
          noteStage('loading', Date.now() - loadBegan);
          noteMemory('afterLoad');
          const visionNote = !this.multimodalInitialized && visionAttached
            ? (safeMode ? 'Safe Model Loading is on' : attemptMmProj ? 'the engine could not start it' : backend === INFERENCE_BACKENDS.VULKAN ? 'the Vulkan engine is text only' : 'a crash last time')
            : undefined;
          const mtpKind: 'file' | 'embedded' | 'none' = draftFile ? 'file' : embeddedOn ? 'embedded' : 'none';
          this.loadReport = {
            safeMode, backend, notes,
            vision: { requested: (visionAttached || !!deferredProjector) && !safeMode, loaded: this.multimodalInitialized, estimatedMB: this.multimodalInitialized ? await this.fileMB(attemptMmProj) : 0, ...(visionNote ? { skippedBecause: visionNote } : deferredProjector ? { skippedBecause: 'it is loaded when a picture is used' } : opts?.switchedOff?.vision ? { skippedBecause: 'switched off for this model' } : {}) },
            mtp: {
              kind: mtpKind, requested: mtpWanted, loaded: this.mtpActive,
              estimatedMB: this.mtpActive && draftFile ? await this.fileMB(draftFile) : 0,
              ...(mtpAttached && !this.mtpActive ? { skippedBecause: safeMode ? 'Safe Model Loading is on' : !wantsMtp ? 'MTP is switched off' : mtpLayersMissing ? 'this model file has no MTP layers built in' : 'it could not start' } : opts?.switchedOff?.mtp ? { skippedBecause: 'switched off for this model' } : {}),
            },
          };
          return;
        } catch (error: any) {
          const message = String(error?.message || error || 'Native load failed');
          // A load the caller gave up on (its time limit ran out) says nothing about the accelerator: counting it made a slow first
          // load after the app was reopened mark the GPU as failing for that model, and two of those moved it to the CPU for good.
          const abandoned = epoch !== this.loadEpoch;
          if (!refused) {
            await recordLoadFailure({ modelPath, backend, ...attempt, stage, message, nativeTail: recentNativeLog(6) || undefined });
            // Only a failure of the plainest setup counts against the accelerator: one that also had MTP or pictures switched on may have failed for those, and running out of memory is about the model, not the accelerator.
            if (!abandoned && !attempt.mtp && !attempt.vision && !/memory|RAM/i.test(message)) useAccelRecord.getState().recordFailure(modelPath, backend);
          }
          const healthCode = classifyModelError(message);
          await recordModelHealth({
            stage: stage === 'output-check' ? 'output-check' : 'load', errorCode: healthCode, error: message,
            modelFile: modelPath, modelId: loadingId, backend, contextLength: this.currentSettings.contextLength,
          });
          await recordCompatibilityOutcome({ modelFile: modelPath, modelId: loadingId, backend, result: 'failed', reasonCode: healthCode });
          // A memory refusal is about the model, not the backend: keep its type so the UI
          // can offer "Load Anyway" (wrapping it in a plain Error lost that button).
          if (backend === INFERENCE_BACKENDS.VULKAN && !windowsApp) {
            try { await vulkanEngine.unload(); } catch (skippedError) { /* bridge may be unavailable */ logIgnored('llm.ts line 491')(skippedError); }
            this.vulkanFallbackReason = message;
          }
          this.context = null; this.vulkanLoaded = false; this.currentModelPath = null; this.firstWordWorkaround = false;
          this.multimodalSupport = null; this.multimodalInitialized = false; this.mtpActive = false;
          this.toolCallingSupported = false; this.thinkingSupported = false;
          Object.assign(this, {
            gpuEnabled: false, gpuReason: '', activeGpuLayers: 0, totalModelLayers: -1,
            gpuDevices: [], requestedGpuLayers: 0, gpuAttemptFailed: false,
          });
          failures.push(`${backend}: ${message.slice(0, 180)}`);
          // Preserve typed memory refusals through the backend loader. Wrapping
          // them in a generic Error removed the Load Anyway action in chat.
          if (isOverridableMemoryError(error)) throw error;
          if (!auto) {
            if (!windowsApp && backend === INFERENCE_BACKENDS.VULKAN)
              throw new Error(`Vulkan GPU unavailable: ${message}. To keep going, set the backend to Automatic or CPU in the chat's generation settings.`);
            throw new Error(message);
          }
          // A timed-out native context may still be initializing; do not race a
          // second native backend against that unresolved work.
          if (/timed out after/i.test(message)) break;
        }
      }
      this.acceleratorAttempts = failures;
      throw new Error(`No compatible backend could load this model (including CPU). ${failures.join(' | ')}`);
    } finally {
      mutex.release();
    }
  }
  private async initWithAutoContext(params: { baseParams: object; ctxLen: number; nGpuLayers: number; fileSize: number }, selectedBackend?: InferenceBackend, strictAcceleration: boolean = false): Promise<{ context: LlamaContext; gpuAttemptFailed: boolean; actualLength: number; attemptedGpuLayers: number }> {
    const deviceInfo = await hardwareService.getDeviceInfo();
    // Pass model size + free RAM so iOS Metal offload is capped to what fits (the
    // uncapped 99-layer offload was overflowing Metal → SIGSEGV on memory-tight devices).
    let safeGpuLayers = getGpuLayersForDevice(deviceInfo.totalMemory, params.nGpuLayers, {
      modelBytes: params.fileSize,
      availableBytes: deviceInfo.availableMemory,
    });
    if (safeGpuLayers !== params.nGpuLayers) logger.log(`[LLM] GPU layers capped (${(deviceInfo.totalMemory / BYTES_PER_GB).toFixed(1)}GB RAM, ${Platform.OS}): ${params.nGpuLayers} → ${safeGpuLayers}`);
    let resolvedBaseParams: object = params.baseParams;
    if (Platform.OS === 'android' && currentTarget() !== 'windows') {
      const settings = useAppStore.getState().settings;
      const backend = selectedBackend ?? (settings?.inferenceBackend ?? INFERENCE_BACKENDS.CPU);
      if (backend === INFERENCE_BACKENDS.HTP) {
        // HTP routes to the Hexagon NPU, so the Adreno GPU layer caps do not apply; only
        // the ≤4GB floor does (the caps used to zero the NPU on 6GB phones too).
        if (!(await hardwareService.getSoCInfo()).hasNPU && strictAcceleration)
          throw new Error('HTP/NPU not supported by this device');
        safeGpuLayers = deviceInfo.totalMemory / BYTES_PER_GB > 4 ? (params.nGpuLayers || 99) : 0;
        // HTP* uses every Hexagon session the runtime exposes; one HTP0 session leaves NPU performance on the table.
        resolvedBaseParams = { ...params.baseParams, devices: ['HTP*'] };
        const socInfo = await hardwareService.getSoCInfo();
        logger.log(`[LLM] HTP backend — offloading ${safeGpuLayers} layers to NPU (${socInfo.qnnVariant ?? 'unknown'})`);
      } else if (backend === INFERENCE_BACKENDS.OPENCL) {
        const capability = await hardwareService.getOpenCLCapability();
        if (!capability.supported) {
          if (strictAcceleration) throw new Error(`OpenCL GPU unavailable: ${capability.reason}`);
          logger.warn(`[LLM] OpenCL unavailable: ${capability.reason}; CPU selected by legacy policy`);
          safeGpuLayers = 0;
        } else {
          // Respect the Adreno-specific RAM cap — safeGpuLayers already has it applied.
          // Name the OpenCL device: the default list can also include the Hexagon NPU.
          if (capability.devices?.length) resolvedBaseParams = { ...params.baseParams, devices: capability.devices };
          logger.log(`[LLM] OpenCL backend — offloading ${safeGpuLayers} layers to GPU${capability.devices?.length ? [" (", String(capability.devices.join(', ')), ")"].join("") : ''}`);
        }
      } else {
        safeGpuLayers = 0;
        logger.log('[LLM] CPU backend selected');
      }
    }
    if (strictAcceleration) requireGpuLayers(
      selectedBackend === INFERENCE_BACKENDS.HTP ? 'htp' : 'opencl', safeGpuLayers);
    // Cap the INITIAL context by device RAM. The KV cache + compute buffers scale
    // with n_ctx, so loading at the full 4096 on a 4GB phone spikes even a tiny
    // model past the ~2GB per-process limit → jetsam kill (confirmed: 2098MB on a
    // 4GB iPhone 12 mid-generation). The scale-down logic below never fired because
    // it only ever RAISES context; do the floor here so the first load is safe.
    const deviceCtxCap = getMaxContextForDevice(deviceInfo.totalMemory);
    const safeCtx = Math.min(params.ctxLen, deviceCtxCap);
    if (safeCtx !== params.ctxLen) logger.log(`[LLM] context capped for ${(deviceInfo.totalMemory / BYTES_PER_GB).toFixed(1)}GB RAM: ${params.ctxLen} → ${safeCtx}`);
    const initial = { ...await initContextWithFallback(resolvedBaseParams, safeCtx, { nGpuLayers: safeGpuLayers, allowCpuFallback: !strictAcceleration }), attemptedGpuLayers: safeGpuLayers };
    const modelMax = getModelMaxContext(initial.context);
    const userIsOnDefault = this.currentSettings.contextLength === APP_CONFIG.maxContextLength;
    if (!modelMax || !userIsOnDefault || modelMax <= initial.actualLength) return initial;
    const deviceMaxCtx = getMaxContextForDevice(deviceInfo.totalMemory);
    const targetCtx = Math.min(modelMax, 4096, deviceMaxCtx);
    if (targetCtx <= initial.actualLength) return initial;
    logger.log(`[LLM] Model supports ${modelMax} ctx, RAM cap ${deviceMaxCtx}, scaling ${initial.actualLength} → ${targetCtx}`);
    try { await initial.context.release(); } catch (e) { logger.warn('[LLM] Error releasing initial context:', e); }
    try {
      return { ...await initContextWithFallback(resolvedBaseParams, targetCtx, { nGpuLayers: safeGpuLayers, allowCpuFallback: !strictAcceleration }), attemptedGpuLayers: safeGpuLayers };
    } catch (scaleError) {
      // The bigger size was only an upgrade over a load that already worked. Do not turn it into a failed load:
      // go back to the size that worked (a timed-out or memory-refused upgrade must not take the model away).
      if (isOverridableMemoryError(scaleError) || /timed out after/i.test(String((scaleError as Error)?.message ?? scaleError))) {
        logger.warn(`[LLM] Scaling context to ${targetCtx} failed (${(scaleError as Error)?.message}); restoring ${initial.actualLength}`);
      } else {
        logger.warn(`[LLM] Scaling context to ${targetCtx} failed; restoring ${initial.actualLength}:`, scaleError);
      }
      await awaitMemoryReclaim(() => hardwareService.getProcessMemory()).catch(logIgnored('awaitMemoryReclaim(() => hardwareService.getProcessMemory())'));
      return { ...await initContextWithFallback(resolvedBaseParams, initial.actualLength, { nGpuLayers: safeGpuLayers, allowCpuFallback: !strictAcceleration }), attemptedGpuLayers: safeGpuLayers };
    }
  }
  /** Multimodal init on a NOT-YET-PUBLISHED context (the load pipeline) — no instance-state writes. */
  private async deriveMultimodalFromProjector(context: LlamaContext, modelPath: string, mmProjPath: string): Promise<{ initialized: boolean; support: MultimodalSupport }> {
    try {
      const sizeMB = Number((await RNFS.stat(mmProjPath)).size) / (1024 * 1024);
      logger.log(`[LLM] mmproj file size: ${sizeMB.toFixed(1)} MB`);
      if (sizeMB < 100) logger.warn(`[LLM] WARNING: mmproj file seems too small (${sizeMB.toFixed(1)} MB)`);
    } catch (statErr) { logger.error('[LLM] Failed to stat mmproj file:', statErr); }
    const devInfo = useAppStore.getState().deviceInfo;
    const useGpuForClip = Platform.OS === 'ios' && !devInfo?.isEmulator && (devInfo?.totalMemory ?? 0) > 4 * BYTES_PER_GB;
    const { initialized, support } = await initMultimodal(context, mmProjPath, useGpuForClip);
    logger.log(`[WIRE-VISION] ${JSON.stringify({ model: modelPath, mmProjPath, useGpuForClip, initialized, support })}`); // [WIRE] real multimodal init result
    return { initialized, support };
  }
  async initializeMultimodal(mmProjPath: string): Promise<boolean> {
    if (!this.context) { logger.warn('[LLM] initializeMultimodal: no context'); return false; }
    const { initialized, support } = await this.deriveMultimodalFromProjector(this.context, this.currentModelPath ?? '', mmProjPath);
    this.multimodalInitialized = initialized;
    this.multimodalSupport = support;
    return initialized;
  }
  async checkMultimodalSupport(): Promise<MultimodalSupport> {
    if (!this.context) { this.multimodalSupport = { vision: false, audio: false }; return this.multimodalSupport; }
    this.multimodalSupport = await checkContextMultimodal(this.context); return this.multimodalSupport;
  }
  getMultimodalSupport(): MultimodalSupport | null { return this.multimodalSupport; }
  /** Raw GGUF metadata from the loaded llama context, for model capability checks. Null when unloaded or unavailable. */
  getModelMetadata(): Record<string, unknown> | null {
    if (!this.context) return null;
    const metadata = (this.context as any).model?.metadata;
    return metadata && typeof metadata === 'object' ? metadata as Record<string, unknown> : null;
  }
  /** Whether this model can take pictures: its vision file is running, or is kept ready to attach when one is used. */
  supportsVision(): boolean { return this.multimodalSupport?.vision || this.pendingProjector !== null; }

  private clearPendingVision(): void {
    this.pendingProjector = null;
    if (this.visionIdleTimer) { clearTimeout(this.visionIdleTimer); this.visionIdleTimer = null; }
  }

  /** The vision file comes off again after this long with no picture in the conversation, so its memory is free for the chat. */
  private armVisionIdleRelease(): void {
    if (this.visionIdleTimer) clearTimeout(this.visionIdleTimer);
    this.visionIdleTimer = setTimeout(() => { void this.releaseIdleVision(); }, VISION_IDLE_MS);
  }

  /**
   * The picture file is let go now: the person detached it or switched it off for the model that is running. The record change alone
   * does not touch the running context, so the picture stays usable until this releases it. Text keeps working; a picture is refused
   * until a picture file is attached again. A reply being written is waited for, never cut.
   */
  async dropVision(): Promise<void> {
    this.clearPendingVision();
    if (this.isGenerating) { setTimeout(() => { void this.dropVision(); }, 1000); return; }
    if (!this.context || !this.multimodalInitialized) {
      if (this.multimodalSupport) this.multimodalSupport = { ...this.multimodalSupport, vision: false };
      return;
    }
    try { await this.context.releaseMultimodal(); } catch (e) { logger.warn('[LLM] vision file could not be released:', e); }
    this.multimodalInitialized = false;
    this.multimodalSupport = { vision: false, audio: this.multimodalSupport?.audio ?? false };
    logger.log('[LLM] picture file released: the loaded model no longer takes pictures');
  }

  private async releaseIdleVision(): Promise<void> {
    if (this.visionIdleTimer) { clearTimeout(this.visionIdleTimer); this.visionIdleTimer = null; }
    if (!this.pendingProjector || !this.multimodalInitialized || !this.context) return;
    if (this.isGenerating) { this.armVisionIdleRelease(); return; } // a reply is being written: try again later
    try {
      await this.context.releaseMultimodal();
      this.multimodalInitialized = false;
      this.multimodalSupport = { vision: false, audio: false };
      logger.log('[LLM] vision file released after a quiet spell; it is attached again when the next picture is used');
    } catch (e) { logger.warn('[LLM] vision file could not be released:', e); }
  }

  /**
   * Before a request that has pictures in it: attaches the vision file kept ready by an on-demand load, or starts its quiet spell over when it is
   * already attached. A picture the model cannot open is an error: answering as if it had been seen would be made up.
   */
  private async useVisionForPictures(hasImages: boolean): Promise<void> {
    if (!hasImages || !this.pendingProjector) return;
    if (this.multimodalInitialized) { this.armVisionIdleRelease(); return; }
    if (!(await this.attachPendingVision())) throw new Error('The picture file could not be opened (the phone may be short of memory). Close other apps, or turn off "Picture file only when needed" and load the model again.');
  }

  /**
   * Attaches the vision file kept ready by an on-demand load, the first time a picture is used. The same crash breadcrumb as the load itself is
   * set around the native step, so a phone that runs out of memory here is remembered and not retried the same way. Returns whether vision is on.
   */
  private async attachPendingVision(): Promise<boolean> {
    const path = this.pendingProjector;
    if (!path || !this.context) return false;
    if (this.multimodalInitialized) { this.armVisionIdleRelease(); return true; }
    const began = Date.now();
    try {
      await enterStage({ modelPath: this.currentModelPath ?? '', backend: this.selectedBackend, mtp: this.mtpActive, vision: true, stage: 'vision', contextLength: this.currentSettings.contextLength, gpuLayers: this.activeGpuLayers });
      const ok = await this.initializeMultimodal(path);
      await leaveStage();
      logger.log(`[LLM] vision file attached on demand in ${((Date.now() - began) / 1000).toFixed(1)} s: ${ok ? 'ok' : 'the engine could not start it'}`);
      if (ok) this.armVisionIdleRelease(); else this.pendingProjector = null; // a file that will not start is not tried on every picture
      return ok;
    } catch (e) {
      await leaveStage().catch(() => undefined);
      logger.warn('[LLM] vision file could not be attached:', e);
      this.pendingProjector = null;
      return false;
    }
  }
  supportsToolCalling(): boolean { return this.toolCallingSupported; }
  supportsThinking(): boolean { return this.thinkingSupported; }
  isThinkingEnabled(): boolean { return this.thinkingSupported && useAppStore.getState().settings.thinkingEnabled; }
  isGemma4Model(): boolean {
    const path = this.currentModelPath?.toLowerCase() ?? '';
    return path.includes('gemma-4') || path.includes('gemma4');
  }
  /** Save a bounded generation failure record for diagnostics. Never includes prompt text. */
  private noteGenerationFailure(stage: GenerationStage, error: unknown, extra: { promptChars?: number; tokensGenerated?: number; backend?: string } = {}): void {
    if (!shouldRecordGenerationFailure(error)) return;
    const shape = this.getLoadShape();
    const metadata = this.getModelMetadata();
    const architecture = typeof metadata?.['general.architecture'] === 'string' ? metadata['general.architecture'] as string : undefined;
    void recordGenerationFailure({
      stage, error, promptChars: extra.promptChars, tokensGenerated: extra.tokensGenerated,
      modelPath: this.currentModelPath, architecture,
      backend: extra.backend ?? this.selectedBackend,
      contextLength: this.currentSettings.contextLength,
      trainedContext: shape?.trainedContext, kvCacheType: shape?.cacheType,
      gpuLayers: this.activeGpuLayers, mtp: this.mtpActive, vision: this.multimodalInitialized,
      thinkingSupported: this.thinkingSupported, gemma4: this.isGemma4Model(),
    }).catch(() => undefined);
  }
  /** Android OpenCL/HTP shifting can crash in KV-cache ggml ops. Backend selection
   * is more reliable than reported layer count, which some drivers omit. */
  private shouldDisableCtxShift(): boolean {
    return Platform.OS === 'android' && (
      this.selectedBackend === INFERENCE_BACKENDS.OPENCL ||
      this.selectedBackend === INFERENCE_BACKENDS.HTP ||
      this.activeGpuLayers > 0
    );
  }
  private deriveToolCallingSupport(context: LlamaContext): boolean {
    try {
      const jinja = (context as any)?.model?.chatTemplates?.jinja;
      logger.log('[LLM][TOOLS] Full jinja caps:', JSON.stringify(jinja));
      logger.log(`[WIRE-CAPS] ${JSON.stringify({ jinja })}`); // [WIRE] real chat-template tool caps
      const supported = !!(jinja?.defaultCaps?.toolCalls || jinja?.toolUse || jinja?.toolUseCaps?.toolCalls);
      logger.log('[LLM][TOOLS] toolCallingSupported =', supported);
      return supported;
    } catch (e) { logger.warn('[LLM] Error detecting tool calling support:', e); return false; }
  }
  /** Internal unload without acquiring the mutex (used by loadModel which already holds it). */
  private async doUnloadModel(): Promise<void> {
    if (this.vulkanLoaded) {
      await vulkanEngine.interrupt().catch(logIgnored('vulkanEngine.interrupt()'));
      await vulkanEngine.unload();
      this.vulkanLoaded = false;
      this.currentModelPath = null;
      this.selectedBackend = INFERENCE_BACKENDS.CPU;
      this.requestedBackendAtLoad = null;
      this.isGenerating = false;
      this.activeCompletionPromise = null;
      this.gpuEnabled = false;
      this.gpuDevices = [];
      this.gpuReason = '';
      this.activeGpuLayers = 0;
      this.requestedGpuLayers = 0;
      this.loadReport = null;
      this.mtpActive = false;
      useAppStore.getState().setModelMaxContext(null);
      return;
    }
    if (!this.context) return;
    if (this.isGenerating) {
      try { await this.context.stopCompletion(); } catch (e) { logger.log('[LLM] Stop during unload:', e); }
      this.isGenerating = false;
    }
    if (this.activeCompletionPromise !== null) { await this.activeCompletionPromise; this.activeCompletionPromise = null; }
    try { await this.context.release(); } catch (e) {
      // A partially released pointer is not safe for generation or another load.
      this.context = null;
      this.currentModelPath = null;
      nativeLoadGate.block('Native model cleanup failed. Restart Atlantis before loading another model.');
      throw e;
    }
    // The unload is not DONE until the native memory (weights + GPU/HTP buffers) is actually reclaimed.
    // context.release() returns before the OS frees those pages, so a reload that immediately loaded the
    // new context stacked BOTH models' memory at once → OOM/crash under pressure (device 2026-07-14: a
    // reload with ~2GB free ground to 0 tok/s then died). Wait (bounded) for the process footprint to drop.
    try {
      await awaitMemoryReclaim(() => hardwareService.getProcessMemory());
    } catch (e) {
      logger.warn('[LLM] Memory-reclaim wait failed after release:', e);
    } finally {
      // The context was released above, so the service must forget it even if the wait threw:
      // keeping a released context as "loaded" makes the next generation call into freed native memory.
      useAppStore.getState().setModelMaxContext(null);
      this.clearPendingVision();
      Object.assign(this, { context: null, currentModelPath: null, multimodalSupport: null, multimodalInitialized: false, toolCallingSupported: false, thinkingSupported: false, gpuEnabled: false, gpuReason: '', gpuDevices: [], activeGpuLayers: 0, requestedGpuLayers: 0, gpuAttemptFailed: false, mtpActive: false, loadReport: null });
      this.selectedBackend = INFERENCE_BACKENDS.CPU;
      this.requestedBackendAtLoad = null;
    }
  }
  async unloadModel(): Promise<void> {
    const mutex = this.acquireContextMutex();
    try { await mutex.ready; await this.doUnloadModel(); } finally { mutex.release(); }
  }
  isModelLoaded(): boolean { return this.context !== null || this.vulkanLoaded; }
  getLoadedModelPath(): string | null { return this.currentModelPath; }
  /**
   * Every native completion runs here, whoever asked for it (a reply, a tool choice, a chat summary made while compressing), so the screen
   * stays on and the work keeps going for all of them. The reply is also inside a breadcrumb: a crash while writing it is kept with the model
   * and the cache and flash settings in use, and the next load of that model steps those down (see loadGuard.planLoad).
   * Its own hold reason: sharing one with another feature would let that feature's release drop this one's hold mid-completion.
   */
  private async inNativeCompletion<T>(run: () => Promise<T>): Promise<T> {
    holdScreenAwake('native-completion');
    try {
      // Reply-scoped bounded native log: a generation failure attaches only this reply's tail.
      ensureNativeLogCapture();
      resetNativeLogCapture();
      const modelPath = this.currentModelPath;
      if (!modelPath) return await run();
      await enterStage({
        modelPath, backend: this.selectedBackend, mtp: this.mtpActive, vision: this.multimodalInitialized,
        cache: this.loadedMemory.cache, flash: this.loadedMemory.flash, stage: 'reply', contextLength: this.currentSettings.contextLength,
      });
      try { return await run(); } finally { await leaveStage(); }
    } finally { releaseScreenAwake('native-completion'); }
  }
  /**
   * A request with pictures while this model cannot take them: its set-aside vision file comes back on and the model is loaded again
   * with it (the person is told first), or, with no vision file at all, the pictures are read as text. Undefined: send as it is.
   */
  private async preparePictures(messages: Message[], requireVision: boolean): Promise<Message[] | undefined> {
    if (this.isGenerating || this.supportsVision() || !messages.some(m => m.attachments?.some(a => a.type === 'image'))) return undefined;
    try { return await callHook<Promise<Message[] | undefined>>(HOOKS.picturesNeedVision, messages, requireVision); } catch (e) {
      logger.warn('[LLM] getting vision ready for pictures failed:', e);
      return undefined;
    }
  }

  async generateResponse(input: Message[], options?: { onStream?: StreamCallback; onComplete?: CompleteCallback; disableThinking?: boolean; maxTokens?: number; requireVision?: boolean }): Promise<string> {
    const { onStream, onComplete, ...opts } = options ?? {};
    const prepared = (await this.preparePictures(input, !!opts.requireVision)) ?? input;
    // Every local request gets exactly one system message and safe diagnostics before any context fitting.
    const messages = finalizeModelRequest(prepared, { provider: 'local', tools: 0 }).messages;
    if (opts.requireVision && this.vulkanLoaded) throw new Error('This inference backend cannot inspect images.');
    if (this.vulkanLoaded) {
      if (this.isGenerating) throw new NativeTaskError('model-inference', 'busy', 'Generation already in progress');
      this.isGenerating = true;
      const started = Date.now();
      const promptChars = input.reduce((n, m) => n + (m.content?.length ?? 0), 0);
      let output = '';
      let firstTokenMs = 0;
      let tokenCount = 0;
      const streamSanitizer = new LocalOutputStreamSanitizer({ preserveThinkTags: true });
      const task = (async () => {
        const { settings } = useAppStore.getState();
        const overrides = activeAgentOverrides();
        const maxTokens = Math.max(1, Math.min(overrides.maxTokens ?? settings.maxTokens ?? 512, 4096,
          Math.floor(this.currentSettings.contextLength * 0.4)));
        const managed = await this.manageContextWindow(messages, maxTokens);
        const prompt = await vulkanEngine.formatChat(managed.map(m => ({ role: m.role === 'tool' ? 'user' : m.role, content: m.content })));
        await vulkanEngine.generate(prompt, { maxTokens, onToken: token => {
          if (!this.isGenerating || !token) return;
          if (!firstTokenMs) firstTokenMs = Date.now() - started;
          tokenCount++;
          output += token;
          const visible = streamSanitizer.push(token);
          if (visible) onStream?.({ content: visible, reasoningContent: '' });
        }, sampling: { temperature: overrides.temperature ?? settings.temperature, topP: overrides.topP ?? settings.topP,
          repeatPenalty: overrides.repeatPenalty ?? settings.repeatPenalty } });
        const tail = streamSanitizer.flushAll();
        if (tail) onStream?.({ content: tail, reasoningContent: '' });
        const cleanOutput = sanitizeLocalAnswer(output);
        this.performanceStats = recordGenerationStats(started, firstTokenMs, tokenCount);
        onComplete?.({ content: cleanOutput, reasoningContent: '' });
        return cleanOutput;
      })();
      this.activeCompletionPromise = task.then(() => {}, () => {});
      try { return await task; } catch (error) {
        this.noteGenerationFailure('generate', error, { promptChars, tokensGenerated: tokenCount, backend: 'vulkan' });
        throw error;
      } finally { this.isGenerating = false; this.activeCompletionPromise = null; }
    }
    if (!this.context) throw new Error('No model loaded');
    if (this.isGenerating) throw new NativeTaskError('model-inference', 'busy', 'Generation already in progress');
    this.isGenerating = true;
    const ctx = this.context;
    const promptChars = input.reduce((n, m) => n + (m.content?.length ?? 0), 0);
    let generatedTokens = 0;
    const completionWork = (async () => {
      const managed = await this.dropMissingImageAttachments(await this.manageContextWindow(messages, opts.maxTokens ?? 0));
      noteReplyPrompt(managed.reduce((n, m) => n + (m.content?.length ?? 0), 0), managed.length);
      const hasImages = managed.some(m => m.attachments?.some(a => a.type === 'image'));
      await this.useVisionForPictures(hasImages);
      if (opts.requireVision && (!hasImages || !this.multimodalInitialized || !this.hasVisionInputs(managed))) throw new Error('A usable vision model and image are required.');
      if (!this.isGenerating) throw new Error('Generation interrupted.');
      if (hasImages && !this.multimodalInitialized) logger.warn('[LLM] Images attached but multimodal not initialized - falling back to text-only');
      logger.log('[LLM] Generation mode:', this.hasVisionInputs(managed) ? 'VISION' : 'TEXT-ONLY');
      const oaiMessages = this.convertToOAIMessages(managed);
      const { settings } = useAppStore.getState();
      const startTime = Date.now();
      let firstTokenMs = 0, tokenCount = 0, firstReceived = false;
      let fullContent = '', fullReasoningContent = '', streamedReasoningSoFar = '';
      // A caller may force thinking OFF (e.g. the image-prompt enhancement utility call),
      // regardless of the global thinkingEnabled — a rewrite is not a reasoning task, and
      // letting it think leaked "Thinking Process:..." into the enhanced prompt (B30).
      const thinkingOn = this.isThinkingEnabled() && !opts?.disableThinking;
      const completionParams = { messages: oaiMessages, ...buildCompletionParams(settings, { disableCtxShift: this.shouldDisableCtxShift(), modelPath: this.currentModelPath, contextLength: this.currentSettings.contextLength }), ...buildThinkingCompletionParams(thinkingOn, this.isGemma4Model()), ...(opts.maxTokens !== undefined ? { n_predict: Math.max(1, Math.min(4096, Math.trunc(opts.maxTokens))) } : {}) };
      logger.log(`[LLM][THINKING] thinkingSupported=${this.thinkingSupported}, thinkingEnabled=${useAppStore.getState().settings.thinkingEnabled}, isThinkingEnabled=${this.isThinkingEnabled()}, enable_thinking=${(completionParams as any).enable_thinking}, reasoning_format=${(completionParams as any).reasoning_format}`);
      // Never log chat prompts, streamed text, reasoning, or model file paths: even
      // development logcat output may outlive private/PIN-protected conversations.
      logger.log(`[LLM] Native completion settings: thinking=${thinkingOn}, contextShiftDisabled=${this.shouldDisableCtxShift()}`);
      if (!hasImages && this.shouldPrime(oaiMessages)) await primeFirstWord(ctx, completionParams);
      const noiseWatch = createNoiseWatch();
      let noise = '';
      // Gemma 4 may return its reasoning channel raw when the runtime does not separate it. Split only
      // the validated <|channel>thought ... <channel|> delimiters, including tags split across chunks.
      const channelParser = this.isGemma4Model() ? new GemmaChannelStreamParser() : null;
      // Final safety net for every local model: drops leaked <channel>/<|channel|>/<channel|> control tags.
      // Keep <think> tags in the stream so the chat parser can show the reasoning block while it is open.
      const outputSanitizer = new LocalOutputStreamSanitizer({ preserveThinkTags: true });
      let rawStreamedSoFar = '';
      const completionResult = await this.inNativeCompletion(() => safeCompletion(ctx, () => ctx.completion(completionParams, (data: any) => {
        if (!this.isGenerating || !data.token || noise) return;
        this.lastTokenAt = Date.now();
        if (!firstReceived) { firstReceived = true; firstTokenMs = Date.now() - startTime; logger.log('[LLM] First token received'); }
        tokenCount++;
        const rawNext = nextStreamedContent(data, rawStreamedSoFar);
        const rawDelta = getStreamingDelta(rawNext, rawStreamedSoFar);
        if (rawDelta) rawStreamedSoFar += rawDelta;
        let contentDelta = rawDelta;
        let parsedReasoningDelta = '';
        if (rawDelta && channelParser) {
          const split = channelParser.push(rawDelta);
          contentDelta = split.content || undefined;
          parsedReasoningDelta = split.reasoning;
        }
        if (contentDelta) contentDelta = outputSanitizer.push(contentDelta) || undefined;
        parsedReasoningDelta = sanitizeLocalReasoning(parsedReasoningDelta);
        const rawReasoningDelta = getStreamingDelta(data.reasoning_content || undefined, streamedReasoningSoFar) ?? '';
        if (rawReasoningDelta) streamedReasoningSoFar += rawReasoningDelta;
        const reasoningDelta = sanitizeLocalReasoning(rawReasoningDelta);
        const content = contentDelta || undefined;
        const reasoningContent = ((reasoningDelta || '') + parsedReasoningDelta) || undefined;
        if (content) fullContent += content;
        if (reasoningContent) fullReasoningContent += reasoningContent;
        // A reply made of placeholder tokens is stopped as soon as that is clear, instead of running to the length limit.
        noise = noiseWatch.check(fullContent, tokenCount);
        if (noise) { logger.error(`[LLM][OUTPUT-CHECK] reply stopped: ${noise}`); void ctx.stopCompletion().catch(() => undefined); return; }
        if (content || reasoningContent) onStream?.({ reasoningContent, content });
      }), { label: 'generateResponse', modelFile: this.currentModelPath ?? undefined, backend: this.selectedBackend, contextLength: this.currentSettings.contextLength, gpuLayers: this.activeGpuLayers }));
      const cr = completionResult as any;
      generatedTokens = tokenCount;
      logger.log(`[LLM] Native completion finished: content=${!!(cr?.content || cr?.text)}, reasoning=${!!cr?.reasoning_content}, toolCalls=${Array.isArray(cr?.tool_calls) ? cr.tool_calls.length : 0}`);
      this.performanceStats = recordGenerationStats(startTime, firstTokenMs, tokenCount);
      if (firstTokenMs > 0) noteStage('first word', firstTokenMs); // no word arrived (stopped, failed): nothing to time
      // Capture truncation (hit n_predict cap without EOS) so the UI can flag a cut-off
      // reply instead of it looking finished (B15).
      this.performanceStats.lastTruncated = isTruncatedResult(cr);
      recordLlamaTimings(cr, { fallbackDecode: this.performanceStats.lastDecodeTokensPerSecond, drafting: this.mtpActive, ...(firstTokenMs > 0 ? { ttftMs: firstTokenMs } : {}) });
      if (completionResult?.context_full) { logger.log('[LLM] Context full detected — signalling for compaction'); throw new Error('Context is full'); }
      if (channelParser) {
        const tail = channelParser.flush();
        if (tail.content) {
          const clean = outputSanitizer.push(tail.content);
          if (clean) { fullContent += clean; onStream?.({ content: clean }); }
        }
        if (tail.reasoning) {
          const reasoning = sanitizeLocalReasoning(tail.reasoning);
          if (reasoning) { fullReasoningContent += reasoning; onStream?.({ reasoningContent: reasoning, content: '' }); }
        }
      }
      const flushed = outputSanitizer.flushAll();
      if (flushed) { fullContent += flushed; onStream?.({ content: flushed }); }
      const rawResultContent = cr?.content || cr?.text || fullContent;
      let resultContent = sanitizeLocalAnswer(rawResultContent);
      let resultReasoning = sanitizeLocalReasoning(cr?.reasoning_content || fullReasoningContent || '');
      const rawHasControl = /<\|channel>thought|<channel\|>|<\s*\|?\s*channel\s*\|?\s*>|<\s*\/?\s*think\s*>/i.test(rawResultContent);
      if (rawHasControl) {
        // Parse the raw text itself so embedded reasoning channels never land in the answer.
        const parsed = parseModelOutput(rawResultContent);
        resultContent = sanitizeLocalAnswer(parsed.answer);
        resultReasoning = sanitizeLocalReasoning(resultReasoning || parsed.reasoning || '');
      }
      // Streamed raw text with only  thinking tags must stay raw for the chat stream parser, so the
      // reasoning block survives until finalizeStreamingMessage splits it. Channel leaks use the clean answer.
      const rawHasChannel = /<\s*\|?\s*channel\s*\|?\s*>|<\|channel>|<channel\|>/i.test(rawResultContent);
      const rawHasThinkTags = /<\s*\/?\s*think\s*>/i.test(rawResultContent);
      let parsedContent: string | undefined;
      if (rawHasChannel) parsedContent = resultContent;
      else if (typeof cr?.content === 'string') {
        const safeRaw = sanitizeLocalStreamText(cr.content, { preserveThinkTags: rawHasThinkTags });
        parsedContent = safeRaw === cr.content ? cr.content : resultContent;
      } else if (channelParser) parsedContent = resultContent;
      const result = { content: resultContent, reasoningContent: resultReasoning, parsedContent };
      // Noise is not an answer. It is reported (with the cause) instead of being shown or saved as one, and the setup is marked so it is not trusted again.
      const badReply = noise || judgeText(result.content);
      if (badReply) {
        logger.error(`[LLM][OUTPUT-CHECK] the reply was noise (${badReply}); no answer is kept`);
        if (this.verdictKey && isGemma4Path(this.currentModelPath ?? '')) void recordVerdict(this.verdictKey, { ok: false, reason: `a chat reply was placeholder tokens: ${badReply}` }).catch(() => undefined);
        throw new Error(describeBadReply(this.selectedBackend, badReply));
      }
      logger.log(`[LLM][THINKING] Final result — hasContent=${!!result.content}, hasReasoningContent=${!!result.reasoningContent}, reasoningLength=${result.reasoningContent?.length ?? 0}, fullReasoningFromStream=${fullReasoningContent.length}`);
      onComplete?.(result);
      return result.content;
    })();
    this.activeCompletionPromise = completionWork.then(() => { }, () => { });
    try { return await completionWork; } catch (error) {
      this.noteGenerationFailure('generate', error, { promptChars, tokensGenerated: generatedTokens });
      throw error;
    } finally { this.isGenerating = false; this.activeCompletionPromise = null; }
  }
  async generateResponseWithTools(input: Message[], options: { tools: any[]; onStream?: StreamCallback; onComplete?: CompleteCallback }): Promise<{ fullResponse: string; toolCalls: ToolCall[]; interrupted?: boolean }> {
    const prepared = (await this.preparePictures(input, false)) ?? input;
    const messages = finalizeModelRequest(prepared, { provider: 'local', tools: options.tools ?? 0 }).messages;
    if (this.vulkanLoaded) {
      // Do not silently unload a GPU-only model and reload it on CPU for tools.
      // A caller must explicitly select CPU (or an auto-fallback policy) first.
      throw new Error('Tools are not available on the Vulkan GPU engine (llama.kt has no tool calling). Switch the text backend setting to OpenCL, Automatic or CPU to use tools. Atlantis does not change your choice by itself.');
    }
    await this.useVisionForPictures(messages.some((m) => m.attachments?.some((a) => a.type === 'image')));
    ensureNativeLogCapture();
    resetNativeLogCapture();
    const promptChars = messages.reduce((n, m) => n + (m.content?.length ?? 0), 0);
    const work = generateWithToolsImpl({
      context: this.context, isGenerating: this.isGenerating,
      isThinkingEnabled: this.isThinkingEnabled(),
      isGemma4Model: this.isGemma4Model(),
      disableCtxShift: this.shouldDisableCtxShift(),
      contextLength: this.currentSettings.contextLength,
      modelPath: this.currentModelPath,
      manageContextWindow: (msgs, extra?) => this.manageContextWindow(msgs, extra),
      convertToOAIMessages: (msgs) => this.convertToOAIMessages(msgs),
      setPerformanceStats: (s) => { this.performanceStats = s; },
      setIsGenerating: (v) => { this.isGenerating = v; },
    }, messages, {
      tools: options.tools,
      onStream: options.onStream,
      onComplete: options.onComplete
        ? ((onComplete) => (fullResponse: string, reasoningContent: string) => onComplete({ content: fullResponse, reasoningContent }))(options.onComplete) : undefined,
    });
    this.activeCompletionPromise = work.then(() => { }, () => { });
    try { return await work; } catch (error) {
      this.noteGenerationFailure('tools', error, { promptChars });
      throw error;
    } finally { this.activeCompletionPromise = null; }
  }
  /** Bound the active prompt for every local backend. Saved chat history is untouched. */
  private async manageContextWindow(messages: Message[], extraReserve = 0): Promise<Message[]> {
    return (await this.fitContextWindow(messages, extraReserve)).messages;
  }
  /** The fitted prompt with its token count (counted once, here), or the messages unchanged when no model is loaded. */
  private async fitContextWindow(messages: Message[], extraReserve = 0): Promise<{ messages: Message[]; promptTokens?: number }> {
    if (!this.context && !this.vulkanLoaded) return { messages };
    const { settings } = useAppStore.getState();
    const managed = await fitMessagesToContext({
      messages: capNewestMessage(capOlderMessages(messages), this.currentSettings.contextLength || APP_CONFIG.maxContextLength),
      contextTokens: this.currentSettings.contextLength || APP_CONFIG.maxContextLength,
      // The room left for the reply is the reply length the completion will really ask for (agent and low-battery limits included).
      outputTokens: Math.max(replyTokensFor(settings, this.currentSettings.contextLength), extraReserve),
      format: (items) => this.vulkanLoaded
        ? vulkanEngine.formatChat(items.map(m => ({ role: m.role === 'tool' ? 'user' : m.role, content: m.content })))
        : this.formatMessages(items),
      countTokens: (text) => this.getTokenCount(text),
    });
    if (managed.latestTruncated) callHook(HOOKS.messageCut, managed.latestTokens ?? managed.promptTokens, managed.budgetTokens);
    if (managed.droppedMessages || managed.latestTruncated) {
      logger.log(`[LLM] Active context window: ${managed.promptTokens}/${managed.budgetTokens} prompt tokens; ${managed.droppedMessages} older messages omitted, latestTruncated=${managed.latestTruncated}`);
    }
    return managed;
  }
  /**
   * Drop image attachments whose files no longer exist before they reach the native
   * layer. A generated image's uri is a temp/cache path that gets cleaned up, so once
   * it's in the conversation history EVERY later turn (even a voice note) flips to
   * VISION mode and the native completion throws "File does not exist or cannot be
   * opened", killing the whole turn (silent empty bubble). Validating file inputs at
   * this boundary is the generation layer's own responsibility — a missing image is
   * simply not sent, so the turn runs (TEXT-ONLY if none remain) instead of crashing.
   */
  private async dropMissingImageAttachments(messages: Message[]): Promise<Message[]> {
    const out: Message[] = [];
    for (const m of messages) {
      const attachments = m.attachments;
      if (!attachments?.some(a => a.type === 'image')) { out.push(m); continue; }
      const kept: typeof attachments = [];
      for (const a of attachments) {
        if (a.type !== 'image') { kept.push(a); continue; }
        const path = (a.uri || '').replace(/^file:\/\//, '');
        const exists = path.length > 0 && await RNFS.exists(path).catch(() => false);
        if (exists) kept.push(a);
        else logger.warn('[LLM] Dropping unavailable image attachment');
      }
      out.push(kept.length === attachments.length ? m : { ...m, attachments: kept });
    }
    return out;
  }
  /**
   * Whether this turn should run in VISION mode: at least one message carries an
   * (already-existence-validated by {@link dropMissingImageAttachments}) image
   * attachment AND the multimodal projector is initialized. If images are present
   * but multimodal isn't initialized, we fall back to TEXT-ONLY.
   *
   * Note: this intentionally scans the WHOLE managed history, not just the latest
   * user turn — multi-turn vision legitimately references images sent earlier in the
   * conversation. TODO: if a future change requires scoping vision to the latest turn
   * only, revisit here (and the corresponding native context handling).
   */
  private hasVisionInputs(messages: Message[]): boolean {
    if (!this.multimodalInitialized) return false;
    return messages.some(m => m.attachments?.some(a => a.type === 'image'));
  }
  /**
   * Generate a completion with a hard token cap (used for summarization, not user-facing). `grammar` (GBNF) makes the engine write only text that
   * follows it; the Vulkan engine has no grammar support, so there the reply is unconstrained and the caller's own checks apply.
   */
  async generateWithMaxTokens(messages: Message[], maxTokens: number, extra: { grammar?: string; onToken?: (token: string) => void } = {}): Promise<string> {
    const promptChars = messages.reduce((n, m) => n + (m.content?.length ?? 0), 0);
    if (this.vulkanLoaded) {
      if (this.isGenerating) throw new NativeTaskError('model-inference', 'busy', 'Generation already in progress');
      this.isGenerating = true;
      let response = '';
      const streamSanitizer = new LocalOutputStreamSanitizer();
      const tokenWriter = createTrimmedTokenWriter(extra.onToken);
      const task = (async () => {
        const managed = await this.manageContextWindow(messages, maxTokens);
        const prompt = await vulkanEngine.formatChat(managed.map(m => ({ role: m.role === 'tool' ? 'user' : m.role, content: m.content })));
        await vulkanEngine.generate(prompt, { maxTokens: Math.max(1, Math.min(maxTokens, 4096)), onToken: token => {
          if (!this.isGenerating) return;
          response += token;
          tokenWriter.push(streamSanitizer.push(token));
        } });
        tokenWriter.push(streamSanitizer.flushAll());
        tokenWriter.finish();
        return sanitizeLocalAnswer(response);
      })();
      this.activeCompletionPromise = task.then(() => {}, () => {});
      try { return await task; } catch (error) {
        this.noteGenerationFailure('max-tokens', error, { promptChars, backend: 'vulkan' });
        throw error;
      } finally { this.isGenerating = false; this.activeCompletionPromise = null; }
    }
    if (!this.context) throw new Error('No model loaded');
    if (this.isGenerating) throw new NativeTaskError('model-inference', 'busy', 'Generation already in progress');
    this.isGenerating = true;
    try {
      const managed = await this.manageContextWindow(messages, maxTokens);
      const oaiMessages = this.convertToOAIMessages(managed);
      const { settings } = useAppStore.getState();
      let fullResponse = '';
      const streamSanitizer = new LocalOutputStreamSanitizer();
      const tokenWriter = createTrimmedTokenWriter(extra.onToken);
      const ctx = this.context;
      const maxParams = { messages: oaiMessages, ...buildCompletionParams(settings, { disableCtxShift: this.shouldDisableCtxShift(), modelPath: this.currentModelPath, contextLength: this.currentSettings.contextLength }), n_predict: maxTokens, ...(extra.grammar ? { grammar: extra.grammar } : {}) };
      if (!extra.grammar && this.shouldPrime(oaiMessages)) await primeFirstWord(ctx, maxParams);
      const completionWork = this.inNativeCompletion(() => safeCompletion(ctx, () => ctx.completion(
        maxParams,
        (data) => {
          if (!this.isGenerating || !data.token) return;
          fullResponse += data.token;
          tokenWriter.push(streamSanitizer.push(data.token));
        },
      ), { label: 'generateWithMaxTokens', modelFile: this.currentModelPath ?? undefined, backend: this.selectedBackend, contextLength: this.currentSettings.contextLength, gpuLayers: this.activeGpuLayers }));
      this.activeCompletionPromise = completionWork.then(() => { }, () => { });
      try {
        const result = await completionWork;
        tokenWriter.push(streamSanitizer.flushAll());
        tokenWriter.finish();
        // Preserve the native prefill/decode timings for the existing model tester.
        // Wall-clock prompt time includes generation and must not be labeled prefill.
        recordLlamaTimings(result);
        return sanitizeLocalAnswer(fullResponse);
      } catch (error) {
        this.noteGenerationFailure('max-tokens', error, { promptChars });
        throw error;
      }
    } finally { this.isGenerating = false; this.activeCompletionPromise = null; }
  }

  /** Ephemeral, tools-free routing pass for two-pass tool selection (not user-facing). */
  async generateToolSelection(systemPrompt: string, userText: string): Promise<string> {
    const messages: Message[] = [
      { id: 'tool-select-sys', role: 'system', content: systemPrompt, timestamp: 0 },
      { id: 'tool-select-user', role: 'user', content: userText, timestamp: 0 },
    ];
    return this.generateWithMaxTokens(messages, 64);
  }
  /** On return to the app: a reply with no new token for a long time was frozen by Android while away. Stop it so the chat is not stuck. */
  private recoverStalledReply(): void {
    if (!this.isGenerating || !this.lastTokenAt) return;
    if (Date.now() - this.lastTokenAt < LLMService.STALL_MS) return;
    const seenAt = this.lastTokenAt;
    // Tokens, and a completion that finished while the app was away, reach JS only now. Let them land first:
    // a reply that moved on in the background must not be stopped just because JS could not see it.
    setTimeout(() => {
      if (!this.isGenerating || this.lastTokenAt !== seenAt) return;
      if (Date.now() - this.lastTokenAt < LLMService.STALL_MS) return;
      logger.warn('[LLM] reply stalled while the app was in the background; stopping it');
      this.lastTokenAt = 0;
      this.stopGeneration().catch(logIgnored('llm recoverStalledReply'));
    }, LLMService.STALL_GRACE_MS);
  }

  /**
   * Waits for the in-flight native completion to unwind after a stop request, bounded so a hung native
   * call cannot leave the Stop button spinning forever. A timed-out native call may still be active, so
   * the generating flag stays set and the next send receives the typed busy error instead of racing it.
   */
  private async waitForCompletionUnwind(): Promise<boolean> {
    const active = this.activeCompletionPromise;
    if (active === null) return true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const done = await Promise.race([
        active.then(() => true, () => true),
        new Promise<boolean>((resolve) => { timer = setTimeout(() => resolve(false), LLMService.STOP_UNWIND_MS); }),
      ]);
      if (done) this.activeCompletionPromise = null;
      return done;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
  async stopGeneration(): Promise<void> {
    if (this.vulkanLoaded) {
      await vulkanEngine.interrupt();
      if (!(await this.waitForCompletionUnwind())) {
        logger.warn('[LLM] stop timed out: the native Vulkan call is still unwinding');
        await recordModelHealth({ stage: 'inference', errorCode: 'timeout', message: 'Stopping the Vulkan reply took longer than 15 seconds; the native call is still active.', modelFile: this.currentModelPath ?? undefined, backend: 'vulkan' });
        return;
      }
      this.isGenerating = false;
      return;
    }
    if (this.context) { try { await this.context.stopCompletion(); } catch (e) { logger.log('[LLM] Stop error:', e); } }
    // Declare idle only AFTER the in-flight completion actually unwinds — llama cannot honor a
    // stop during prefill (a 2.6k-token KB prefill unwound ~9s on-device), so clearing the flag
    // early made the readiness check say "free" while the native context was still busy, racing
    // the user's next send straight into 'LLM service busy' / a stale-stop-killed empty turn.
    if (!(await this.waitForCompletionUnwind())) {
      logger.warn('[LLM] stop timed out: the native completion is still unwinding');
      await recordModelHealth({ stage: 'inference', errorCode: 'timeout', message: 'Stopping the reply took longer than 15 seconds; the native call is still active.', modelFile: this.currentModelPath ?? undefined, backend: this.selectedBackend, contextLength: this.currentSettings.contextLength });
      return;
    }
    this.isGenerating = false;
  }
  /** Wait (bounded) until no completion is in flight. Returns true when idle. */
  async waitForIdle(timeoutMs: number = 15000): Promise<boolean> {
    if (!this.isGenerating) return true;
    const active = this.activeCompletionPromise; // already swallow-wrapped, never rejects
    if (active !== null) await Promise.race([active, new Promise((r) => setTimeout(r, timeoutMs))]);
    return !this.isGenerating;
  }
  async clearKVCache(clearData: boolean = false): Promise<void> {
    if (!this.context || this.isGenerating) return;
    try { await (this.context as any).clearCache(clearData); } catch (e) { logger.log('[LLM] Clear cache error:', e); }
  }
  getEstimatedMemoryUsage() {
    const contextMemoryMB = this.context ? (this.currentSettings.contextLength || 2048) * 0.5 : 0;
    return { contextMemoryMB, totalEstimatedMB: contextMemoryMB };
  }
  getSelectedBackend(): InferenceBackend { return this.selectedBackend; }
  getAcceleratorAttempts(): string[] { return [...this.acceleratorAttempts]; }
  getGpuInfo(): { gpu: boolean; gpuBackend: string; gpuLayers: number; totalLayers?: number; requestedLayers?: number; reasonNoGPU: string } {
    if (this.vulkanLoaded) return { gpu: true, gpuBackend: 'Vulkan', gpuLayers: this.activeGpuLayers, totalLayers: this.totalModelLayers, requestedLayers: this.requestedGpuLayers, reasonNoGPU: this.gpuReason };
    const name = this.gpuEnabled && this.selectedBackend === INFERENCE_BACKENDS.HTP
      ? 'HTP / Hexagon NPU' : resolveGpuBackend(this.gpuEnabled, this.gpuDevices);
    return { gpu: this.gpuEnabled, gpuBackend: name, gpuLayers: this.activeGpuLayers, totalLayers: this.totalModelLayers, requestedLayers: this.requestedGpuLayers, reasonNoGPU: this.vulkanFallbackReason ?? this.gpuReason };
  }
  /** The user-facing notice for a load that silently downgraded to CPU (GPU requested, 0 layers
   *  offloaded — init failure/timeout, capability refusal, or a RAM cap). Null when nothing to report. */
  /** True when this model runs on the CPU on purpose (file type the GPU/NPU can't speed up). */
  isCpuForFileType(): boolean { return this.cpuForFileType; }
  /** True when the loaded model is drafting with its attached MTP file. */
  isMtpActive(): boolean { return this.mtpActive; }
  /** One short deterministic reply from the loaded model, judged for noise (see outputHealth.ts); null when nothing is loaded. */
  getLastOutputCheck(): OutputCheck | null { return this.lastOutputCheck; }
  /** True when replies run the prompt once first so the GPU's first word is right (see outputHealth.primeFirstWord). */
  usesFirstWordWorkaround(): boolean { return this.firstWordWorkaround; }
  getShortPromptStatus(): 'ok' | 'workaround' | 'unreliable' { return this.shortPromptStatus; }
  /** How the loaded model does at several prompt lengths (a diagnostic; see outputHealth.scanPromptLengths). */
  async scanPromptLengths(): Promise<string[]> { return this.context ? scanPromptLengths(this.context, this.isGemma4Model()) : []; }
  /** The workaround applies to short prompts only: a longer one is not affected, and a long prompt may not be reusable from the cache. */
  private shouldPrime(oaiMessages: Array<{ content?: unknown }>): boolean { return this.firstWordWorkaround && estimatePromptTokens(oaiMessages) < SHORT_PROMPT_TOKENS; }
  async runOutputCheck(): Promise<OutputCheck | null> {
    if (!this.context) return null;
    return runOutputCheck(this.context, { isGemma4: this.isGemma4Model() });
  }
  getBackendFallbackNotice(): string | null {
    if (this.acceleratorAttempts.length && (this.context || this.vulkanLoaded)) {
      const verb = this.requestedBackendAtLoad === INFERENCE_BACKENDS.AUTO ? 'Auto selected' : 'Running on';
      return `${verb} ${this.selectedBackend.toUpperCase()} after: ${this.acceleratorAttempts.join(' | ')}`;
    }
    if (this.vulkanFallbackReason) return `Vulkan unavailable: ${this.vulkanFallbackReason}${this.context ? '. Auto chose another accelerator.' : '. GPU-only mode did not fall back to CPU.'}`;
    if (!this.context) return null;
    if (this.cpuForFileType) return null;
    return describeGpuFallback({ requestedGpuLayers: this.requestedGpuLayers, activeGpuLayers: this.activeGpuLayers, gpuAttemptFailed: this.gpuAttemptFailed });
  }
  isCurrentlyGenerating(): boolean { return this.isGenerating; }
  private formatMessages(messages: Message[]): string { return formatLlamaMessages(messages, this.supportsVision(), this.multimodalSupport?.audio ?? false); }
  private convertToOAIMessages(messages: Message[]): RNLlamaOAICompatibleMessage[] { return buildOAIMessages(messages, this.multimodalSupport?.audio ?? false, this.supportsVision()); }
  async getModelInfo() { return (this.vulkanLoaded || this.context) ? { contextLength: this.currentSettings.contextLength, vocabSize: 0 } : null; }
  async tokenize(text: string) {
    if (this.vulkanLoaded) return vulkanEngine.tokenize(text);
    if (!this.context) throw new Error('No model loaded');
    return (await this.context.tokenize(text)).tokens || [];
  }
  async getTokenCount(text: string) {
    if (this.vulkanLoaded) return (await vulkanEngine.tokenize(text)).length;
    if (!this.context) throw new Error('No model loaded');
    return (await this.context.tokenize(text)).tokens?.length || 0;
  }
  async estimateContextUsage(messages: Message[]) {
    const tokenCount = await this.getTokenCount(this.formatMessages(messages));
    const ctxLen = this.currentSettings.contextLength || APP_CONFIG.maxContextLength;
    return { tokenCount, percentUsed: (tokenCount / ctxLen) * 100, willFit: tokenCount < ctxLen * 0.9 };
  }
  getFormattedPrompt(messages: Message[]): string { return this.formatMessages(messages); }
  async getContextDebugInfo(messages: Message[]) {
    // This runs before every send. The fit above already tokenized exactly this formatted prompt, so its count is reused instead
    // of a second native pass over the whole conversation.
    const fitted = await this.fitContextWindow(messages);
    const managed = fitted.messages;
    const fmt = this.formatMessages(managed);
    let tokens = fitted.promptTokens ?? 0;
    if (fitted.promptTokens === undefined) {
      try { if (this.context) tokens = (await this.context.tokenize(fmt)).tokens?.length || 0; }
      catch { tokens = Math.ceil(fmt.length / 4); }
    }
    const sys = (m: Message[]) => m.filter(x => x.role === 'system').length;
    const ctx = this.currentSettings.contextLength || APP_CONFIG.maxContextLength;
    return {
      originalMessageCount: messages.length, managedMessageCount: managed.length,
      truncatedCount: (messages.length - sys(messages)) - (managed.length - sys(managed)),
      formattedPrompt: fmt, estimatedTokens: tokens, maxContextLength: ctx, contextUsagePercent: (tokens / ctx) * 100
    };
  }
  updatePerformanceSettings(settings: Partial<LLMPerformanceSettings>): void {
    this.currentSettings = { ...this.currentSettings, ...settings };
    logger.log('[LLM] Performance settings updated:', this.currentSettings);
  }
  getPerformanceSettings(): LLMPerformanceSettings { return { ...this.currentSettings }; }
  getPerformanceStats(): LLMPerformanceStats { return { ...this.performanceStats }; }
}
export const llmService = new LLMService();
setFootprintReader(() => hardwareService.getProcessMemory());
setBackendProvider(() => llmService.getSelectedBackend());

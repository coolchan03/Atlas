// GenerationService helpers (extracted to keep generationService.ts small). Each receives
// the GenerationService instance as `svc: any` and mutates its internal state.
import { withModelMemory } from '../atlasTools/speed';
import { llmService } from './llm';
import { liteRTService } from './litert';
import { getActiveEngineService } from './engines';
import { useAppStore, useChatStore, useRemoteServerStore } from '../stores';
import { activeAgentOverrides } from '../agents/activeAgentOverrides';
import type { Message, GenerationMeta } from '../types';
import { runToolLoop, buildLiteRTHistory, toolReceiptThisTurn } from './generationToolLoop';
import { effectiveCacheType } from './llmHelpers';
import { modelInputImageUris, modelInputAudioUris } from './modelMedia';
import { clearModelFailure } from './modelFailureHandler';
import { saveGenerationCheckpoint } from './generationCheckpoint';
import { classifyModelError, isModelInferenceError, recordModelHealth } from './modelHealth';
import { recordCompatibilityOutcome } from './modelCompatibility';
import { isSessionOnlyChat } from './tools/chatPrivacy';
import type { ToolResult } from './tools/types';
import type { GenerationOptions, CompletionResult, StreamCallbacks } from './providers/types';
import { generateStreamWithFallback } from './remoteFallback';
import logger from '../utils/logger';
import { logIgnored } from '../utils/logIgnored';
import { reconcileStreamedAnswer } from './streamReconcile';
import { lessonsUsedThisTurn } from '../learning/learnedNote';
import { turnSources } from './rag/turnSources';
import { diagnosticChatId, diagnosticChatError } from './tools/chatPrivacy';
import { currentUndoRun } from './undo/undoLog';
import { finalizeModelRequest } from './promptComposer';

// ~12 streamed UI updates/sec stays smooth while reducing redraw competition with inference.
const FLUSH_INTERVAL_MS = 80;

/**
 * Keep whatever the user has ALREADY seen when a generation errors mid-stream — never discard shown output
 * (device 2026-07-14, the Stop-drops-partial principle extended to the error path, for llama/litert/remote
 * alike). Flush any buffered tokens to the store, then finalizeStreamingMessage: it persists content OR
 * reasoning and resets the streaming state either way (a strict superset of clearStreamingMessage; an empty
 * stream just resets, adding no message). Mirrors GenerationService.keepShownPartialOrClear on the stop path.
 */
function keepShownPartialOnError(svc: any, conversationId: string): void {
  if (svc.flushTimer) { clearTimeout(svc.flushTimer); svc.flushTimer = null; }
  svc.forceFlushTokens();
  const generationTime = svc.state.startTime ? Date.now() - svc.state.startTime : undefined;
  useChatStore.getState().finalizeStreamingMessage(conversationId, generationTime, buildGenerationMetaImpl(svc));
  svc.resetState();
}
type StreamChunk = string | { content?: string; reasoningContent?: string };

/** Returns true when the currently active model uses LiteRT engine. */
function isLiteRTActive(): boolean {
  return getActiveEngineService() === liteRTService;
}

/** Model metadata for health and compatibility records. No chat text. */
export function activeModelHealthInfo(): { model?: string; modelId?: string; backend?: string; contextLength?: number } {
  try {
    const { downloadedModels, activeModelId, settings } = useAppStore.getState();
    const model = downloadedModels.find((m: any) => m.id === activeModelId);
    const file = model?.fileName || model?.filePath;
    const lite = isLiteRTActive();
    const backend = lite ? (liteRTService.getActiveBackend?.() ?? 'litert') : (llmService.getSelectedBackend?.() ?? settings.inferenceBackend);
    const contextLength = lite ? undefined : llmService.getPerformanceSettings?.().contextLength;
    return {
      ...(file ? { model: String(file).split('/').pop() } : {}),
      ...(activeModelId ? { modelId: activeModelId } : {}),
      ...(backend ? { backend: String(backend) } : {}),
      ...(contextLength ? { contextLength } : {}),
    };
  } catch { return {}; }
}

/** Records a local model failure and compatibility outcome. Skips duplicate health record when safeCompletion already wrote one. */
export async function recordLocalModelFailure(conversationId: string, error: unknown, backendOverride?: string): Promise<void> {
  try {
    const code = classifyModelError(error);
    const info = activeModelHealthInfo();
    const backend = backendOverride ?? info.backend;
    if (!isModelInferenceError(error)) {
      const message = error instanceof Error ? error.message : String(error);
      await recordModelHealth({
        stage: 'inference', errorCode: code, error: message,
        modelFile: info.model, modelId: info.modelId, backend, contextLength: info.contextLength,
      });
    }
    await recordCompatibilityOutcome({ modelFile: info.model, modelId: info.modelId, backend, result: 'failed', reasonCode: code });
  } catch (skippedError) { /* diagnostics only: never replace the generation error */ logIgnored('generationServiceHelpers.ts recordLocalModelFailure')(skippedError); }
  void conversationId;
}

export interface GenerationRequest {
  conversationId: string;
  messages: Message[];
  onFirstToken?: () => void;
}

export interface GenerationWithToolsRequest {
  conversationId: string;
  messages: Message[];
  options: {
    enabledToolIds: string[];
    projectId?: string;
    agentConsentApproved?: boolean;
    modelTier?: import('./tools/modelToolBudget').ModelTier;
    onToolCallStart?: (name: string, args: Record<string, any>) => void;
    onToolCallComplete?: (name: string, result: ToolResult) => void;
    onFirstToken?: () => void;
  };
}

function buildLiteRTMeta(svc: any, modelName: string | undefined): GenerationMeta {
  const backend = liteRTService.getActiveBackend() ?? 'cpu';
  const stats = svc.liteRTBenchmarkStats ?? liteRTService.getLastBenchmarkStats();
  if (stats) {
    return {
      gpu: backend !== 'cpu',
      gpuBackend: backend.toUpperCase(),
      modelName,
      decodeTokensPerSecond: stats.decodeTokensPerSecond,
      prefillTokensPerSecond: stats.prefillTokensPerSecond,
      timeToFirstToken: stats.ttft,
      tokenCount: stats.prefillTokenCount,
      modelLoadTimeSeconds: stats.initTimeSeconds > 0 ? stats.initTimeSeconds : undefined,
    };
  }
  const contentLength = svc.state.streamingContent?.length ?? 0;
  const estimatedTokenCount = Math.ceil(contentLength / 4);
  const genTime = svc.state.startTime ? (Date.now() - svc.state.startTime) / 1000 : 0;
  return {
    gpu: backend !== 'cpu',
    gpuBackend: backend.toUpperCase(),
    modelName,
    tokenCount: estimatedTokenCount,
    tokensPerSecond: genTime > 0 && estimatedTokenCount > 0 ? estimatedTokenCount / genTime : undefined,
  };
}

export function buildGenerationMetaImpl(svc: any): GenerationMeta {
  const meta = buildBaseGenerationMeta(svc);
  const routed = svc.state?.routedToolNames;
  if (Array.isArray(routed) && routed.length > 0) meta.routedToolNames = routed;
  const lessons = lessonsUsedThisTurn();
  if (lessons.length > 0) meta.lessonsUsed = lessons;
  const excerpts = turnSources();
  if (excerpts.length > 0) meta.sources = excerpts;
  const tools = toolReceiptThisTurn();
  if (tools.length > 0) meta.toolsUsed = tools;
  const run = currentUndoRun();
  if (run) meta.undoRun = run;
  return meta;
}
function buildBaseGenerationMeta(svc: any): GenerationMeta {
  if (svc.isUsingRemoteProvider()) {
    const remoteStore = useRemoteServerStore.getState();
    const activeServer = remoteStore.getActiveServer();
    const contentLength = svc.state.streamingContent.length + svc.totalReasoningLength;
    const estimatedTokens = Math.ceil(contentLength / 4);
    const generationTime = svc.state.startTime ? (Date.now() - svc.state.startTime) / 1000 : 0;
    const tokensPerSecond = generationTime > 0 ? estimatedTokens / generationTime : undefined;
    return {
      gpu: false,
      gpuBackend: 'Remote',
      modelName: activeServer?.name || 'Remote Model',
      tokenCount: estimatedTokens,
      tokensPerSecond,
      timeToFirstToken: svc.remoteTimeToFirstToken,
    };
  }

  const { downloadedModels, activeModelId, settings } = useAppStore.getState();
  const modelName = downloadedModels.find((m: any) => m.id === activeModelId)?.name;

  if (isLiteRTActive()) {
    return buildLiteRTMeta(svc, modelName);
  }

  const { gpu, gpuBackend, gpuLayers } = llmService.getGpuInfo();
  const perf = llmService.getPerformanceStats();
  const own = withModelMemory(settings, activeModelId ?? undefined);
  return {
    gpu, gpuBackend, gpuLayers,
    modelName,
    tokensPerSecond: perf.lastTokensPerSecond,
    decodeTokensPerSecond: perf.lastDecodeTokensPerSecond,
    timeToFirstToken: perf.lastTimeToFirstToken,
    tokenCount: perf.lastTokenCount,
    // The backend and cache this model really loaded with (its own speed-test result over the global settings), so the label matches the run.
    cacheType: effectiveCacheType(own.inferenceBackend, own.cacheType, llmService.getLoadedModelPath?.() ?? undefined),
    truncated: perf.lastTruncated,
  };
}

function handleStreamChunk(svc: any, chunk: { content?: string; reasoningContent?: string }): void {
  if (chunk.content) {
    if (!svc.state.streamingContent && svc.remoteTimeToFirstToken === undefined) {
      svc.remoteTimeToFirstToken = svc.state.startTime
        ? (Date.now() - svc.state.startTime) / 1000
        : undefined;
    }
    svc.state.streamingContent += chunk.content;
    svc.tokenBuffer += chunk.content;
  }
  if (chunk.reasoningContent) {
    svc.reasoningBuffer += chunk.reasoningContent;
    svc.totalReasoningLength += chunk.reasoningContent.length;
  }
}

export function buildToolLoopHandlersImpl(svc: any) {
  return {
    isAborted: () => svc.abortRequested,
    onThinkingDone: () => svc.updateState({ isThinking: false }),
    onStream: (data: StreamChunk) => {
      if (svc.abortRequested) return;
      const chunk = typeof data === 'string' ? { content: data } : data;
      handleStreamChunk(svc, chunk);
      if (!svc.flushTimer) {
        svc.flushTimer = setTimeout(() => svc.flushTokenBuffer(), FLUSH_INTERVAL_MS);
      }
    },
    onStreamReset: () => {
      svc.forceFlushTokens();
      svc.state.streamingContent = '';
      svc.tokenBuffer = '';
    },
    onFinalResponse: (content: string) => {
      svc.state.streamingContent = content;
      useChatStore.getState().appendToStreamingMessage(content);
    },
    onToolsRouted: (names: string[]) => { svc.state.routedToolNames = names; },
  };
}

async function checkProviderReadiness(svc: any): Promise<string | null> {
  if (svc.isUsingRemoteProvider()) {
    const provider = svc.getCurrentProvider();
    if (!provider) return 'Remote provider not found';
    const ready = await provider.isReady();
    if (!ready) return 'Remote provider not ready';
  } else if (isLiteRTActive()) {
    if (!liteRTService.isModelLoaded()) return 'No LiteRT model loaded';
  } else {
    if (!llmService.isModelLoaded()) return 'No model loaded';
    // A still-unwinding completion (a stop can only take effect once prefill finishes) is NOT an
    // error — wait for the engine to go idle instead of failing the user's send. Only a genuinely
    // stuck/concurrent generation (still busy after the bounded wait) surfaces the busy error.
    if (llmService.isCurrentlyGenerating() && !(await llmService.waitForIdle())) return 'LLM service busy';
  }
  return null;
}

export async function prepareGenerationImpl(svc: any, conversationId: string): Promise<boolean> {
  if (svc.state.isGenerating) return false;
  // A NEW attempt owns the text failure surface: clear any card left by a previous failed/stopped
  // attempt at the ONE dispatch seam every path (send/retry/regenerate, local/remote, with/without
  // tools) funnels through — a stale card must never sit next to a live stream (device IMG 00:23).
  clearModelFailure('text');
  svc.updateState({
    isGenerating: true, isThinking: true, conversationId,
    streamingContent: '', startTime: Date.now(),
  });
  svc.state.routedToolNames = undefined; // reset so a prior turn's tools don't leak
  useChatStore.getState().startStreaming(conversationId);
  // Drain pending native stop so LLM is idle before we start.
  if (svc.pendingStop !== null) await svc.pendingStop;
  if (!svc.state.isGenerating) return false; // stop called during drain
  svc.abortRequested = false;

  const readinessError = await checkProviderReadiness(svc);
  if (readinessError) {
    svc.resetState();
    useChatStore.getState().clearStreamingMessage();
    throw new Error(readinessError);
  }

  svc.tokenBuffer = '';
  svc.reasoningBuffer = '';
  svc.totalReasoningLength = 0;
  svc.remoteTimeToFirstToken = undefined;
  // Save a checkpoint before inference starts, so a native crash leaves a named unfinished turn. Private
  // chats are session-only and never get a persistent checkpoint.
  if (!isSessionOnlyChat(conversationId)) {
    const info = activeModelHealthInfo();
    const remote = svc.isUsingRemoteProvider?.();
    await saveGenerationCheckpoint({
      chatId: conversationId,
      ...(remote ? { model: 'Remote model', backend: 'remote' } : info),
    });
  }
  return true;
}

function assertLiteRTImageSupport(
  imageUris: string[] | undefined,
  svc: any,
  chatStore: ReturnType<typeof useChatStore.getState>,
): void {
  if (!imageUris || imageUris.length === 0) return;
  const { downloadedModels, activeModelId } = useAppStore.getState();
  const activeModel = downloadedModels.find((m: any) => m.id === activeModelId);
  const liteRTActiveModel = activeModel?.engine === 'litert' ? activeModel : null;
  if (!liteRTActiveModel?.liteRTVision) {
    chatStore.clearStreamingMessage();
    svc.resetState();
    throw new Error('This model does not support images. Import it with vision enabled, or remove the image.');
  }
}

// assertLiteRTAudioSupport removed: audio is transcript-only (modelInputAudioUris always []), so it
// only ever wrongly hard-rejected a non-audio LiteRT model carrying a voice note. Re-gate at modelMedia.

async function runLiteRTResponseImpl(svc: any, req: GenerationRequest): Promise<void> {
  const { conversationId, onFirstToken } = req;
  const finalized = finalizeModelRequest(req.messages, { provider: 'litert' });
  const messages = finalized.messages;
  const chatStore = useChatStore.getState();
  let firstTokenReceived = false;
  let jsTtftSeconds: number | undefined;

  const lastUser = [...messages].reverse().find(m => m.role === 'user');
  if (!lastUser) {
    chatStore.clearStreamingMessage();
    svc.resetState();
    return;
  }
  const systemMsg = messages.find(m => m.role === 'system');
  const systemPrompt = typeof systemMsg?.content === 'string' ? systemMsg.content : '';
  const allAttachments = lastUser.attachments ?? [];
  // Single source of truth (modelMedia): images may be model input; a voice note is transcript-only
  // (audioUris ALWAYS empty — transcript is already in lastUser.content), matching the llama/OAI path.
  const imageUris = modelInputImageUris(allAttachments);
  const audioUris = modelInputAudioUris(allAttachments);

  assertLiteRTImageSupport(imageUris, svc, chatStore);

  const history = buildLiteRTHistory(messages);

  let nativeFailure: Error | null = null;
  // The native send can return before the reply is over, so the turn waits here for its last callback.
  let finishTurn: () => void = () => undefined;
  const turnDone = new Promise<void>(resolve => { finishTurn = resolve; });
  try {
    const { settings } = useAppStore.getState();
    await liteRTService.prepareConversation(conversationId, systemPrompt, {
      samplerConfig: { temperature: settings.liteRTTemperature, topP: settings.liteRTTopP },
      history,
    });

    await liteRTService.sendMessage(
      typeof lastUser.content === 'string' ? lastUser.content : '',
      {
        onToken: (token: string) => {
          if (svc.abortRequested) return;
          if (jsTtftSeconds === undefined && svc.state.startTime) {
            jsTtftSeconds = (Date.now() - svc.state.startTime) / 1000;
          }
          if (!firstTokenReceived) {
            firstTokenReceived = true;
            svc.updateState({ isThinking: false });
            onFirstToken?.();
          }
          svc.state.streamingContent += token;
          svc.tokenBuffer += token;
          if (!svc.flushTimer) {
            svc.flushTimer = setTimeout(() => svc.flushTokenBuffer(), FLUSH_INTERVAL_MS);
          }
        },
        onReasoning: (token: string) => {
          if (svc.abortRequested) return;
          // Capture TTFT on first thinking token so it reflects time-to-first-visible-output
          if (jsTtftSeconds === undefined && svc.state.startTime) {
            jsTtftSeconds = (Date.now() - svc.state.startTime) / 1000;
          }
          svc.reasoningBuffer += token;
          if (!svc.flushTimer) {
            svc.flushTimer = setTimeout(() => svc.flushTokenBuffer(), FLUSH_INTERVAL_MS);
          }
        },
        onComplete: (_content: string, _reasoning: string, stats) => {
          finishTurn();
          if (svc.abortRequested) return;
          svc.forceFlushTokens();
          svc.liteRTBenchmarkStats = stats ? { ...stats, ttft: jsTtftSeconds ?? stats.ttft } : stats;
          const generationTime = svc.state.startTime ? Date.now() - svc.state.startTime : undefined;
          chatStore.finalizeStreamingMessage(conversationId, generationTime, buildGenerationMetaImpl(svc));
          svc.checkSharePrompt();
          svc.resetState();
          const liteInfo = activeModelHealthInfo();
          void recordCompatibilityOutcome({ modelFile: liteInfo.model, modelId: liteInfo.modelId, backend: 'litert', result: 'reply-ok' });
        },
        onError: (err: Error) => {
          finishTurn();
          if (svc.abortRequested) return;
          logger.error('[LiteRT] sendMessage error:', diagnosticChatError(conversationId, err));
          nativeFailure = err;
          void recordLocalModelFailure(conversationId, err, 'litert');
          keepShownPartialOnError(svc, conversationId); // keep the partial the user already saw
        },
      },
      { imageUris, audioUris },
    );
    // A native call that returns without a reply still has to hear back, unless the person stopped it.
    // Stop silences the native callbacks, so a stop request ends the wait too.
    let stopWatch: ReturnType<typeof setInterval> | undefined;
    const stopped = new Promise<void>(resolve => {
      stopWatch = setInterval(() => { if (svc.abortRequested) resolve(); }, 200);
    });
    try { await Promise.race([turnDone, stopped]); } finally { clearInterval(stopWatch); }
    // A device error before any text arrived must reach the person; otherwise the turn reads as an empty reply.
    if (nativeFailure && !firstTokenReceived) throw nativeFailure;
  } catch (error: any) {
    if (svc.abortRequested) return;
    keepShownPartialOnError(svc, conversationId);
    throw error;
  }
}

export async function generateResponseImpl(
  svc: any,
  req: GenerationRequest,
): Promise<void> {
  const { conversationId, messages, onFirstToken } = req;
  if (!(await prepareGenerationImpl(svc, conversationId))) return;

  if (isLiteRTActive()) {
    return runLiteRTResponseImpl(svc, req);
  }

  const chatStore = useChatStore.getState();
  let firstTokenReceived = false;

  // llama.cpp path — unchanged
  try {
    await llmService.generateResponse(messages, {
      onStream: (data) => {
        if (svc.abortRequested) return;
        const chunk = typeof data === 'string' ? { content: data, reasoningContent: undefined } : data;
        if (!firstTokenReceived) {
          firstTokenReceived = true;
          svc.updateState({ isThinking: false });
          onFirstToken?.();
        }
        if (chunk.content) {
          svc.state.streamingContent += chunk.content;
          svc.tokenBuffer += chunk.content;
        }
        if (chunk.reasoningContent) {
          svc.reasoningBuffer += chunk.reasoningContent;
        }
        if (!svc.flushTimer) svc.flushTimer = setTimeout(() => svc.flushTokenBuffer(), FLUSH_INTERVAL_MS);
      },
      onComplete: (result) => {
        // If aborted, stopGeneration() already handled cleanup — don't clobber new generation state.
        if (svc.abortRequested) return;
        svc.forceFlushTokens();
        reconcileStreamedAnswer(result?.parsedContent);
        const generationTime = svc.state.startTime ? Date.now() - svc.state.startTime : undefined;
        chatStore.finalizeStreamingMessage(conversationId, generationTime, buildGenerationMetaImpl(svc));
        svc.checkSharePrompt();
        svc.resetState();
        const info = activeModelHealthInfo();
        void recordCompatibilityOutcome({ modelFile: info.model, modelId: info.modelId, backend: info.backend, result: 'reply-ok' });
      },
    });
  } catch (error) {
    if (svc.abortRequested) return;
    logger.error('[GenerationService] Generation error:', diagnosticChatError(conversationId, error));
    await recordLocalModelFailure(conversationId, error);
    keepShownPartialOnError(svc, conversationId);
    throw error;
  }
}

export async function generateRemoteResponseImpl(
  svc: any,
  req: GenerationRequest,
): Promise<void> {
  const { conversationId, messages, onFirstToken } = req;
  if (!(await prepareGenerationImpl(svc, conversationId))) return;
  const chatStore = useChatStore.getState();
  const provider = svc.getCurrentProvider();

  if (!provider) { svc.resetState(); throw new Error('No remote provider available'); }
  let firstTokenReceived = false;
  svc.remoteTimeToFirstToken = undefined;

  svc.currentRemoteAbortController = new AbortController();
  // Capture signal per-generation so callbacks stay guarded even after
  // abortRequested is reset by the next generation's prepareGeneration().
  const { signal: generationSignal } = svc.currentRemoteAbortController;

  const { temperature, maxTokens, topP, thinkingEnabled } = useAppStore.getState().settings;
  const overrides = activeAgentOverrides();
  const options: GenerationOptions = {
    temperature: overrides.temperature ?? temperature,
    maxTokens: overrides.maxTokens ?? maxTokens,
    topP: overrides.topP ?? topP,
    stopSequences: [],
    enableThinking: thinkingEnabled && provider.capabilities.supportsThinking,
  };

  try {
    // Key rotation and backup servers run inside the fallback runner. An error here means every attempt failed;
    // the catch below logs it and keeps whatever words already reached the screen.
    const callbacks: StreamCallbacks = {
      onToken: (token: string) => {
        if (generationSignal.aborted) return;
        if (!firstTokenReceived) {
          firstTokenReceived = true;
          svc.remoteTimeToFirstToken = svc.state.startTime
            ? (Date.now() - svc.state.startTime) / 1000
            : undefined;
          svc.updateState({ isThinking: false });
          onFirstToken?.();
        }
        svc.state.streamingContent += token;
        svc.tokenBuffer += token;
        if (!svc.flushTimer) {
          svc.flushTimer = setTimeout(() => svc.flushTokenBuffer(), FLUSH_INTERVAL_MS);
        }
      },
      onReasoning: (content: string) => {
        if (generationSignal.aborted) return;
        svc.reasoningBuffer += content;
        svc.totalReasoningLength += content.length;
        if (!svc.flushTimer) {
          svc.flushTimer = setTimeout(() => svc.flushTokenBuffer(), FLUSH_INTERVAL_MS);
        }
      },
      onComplete: (_result: CompletionResult) => {
        if (generationSignal.aborted) return;
        svc.forceFlushTokens();
        const generationTime = svc.state.startTime ? Date.now() - svc.state.startTime : undefined;
        chatStore.finalizeStreamingMessage(conversationId, generationTime, buildGenerationMetaImpl(svc));
        svc.checkSharePrompt();
        svc.resetState();
      },
      onError: () => { /* The runner rejects with this error; the catch below handles it once. */ },
    };
    await generateStreamWithFallback({
      provider, messages, options, callbacks,
      thinkingRequested: thinkingEnabled,
      hasOutput: () => firstTokenReceived,
    });
  } catch (error) {
    if (generationSignal.aborted) return;
    logger.error('[GenerationService] Remote generation error:', diagnosticChatError(conversationId, error));
    // A generation/API error does not prove the server is unreachable.
    // Preserve health here; explicit endpoint probes own reachability status.
    keepShownPartialOnError(svc, conversationId);
    throw error;
  } finally {
    svc.currentRemoteAbortController = null;
  }
}

export async function generateRemoteWithToolsImpl(
  svc: any,
  req: GenerationWithToolsRequest,
): Promise<void> {
  const { conversationId, messages, options } = req;
  logger.log(`[GenService][DEBUG] generateRemoteWithToolsImpl — conv=${diagnosticChatId(conversationId)}, messages=${messages.length}, enabledToolIds=[${options.enabledToolIds.join(', ')}]`);
  if (!(await prepareGenerationImpl(svc, conversationId))) {
    logger.log(`[GenService][DEBUG] prepareGeneration returned false, aborting`);
    return;
  }
  const provider = svc.getCurrentProvider();

  if (!provider) { svc.resetState(); throw new Error('No remote provider available'); }
  logger.log(`[GenService][DEBUG] Provider ready — type=${provider.type}, capabilities=${JSON.stringify(provider.capabilities)}`);

  const { enabledToolIds, projectId, agentConsentApproved, modelTier, ...callbacks } = options;

  try {
    // Use the same tool loop but with remote provider
    await runToolLoop({
      conversationId, messages, enabledToolIds, projectId, callbacks, agentConsentApproved, modelTier,
      ...buildToolLoopHandlersImpl(svc),
      forceRemote: true,
    });

    if (svc.abortRequested) {
      logger.log(`[GenService][DEBUG] Generation was aborted, skipping finalize`);
    } else {
      svc.forceFlushTokens();
      const generationTime = svc.state.startTime ? Date.now() - svc.state.startTime : undefined;
      logger.log(`[GenService][DEBUG] Finalizing — streamingContent length=${svc.state.streamingContent?.length || 0}, generationTime=${generationTime}ms`);
      useChatStore.getState().finalizeStreamingMessage(
        conversationId, generationTime, buildGenerationMetaImpl(svc),
      );
      svc.checkSharePrompt();
      svc.resetState();
    }
  } catch (error) {
    if (svc.abortRequested) return;
    logger.error('[GenerationService] Remote tool generation error:', diagnosticChatError(conversationId, error));
    // Reset generating state on error, else isGenerating stays stuck → red stop, next send blocked (2026-07-14).
    keepShownPartialOnError(svc, conversationId);
    throw error;
  }
}

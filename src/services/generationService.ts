import { liveCameraActive } from '../atlasVoice/liveCameraActivity';
/** GenerationService - Handles LLM generation independently of UI lifecycle */
import { setChatBusyProbe } from './chatBusy';
import { setChatProbe } from './backgroundWork';
import { llmService } from './llm';
import { liteRTService } from './litert';
import { stopAllTextEngines } from './engines';
import { useAppStore, useChatStore, useRemoteServerStore } from '../stores';
import { Message, GenerationMeta, MediaAttachment } from '../types';
import { runToolLoop } from './generationToolLoop';
import type { ModelTier } from './tools/modelToolBudget';
import type { ToolResult } from './tools/types';
import { providerRegistry } from './providers';
import logger from '../utils/logger';
import { startStallWatchdog, toolTurnStallLimit } from './generationWatchdog';
import { resetReplyProgress, useReplyProgress } from './progress/replyProgress';
import { holdScreenAwake, releaseScreenAwake } from '../atlasTools/runtimePower';
import { maybeScheduleSharePrompt } from '../utils/sharePrompt';
import { remoteServerManager } from './remoteServerManager';
import { recordRemoteSend } from './privacyLog';
import { diagnosticChatId, diagnosticChatError } from './tools/chatPrivacy';
import { assertWithinMonthlyCap, recordRemoteUsage } from './remoteUsage';
import { yieldToChat } from './llmJobQueue';
import { logIgnored } from '../utils/logIgnored';
import { setBlankChatPinProvider } from '../stores/blankChats';
import { clearGenerationCheckpoint } from './generationCheckpoint';
import {
  buildGenerationMetaImpl,
  buildToolLoopHandlersImpl,
  prepareGenerationImpl,
  generateResponseImpl,
  generateRemoteResponseImpl,
  generateRemoteWithToolsImpl,
  recordLocalModelFailure,
  type GenerationWithToolsRequest,
} from './generationServiceHelpers';

const SHARE_PROMPT_DELAY_MS = 1500;
type StreamChunk = string | { content?: string; reasoningContent?: string };

export interface QueuedMessage {
  id: string; conversationId: string; text: string;
  attachments?: MediaAttachment[]; messageText: string;
  /** The modality the user forced for THIS send (force/disabled/auto). Carried through the queue so a
   *  message the user explicitly forced to image mode is dispatched as image on drain — never re-decided
   *  at 'auto' by resolveTurnKind (#510: a queued force-image send generated as text). */
  imageMode?: 'auto' | 'force' | 'disabled';
}

export interface GenerationState {
  isGenerating: boolean;
  isThinking: boolean;
  conversationId: string | null;
  streamingContent: string;
  startTime: number | null;
  queuedMessages: QueuedMessage[];
}

type GenerationListener = (state: GenerationState) => void;
type QueueProcessor = (item: QueuedMessage) => Promise<void>;

class GenerationService {
  private state: GenerationState = {
    isGenerating: false, isThinking: false, conversationId: null,
    streamingContent: '', startTime: null, queuedMessages: [],
  };

  constructor() {
    // A new chat whose first message is still queued has no messages yet: blank-chat cleanup must keep it until it goes out.
    setBlankChatPinProvider(() => this.state.queuedMessages.map((m) => m.conversationId));
  }

  private listeners: Set<GenerationListener> = new Set();
  private abortRequested: boolean = false;
  /** Whether the last/active generation was stopped by the user — lets callers skip a
   *  "no response" retry prompt when the empty result was an intentional abort. */
  wasAborted(): boolean { return this.abortRequested; }
  private pendingStop: Promise<void> | null = null;
  private queueProcessor: QueueProcessor | null = null;
  private currentRemoteAbortController: AbortController | null = null;
  private activeRemoteProviderAtStart: any = null;
  private remoteTimeToFirstToken: number | undefined;

  // Token batching — collect tokens and flush to UI at a controlled rate
  private tokenBuffer: string = '';
  private reasoningBuffer: string = '';
  private totalReasoningLength: number = 0;
  private flushTimer: ReturnType<typeof setTimeout> | null = null;

  /** Get the current provider (local or remote) */
  private getCurrentProvider() {
    const activeServerId = useRemoteServerStore.getState().activeServerId;
    if (activeServerId) {
      return providerRegistry.getProvider(activeServerId);
    }
    return providerRegistry.getProvider('local');
  }

  private async ensurePersistedRemoteProviderReady(): Promise<void> {
    const { activeServerId, activeRemoteTextModelId } = useRemoteServerStore.getState();
    if (!activeServerId || !activeRemoteTextModelId || providerRegistry.hasProvider(activeServerId)) return;
    try {
      await remoteServerManager.setActiveRemoteTextModel(activeServerId, activeRemoteTextModelId);
    } catch (error) {
      // Never silently route a persisted remote selection to an unrelated local
      // backend merely because startup provider hydration has not finished.
      logger.error('[GenerationService] Failed to restore selected remote provider:', error);
    }
  }

  /** Check if using a remote provider */
  private isUsingRemoteProvider(): boolean {
    const { activeServerId } = useRemoteServerStore.getState();
    const hasProvider = activeServerId ? providerRegistry.hasProvider(activeServerId) : false;
    const localLoaded = llmService.isModelLoaded() || liteRTService.isModelLoaded();
    logger.log(`[REMOTE-SM] isUsingRemoteProvider? activeServerId=${activeServerId ?? 'none'} hasProvider=${hasProvider} localLoaded=${localLoaded}`);
    if (!activeServerId) return false;
    // Provider must be registered (not just persisted from a previous session)
    if (!hasProvider) return false;
    // If a local model is loaded, prefer it over the remote server.
    // Log a warning so this is diagnosable if a user selects remote but gets local responses.
    if (localLoaded) {
      logger.warn('[GenerationService] Local model is loaded — preferring local over active remote server:', activeServerId);
      return false;
    }
    return true;
  }

  private flushTokenBuffer(): void {
    const store = useChatStore.getState();
    if (this.tokenBuffer) {
      store.appendToStreamingMessage(this.tokenBuffer);
      this.tokenBuffer = '';
    }
    if (this.reasoningBuffer) {
      store.appendToStreamingReasoningContent(this.reasoningBuffer);
      this.reasoningBuffer = '';
    }
    this.flushTimer = null;
  }

  private forceFlushTokens(): void {
    if (this.flushTimer) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    this.flushTokenBuffer();
  }

  private normalizeStreamChunk(data: StreamChunk): { content?: string; reasoningContent?: string } {
    return typeof data === 'string' ? { content: data } : data;
  }

  getState(): GenerationState { return { ...this.state }; }

  isGeneratingFor(conversationId: string): boolean {
    return this.state.isGenerating && this.state.conversationId === conversationId;
  }

  subscribe(listener: GenerationListener): () => void {
    this.listeners.add(listener); listener(this.getState()); return () => this.listeners.delete(listener);
  }

  private notifyListeners(): void { this.listeners.forEach(l => l(this.getState())); }

  private updateState(partial: Partial<GenerationState>): void {
    const wasGenerating = this.state.isGenerating;
    this.state = { ...this.state, ...partial };
    if (!wasGenerating && this.state.isGenerating) { holdScreenAwake('text-generation'); this.watchForStall(); }
    else if (wasGenerating && !this.state.isGenerating) { releaseScreenAwake('text-generation'); this.stopWatchingForStall(); }
    this.notifyListeners();
  }

  private stallWatch: (() => void) | null = null;
  private stopWatchingForStall(): void { this.stallWatch?.(); this.stallWatch = null; }
  /** Ends a reply that shows no progress for minutes, keeping what was written, instead of working forever. */
  private watchForStall(): void {
    this.stopWatchingForStall();
    resetReplyProgress();
    const { downloadedModels, activeModelId } = useAppStore.getState();
    this.stallWatch = startStallWatchdog({
      limitMs: toolTurnStallLimit(downloadedModels.find(m => m.id === activeModelId)?.engine),
      signature: () => {
        const chat = useChatStore.getState();
        const conv = chat.conversations.find(c => c.id === this.state.conversationId);
        return `${chat.streamingMessage.length}|${chat.streamingReasoningContent.length}|${conv?.messages.length ?? 0}|${useReplyProgress.getState().tokens}`;
      },
      onStall: () => {
        logger.warn('[GenerationService] no progress for minutes - stopping the reply');
        void this.stopGeneration().catch(logIgnored('stopping a reply that made no progress'));
        try { require('react-native').Alert.alert('Stopped waiting', 'The model made no progress for several minutes, so Atlantis stopped it. What it had written is kept. Try again, or ask for a smaller piece at a time.'); } catch (skippedError) { /* no UI */ logIgnored('generationService.ts line 173')(skippedError); }
      },
    });
  }

  private checkSharePrompt(delayMs = SHARE_PROMPT_DELAY_MS): void {
    const s = useAppStore.getState();
    const count = s.incrementTextGenerationCount();
    maybeScheduleSharePrompt({ variant: 'text', count, hasEngaged: s.hasEngagedSharePrompt, delayMs });
  }

  private buildToolLoopHandlers() { return buildToolLoopHandlersImpl(this); }
  private buildGenerationMeta(): GenerationMeta { return buildGenerationMetaImpl(this); }
  private async prepareGeneration(conversationId: string): Promise<boolean> {
    return prepareGenerationImpl(this, conversationId);
  }

  /** Generate a response for a conversation. Runs independently of UI lifecycle. */
  async generateResponse(
    conversationId: string,
    messages: Message[],
    onFirstToken?: () => void,
  ): Promise<void> {
    logger.log(`[REMOTE-SM] generateResponse entry conv=${diagnosticChatId(conversationId)} msgs=${messages.length}`);
    await this.ensurePersistedRemoteProviderReady();
    // Route to remote provider if active
    if (this.isUsingRemoteProvider()) {
      return this.generateRemoteResponse(conversationId, messages, onFirstToken);
    }
    await yieldToChat(); // a background lesson or report that is writing steps aside for this reply
    return generateResponseImpl(this, { conversationId, messages, onFirstToken });
  }

  /** Live camera frames are local-only and never passed through remote providers or tools. */
  async generateLocalCameraResponse(conversationId:string,messages:Message[]):Promise<void> {
    await yieldToChat();
    const camera=require('../atlasVoice/liveCameraSession') as typeof import('../atlasVoice/liveCameraSession');
    if (this.isUsingRemoteProvider() || !camera.localLiveVisionReady() || !liveCameraActive(conversationId)) throw new Error('Live camera requires an active call with a loaded local vision model.');
    return generateResponseImpl(this,{conversationId,messages});
  }

  /** Generate a response with tool calling support (LLM → tools → repeat, max 5 iterations). */
  async generateWithTools(
    conversationId: string,
    messages: Message[],
    options: {
      enabledToolIds: string[];
      projectId?: string;
      agentConsentApproved?: boolean;
      modelTier?: ModelTier;
      onToolCallStart?: (name: string, args: Record<string, any>) => void;
      onToolCallComplete?: (name: string, result: ToolResult) => void;
      onFirstToken?: () => void;
    },
  ): Promise<import('./generationToolLoop').ToolLoopOutcome | void> {
    await this.ensurePersistedRemoteProviderReady();
    // Route to remote provider if active
    if (this.isUsingRemoteProvider()) {
      return this.generateRemoteWithTools(conversationId, messages, options);
    }
    // Local generation with tools
    const { enabledToolIds, projectId, agentConsentApproved, modelTier, ...callbacks } = options;
    await yieldToChat(); // a background lesson or report that is writing steps aside for this reply
    if (!(await this.prepareGeneration(conversationId))) return;

    try {
      const outcome = await runToolLoop({
        conversationId,
        messages,
        enabledToolIds,
        projectId,
        agentConsentApproved,
        modelTier,
        callbacks,
        ...this.buildToolLoopHandlers(),
      });

      // If aborted, stopGeneration() already handled cleanup.
      logger.log(`[GenService][ToolLoop] runToolLoop done — aborted=${this.abortRequested}, streamingContent=${this.state.streamingContent?.length ?? 0}ch, tokenBuffer=${this.tokenBuffer?.length ?? 0}ch`);
      if (!this.abortRequested) {
        this.forceFlushTokens();
        const store = useChatStore.getState();
        logger.log(`[GenService][ToolLoop] pre-finalize — streamingForConvId=${diagnosticChatId(store.streamingForConversationId ?? undefined)}, targetConvId=${diagnosticChatId(conversationId)}, streamingMsg=${store.streamingMessage?.length ?? 0}ch`);
        const generationTime = this.state.startTime ? Date.now() - this.state.startTime : undefined;
        store.finalizeStreamingMessage(conversationId, generationTime, this.buildGenerationMeta());
        logger.log(`[GenService][ToolLoop] finalizeStreamingMessage called — convId=${diagnosticChatId(conversationId)}`);
        this.checkSharePrompt();
        this.resetState();
      }
      return outcome;
    } catch (error) {
      if (this.abortRequested) return;
      logger.error('[GenerationService] Tool generation error:', diagnosticChatError(conversationId, error));
      await recordLocalModelFailure(conversationId, error);
      // Even on error, keep any partial the user already saw — keepShownPartialOrClear flushes the token
      // buffer to the store first (do NOT discard it here), then finalizes.
      this.keepShownPartialOrClear();
      this.resetState();
      throw error;
    }
  }

  /**
   * Keep whatever is ALREADY on screen. The source of truth is the store's streamingMessage (what the user
   * sees) — NOT generationService.state.streamingContent, which can be empty for LiteRT or after a state
   * reset while a partial is still rendered. If there's shown content, finalize it (an interrupted partial
   * is still the model's output); only clear when the stream is genuinely empty. Once tokens are shown, they
   * are never discarded (device 2026-07-14: Stop dropped the partial because the decision read the wrong source).
   */
  private keepShownPartialOrClear(generationTimeMs?: number): void {
    this.forceFlushTokens(); // flush any batched tokens to the store so a partial isn't lost to a pending timer
    const store = useChatStore.getState();
    const convId = store.streamingForConversationId;
    // There is NO case to discard shown output. finalizeStreamingMessage persists whatever streamed —
    // content OR reasoning (its own guard drops a genuinely-empty stream) — and resets the streaming state
    // either way, so it's a strict superset of clear. ALWAYS finalize when a conversation is streaming; only
    // clear when there is no streaming conversation at all (nothing was ever shown). The old check looked at
    // streamingMessage ONLY, so a reasoning-only partial (LiteRT still THINKING at stop) was wrongly cleared.
    const shownLen = (store.streamingMessage + store.streamingReasoningContent).trim().length;
    logger.log(`[STOP-SM] keepShownPartialOrClear convId=${diagnosticChatId(convId ?? undefined)} shown=${shownLen}ch → ${convId ? 'finalize' : 'clear'}`);
    if (convId) {
      store.finalizeStreamingMessage(convId, generationTimeMs, this.buildGenerationMeta());
    } else {
      store.clearStreamingMessage();
    }
  }

  /** Stop the current generation. Returns partial content if any was generated. */
  async stopGeneration(): Promise<string> {
    if (!this.state.isGenerating) {
      // Defensive stop: terminate every local engine plus the provider that
      // actually owned the last remote request (which may no longer be selected).
      await stopAllTextEngines();
      const provider = this.activeRemoteProviderAtStart ?? this.getCurrentProvider();
      if (provider) provider.stopGeneration().catch(logIgnored('stopping the remote provider'));
      if (this.currentRemoteAbortController) {
        this.currentRemoteAbortController.abort();
        this.currentRemoteAbortController = null;
      }
      // Generation already reset — but a partial may still be on screen (e.g. generationSession.end ran
      // first, or LiteRT's state diverged). Keep the shown output instead of blindly clearing it.
      this.keepShownPartialOrClear();
      return '';
    }

    // Set abort flag BEFORE stopping so the onComplete callback
    // knows we're stopping and won't finalize/reset on its own.
    this.abortRequested = true;
    this.forceFlushTokens();

    const { startTime } = this.state;
    const generationTime = startTime ? Date.now() - startTime : undefined;
    // Capture the return value BEFORE resetState clears it (prefer the shown text; fall back to state).
    const partialContent = useChatStore.getState().streamingMessage || this.state.streamingContent;

    // Keep whatever is shown (based on the store, not this.state.streamingContent which LiteRT may not fill).
    const hadShownPartial = !!useChatStore.getState().streamingMessage.trim();
    this.keepShownPartialOrClear(generationTime);
    if (hadShownPartial) this.checkSharePrompt();

    this.resetState();

    // Stop the backend that actually owns this request, not whatever is
    // currently selected after a mid-generation model/server switch.
    const remoteProvider = this.activeRemoteProviderAtStart;
    if (remoteProvider) {
      remoteProvider.stopGeneration().catch(logIgnored('stopping the remote provider'));
      if (this.currentRemoteAbortController) {
        this.currentRemoteAbortController.abort();
        this.currentRemoteAbortController = null;
      }
      return partialContent;
    }

    // Stop every local text engine. Only one may generate at a time and this
    // avoids selected-vs-resident drift choosing the wrong engine.
    this.pendingStop = stopAllTextEngines()
      .catch(() => { })
      .finally(() => { this.pendingStop = null; });

    return partialContent;
  }

  /** Generate a response using a remote provider */
  /**
   * Gate and log one remote dispatch. Throws when the monthly cap is reached, before anything is sent.
   * Returns false when the busy check will refuse the dispatch; such a dispatch never leaves the phone, so it is not logged or counted.
   */
  private beginRemoteDispatch(conversationId: string, messages: Message[]): boolean {
    if (this.state.isGenerating) return false;
    assertWithinMonthlyCap();
    recordRemoteSend(conversationId, messages);
    return true;
  }

  async generateRemoteResponse(
    conversationId: string,
    messages: Message[],
    onFirstToken?: () => void,
  ): Promise<void> {
    const dispatched = this.beginRemoteDispatch(conversationId, messages);
    const startedAt = Date.now();
    const provider = this.getCurrentProvider();
    this.activeRemoteProviderAtStart = provider ?? null;
    try {
      return await generateRemoteResponseImpl(this, { conversationId, messages, onFirstToken });
    } finally {
      if (this.activeRemoteProviderAtStart === provider) this.activeRemoteProviderAtStart = null;
      if (dispatched) recordRemoteUsage(conversationId, messages, startedAt);
    }
  }

  /** Generate a response with tools using a remote provider */
  async generateRemoteWithTools(
    conversationId: string,
    messages: Message[],
    options: GenerationWithToolsRequest['options'],
  ): Promise<void> {
    const dispatched = this.beginRemoteDispatch(conversationId, messages);
    const startedAt = Date.now();
    const provider = this.getCurrentProvider();
    this.activeRemoteProviderAtStart = provider ?? null;
    try {
      return await generateRemoteWithToolsImpl(this, { conversationId, messages, options });
    } finally {
      if (this.activeRemoteProviderAtStart === provider) this.activeRemoteProviderAtStart = null;
      if (dispatched) recordRemoteUsage(conversationId, messages, startedAt);
    }
  }

  enqueueMessage(entry: QueuedMessage): void {
    this.state = { ...this.state, queuedMessages: [...this.state.queuedMessages, entry] };
    this.notifyListeners();
  }

  removeFromQueue(id: string): void {
    this.state = { ...this.state, queuedMessages: this.state.queuedMessages.filter(m => m.id !== id) };
    this.notifyListeners();
  }

  /** Clears queued messages: all of them, or only those waiting for one chat. */
  clearQueue(conversationId?: string): void {
    const kept = conversationId ? this.state.queuedMessages.filter((m) => m.conversationId !== conversationId) : [];
    this.state = { ...this.state, queuedMessages: kept };
    this.notifyListeners();
  }

  setQueueProcessor(processor: QueueProcessor | null): void { this.queueProcessor = processor; }

  /**
   * Process queued messages now. Text generation drains its own queue on
   * completion, but image generation finishes outside this service, so the
   * image path calls this to release messages that queued behind it. No-op if a
   * text generation is currently running.
   */
  drainQueue(): void {
    if (this.state.isGenerating) return;
    this.processNextInQueue();
  }

  private processNextInQueue(): void {
    if (this.state.queuedMessages.length === 0 || !this.queueProcessor) return;
    // Only the first run of messages for the SAME conversation (and the same image mode) is merged. Messages for other chats,
    // or with a different forced mode, stay queued and run as their own turns afterwards, so text and attachments never cross chats.
    const queued = this.state.queuedMessages;
    const head = queued[0];
    const sameTurn = (m: QueuedMessage) => m.conversationId === head.conversationId && (m.imageMode === 'force') === (head.imageMode === 'force');
    let n = 0;
    while (n < queued.length && sameTurn(queued[n])) n++;
    const all = queued.slice(0, n);
    this.state = { ...this.state, queuedMessages: queued.slice(n) };
    this.notifyListeners();
    const combined: QueuedMessage = all.length === 1 ? all[0] : {
      id: all[0].id, conversationId: all[0].conversationId,
      text: all.map(m => m.text).join('\n\n'),
      attachments: all.flatMap(m => m.attachments || []),
      messageText: all.map(m => m.messageText).join('\n\n'),
      imageMode: all[0].imageMode,
    };
    this.queueProcessor(combined).catch(e => { logger.error('[GenerationService] Queue processor error:', diagnosticChatError(combined.conversationId, e)); });
  }

  private resetState(): void {
    const finishedConversationId = this.state.conversationId;
    if (finishedConversationId) void clearGenerationCheckpoint(finishedConversationId);
    const hasQueuedItems = this.state.queuedMessages.length > 0;
    if (this.flushTimer) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    this.tokenBuffer = '';
    this.reasoningBuffer = '';
    this.totalReasoningLength = 0;
    this.remoteTimeToFirstToken = undefined;
    this.updateState({
      isGenerating: false,
      isThinking: false,
      conversationId: null,
      streamingContent: '',
      startTime: null,
    });
    if (hasQueuedItems) {
      // Wait a moment for the ended turn to settle; never start a second turn beside one that already began.
      setTimeout(() => { if (!this.state.isGenerating) this.processNextInQueue(); }, 100);
    }
  }
}

export const generationService = new GenerationService();
setChatProbe(() => generationService.getState().isGenerating);
setChatBusyProbe(() => generationService.getState().isGenerating);

import { deleteMessageWithUndo, editAndResendWithUndo } from './chatUndoActions';
import { logIgnored } from '../../utils/logIgnored';
/* eslint-disable max-lines-per-function -- Chat hook owns the existing shared model/session lifecycle. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Alert } from 'react-native';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { AlertState, initialAlertState } from '../../components';
import { useAppStore, useChatStore, useProjectStore, useRemoteServerStore } from '../../stores';
import { useAgentStore } from '../../stores/agentStore';
import { callHook, HOOKS } from '../../bootstrap/hookRegistry';
import logger from '../../utils/logger';
import {
  llmService, generationService, imageGenerationService, activeModelService,
  ImageGenerationState, hardwareService,
  contextCompactionService,
} from '../../services';
import { effectiveCacheType } from '../../services/llmHelpers';
import { generationSession } from '../../services/generationSession';
import { useGeneratingConversationId } from '../../hooks/useGenerationSession';
import { Message, MediaAttachment, Project, DownloadedModel, DebugInfo, RemoteModel } from '../../types';
import { RootStackParamList } from '../../navigation/types';
import { ensureModelLoadedFn, ensureTextModelForChatFn, handleModelSelectFn, handleUnloadModelFn, initiateModelLoad, useChatImageModelEffects, useChatModelStateSync } from './useChatModelActions';
import { startGenerationFn, handleSendFn, handleStopFn, handleSelectProjectFn } from './useChatGenerationActions';
import { handleRetryMessageFn, handleEditMessageFn, handleDeleteConversationFn, handleGenerateImageFromMsgFn } from './useChatMessageHandlers';
import { useChatQueue } from './useChatQueue';
import { getDisplayMessages } from './types';
import { useNameChatOnLeave } from './useNameChatOnLeave';
import { saveReportToProject } from '../../services/researchReportStorage';
import { saveImageToGallery } from './useSaveImage';
import { needsVisionRepair } from '../../utils/visionRepair';
import { checkAnswerPrompt } from '../../services/checkAnswer';
import { showCodeCheck } from '../../study/verifyCalc';
import { toggleChatTool, toolsForConversation } from '../../services/tools/chatTools';
import { whatToTry } from '../../utils/whatToTry';
import {
  isSuspiciousRecoveredImageModel,
  isSuspiciousRecoveredTextModel,
} from '../../utils/modelSelectorFilters';
export type { AlertState };
export type { ChatMessageItem } from './types';
export { getPlaceholderText } from './types';

type ChatScreenRouteProp = RouteProp<RootStackParamList, 'Chat'>;

type ActiveModelInfo = {
  isRemote: boolean;
  model: DownloadedModel | RemoteModel | null;
  modelId: string | null;
  modelName: string;
};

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

// Chat hook lifecycle is already large; extract independent concerns in a separate refactor.

export const useChatScreen = () => {
  const navigation = useNavigation();
  const route = useRoute<ChatScreenRouteProp>();
  const [isModelLoading, setIsModelLoading] = useState(false);
  const [loadingModel, setLoadingModel] = useState<DownloadedModel | null>(null);
  const [supportsVision, setSupportsVision] = useState(false);
  const [showProjectSelector, setShowProjectSelector] = useState(false);
  const [showDebugPanel, setShowDebugPanel] = useState(false);
  const [showModelSelector, setShowModelSelector] = useState(false);
  const [showSettingsPanel, setShowSettingsPanel] = useState(false);
  const [debugInfo, setDebugInfo] = useState<DebugInfo | null>(null);
  const [alertState, setAlertState] = useState<AlertState>(initialAlertState);
  const [showScrollToBottom, setShowScrollToBottom] = useState(false);
  const [isClassifying, setIsClassifying] = useState(false);
  const [researchMode, setResearchMode] = useState(false);
  const [researchDepth, setResearchDepth] = useState<'quick' | 'deep'>('deep');
  // Deep Research status is kept with the chat it belongs to, so another chat never shows its bar.
  const [research, setResearch] = useState<{ text: string; chatId: string | null } | null>(null);
  const [animateLastN, setAnimateLastN] = useState(0);
  const [viewerImageUri, setViewerImageUri] = useState<string | null>(null);
  const [imageGenState, setImageGenState] = useState<ImageGenerationState>(imageGenerationService.getState());
  const [supportsToolCalling, setSupportsToolCalling] = useState(false);
  const [supportsThinking, setSupportsThinking] = useState(false);
  const [isCompacting, setIsCompacting] = useState(false);
  const [pendingProjectId, setPendingProjectId] = useState<string | undefined>(route.params?.projectId);
  const lastMessageCountRef = useRef(0);
  // Owned by the generationSession service (single owner); observed reactively here.
  const generatingConversationId = useGeneratingConversationId();
  // Stashed when the model selector opens with no text model; replayed on pick.
  const pendingMessageRef = useRef<{ text: string; attachments?: MediaAttachment[]; chatId: string | null } | null>(null);

  // The text model is intentionally NOT loaded on chat open. It loads lazily on
  // send, when the generation path recognizes a local text model is needed
  // (ensureModelReady → ensureModelLoaded, which shows the "Loading model" bar).
  // Remote models never trigger a local load. Keeps both app launch and chat open
  // snappy — nothing heavy runs until the user actually sends a message.

  // Stop TTS when navigating away, app backgrounded, or screen locked.
  // No-op without the voice feature.
  useEffect(() => {
    const unsubBlur = navigation.addListener('blur', () => {
      callHook(HOOKS.audioStop);
    });
    // beforeRemove fires on back button — more reliable than blur for native-stack
    const unsubRemove = navigation.addListener('beforeRemove', () => {
      callHook(HOOKS.audioStop);
    });
    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active') {
        callHook(HOOKS.audioOnAppBackground);
      } else {
        callHook(HOOKS.audioOnAppForeground);
      }
    });
    return () => { unsubBlur(); unsubRemove(); appStateSub.remove(); };
  }, [navigation]);
  const modelLoadStartTimeRef = useRef<number | null>(null); useNameChatOnLeave(navigation);
  const startGenerationRef = useRef<(id: string, text: string) => Promise<void>>(null as any);
  // Always-current genDeps for the queue drain (avoids a stale-closure capture).
  const genDepsRef = useRef<any>(null);

  const {
    activeModelId, downloadedModels, settings, activeImageModelId,
    downloadedImageModels, setDownloadedImageModels,
    setIsGeneratingImage: setAppIsGeneratingImage,
    setImageGenerationStatus: setAppImageGenerationStatus,
    removeImagesByConversationId, loadedSettings, textModelEvicted,
  } = useAppStore();

  // Remote model state - use proper selectors for reactivity
  const activeServerId = useRemoteServerStore((s) => s.activeServerId);
  const activeRemoteTextModelId = useRemoteServerStore((s) => s.activeRemoteTextModelId);
  const discoveredModels = useRemoteServerStore((s) => s.discoveredModels);

  const {
    activeConversationId, conversations, createConversation: storeCreateConversation, addMessage,
    updateMessageContent, deleteMessage, deleteMessagesAfter, streamingMessage, streamingReasoningContent,
    streamingForConversationId, isStreaming, isThinking, clearStreamingMessage,
    deleteConversation, setActiveConversation, setConversationProject,
  } = useChatStore();
  const { projects, getProject } = useProjectStore();
  // A new chat saves normally. Individual saved conversations can be encrypted later
  // from Chat options without interrupting the initial conversation creation.
  const createConversation = (modelId: string, title?: string, projectId?: string) => {
    const id = storeCreateConversation(modelId, title, projectId, !!route.params?.privateChat && !route.params?.conversationId);
    // A guided workflow or an AI tool card adds its tools to this new chat only; settings are not changed.
    const scoped = route.params?.conversationId ? [] : route.params?.scopedTools || [];
    if (scoped.length) useChatStore.getState().setConversationTools(id, Array.from(new Set([...(settings.enabledTools || []), ...scoped])));
    return id;
  };
  const activeConversation = conversations.find(c => c.id === activeConversationId);
  useEffect(() => {
    if (activeConversationId) {
      const desiredAgent = activeConversation?.agentId ?? null;
      if (useAgentStore.getState().activeAgentId !== desiredAgent) {
        useAgentStore.getState().setActiveAgent(desiredAgent);
      }
    }
  }, [activeConversationId, activeConversation?.agentId]);

  // Compute active model from either local or remote source
  const activeModelInfo = useMemo((): ActiveModelInfo => {
    // Check for remote model first
    if (activeServerId && activeRemoteTextModelId) {
      const serverModels = discoveredModels[activeServerId] || [];
      const remoteModel = serverModels.find(m => m.id === activeRemoteTextModelId);
      if (remoteModel) {
        return {
          isRemote: true,
          model: remoteModel,
          modelId: remoteModel.id,
          modelName: remoteModel.name,
        };
      }
      logger.warn('[ChatScreen] Remote model not found:', activeServerId, activeRemoteTextModelId);
    }
    // Fall back to local model
    const localModel = downloadedModels.find(m => m.id === activeModelId);
    if (localModel) {
      return {
        isRemote: false,
        model: localModel,
        modelId: localModel.id,
        modelName: localModel.name,
      };
    }
    return { isRemote: false, model: null, modelId: null, modelName: 'Unknown' };
  }, [activeServerId, activeRemoteTextModelId, discoveredModels, activeModelId, downloadedModels]);

  // activeModel is for LOCAL models only (for file path, memory checks, etc.)
  const activeModel = activeModelInfo.isRemote ? undefined : (activeModelInfo.model as DownloadedModel | undefined);
  const activeRemoteModel = activeModelInfo.isRemote ? (activeModelInfo.model as RemoteModel | null) : null;
  const hasTextModel = activeModelInfo.modelId !== null;
  const hasActiveModel = hasTextModel || !!activeImageModelId;
  const activeModelName = activeModelInfo.modelName;
  const availableDownloadedTextModels = useMemo(
    () => downloadedModels.filter(model => !isSuspiciousRecoveredTextModel(model)),
    [downloadedModels],
  );
  const availableDownloadedImageModels = useMemo(
    () => downloadedImageModels.filter(model => !isSuspiciousRecoveredImageModel(model)),
    [downloadedImageModels],
  );
  const hasAvailableModels =
    availableDownloadedTextModels.length > 0 ||
    availableDownloadedImageModels.length > 0 ||
    discoveredModels[activeServerId || '']?.length > 0 ||
    Object.values(discoveredModels).some(models => models.length > 0);

  const effectiveProjectId = activeConversation ? activeConversation.projectId : pendingProjectId;
  const activeProject = effectiveProjectId ? getProject(effectiveProjectId) : null;
  const freshChatRef = useRef({ activeConversationId, activeProject }); freshChatRef.current = { activeConversationId, activeProject }; // read by memoized message rows
  const activeImageModel = downloadedImageModels.find(m => m.id === activeImageModelId);
  const imageModelLoaded = !!activeImageModel;
  const isGeneratingImage = imageGenState.isGenerating && !!activeConversationId && imageGenState.conversationId === activeConversationId;
  const isStreamingForThisConversation = streamingForConversationId === activeConversationId;

  const genDeps = {
    activeModelId: activeModelInfo.modelId, activeModel, activeModelInfo, hasActiveModel, hasTextModel, supportsToolCalling, activeConversationId, activeConversation, activeProject,
    activeImageModel, imageModelLoaded, isStreaming, isGeneratingImage, imageGenState, settings,
    downloadedModels, setAlertState, setIsClassifying, setAppImageGenerationStatus,
    setAppIsGeneratingImage, addMessage, clearStreamingMessage, deleteConversation,
    setActiveConversation, removeImagesByConversationId, navigation, setShowSettingsPanel,
    ensureModelLoaded: async (onLoadedResume?: () => void) => ensureModelLoadedFn(modelDeps, onLoadedResume),
    ensureTextModelForChat: () => ensureTextModelForChatFn({ setShowModelSelector, setLoadingModel, setIsModelLoading }),
    setPendingMessage: (text: string, attachments?: MediaAttachment[], conversationId?: string | null) => { pendingMessageRef.current = { text, attachments, chatId: conversationId ?? activeConversationId }; },
    createConversation,
    pendingProjectId,
    researchMode, researchDepth,
    setResearchStatus: (status: string | null) => setResearch(status ? { text: status, chatId: generationSession.getConversationId() } : null),
  };
  genDepsRef.current = genDeps;

  const modelDeps = {
    activeModel, activeModelId: activeModelInfo.modelId, activeModelInfo, hasActiveModel, activeConversationId, isStreaming, settings,
    clearStreamingMessage, createConversation, addMessage,
    setIsModelLoading, setLoadingModel, setSupportsVision, setShowModelSelector,
    setAlertState, modelLoadStartTimeRef,
  };

  useEffect(() => {
    const unsub1 = imageGenerationService.subscribe(state => setImageGenState(state));
    const unsub2 = contextCompactionService.subscribeCompacting(setIsCompacting);
    return () => { unsub1(); unsub2(); };
  }, []);

  const { queueCount, queuedTexts, clearQueueHere } = useChatQueue({ activeConversationId, genDepsRef, startGenerationRef });

  useEffect(() => {
    const { conversationId } = route.params || {};
    if (conversationId) { setActiveConversation(conversationId); }
    else { setActiveConversation(null); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route.params?.conversationId]);

  useEffect(() => {
    setPendingProjectId(route.params?.projectId);
  }, [route.params?.projectId]);

  useEffect(() => {
    // Leaving a chat does not end a reply running in it: the reply finishes in the background and can be reopened.
    // Only a chat that no longer exists ends its session.
    const generating = generationSession.getConversationId();
    if (generating && !useChatStore.getState().conversations.some((c) => c.id === generating)) generationSession.end('chat-gone');
    let cancelled = false;
    const timer = setTimeout(() => {
      // Never clear the cache under a reply that is still running in another chat.
      const busy = generationService.getState().isGenerating || imageGenerationService.getState().isGenerating;
      if (!cancelled && !busy && llmService.isModelLoaded()) { llmService.clearKVCache(false).catch(logIgnored('llmService.clearKVCache(false)')); }
    }, 0);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [activeConversationId]);

  // A chat change starts with Deep Research off, and a message stashed for another chat is dropped.
  useEffect(() => {
    setResearchMode(false);
    const pending = pendingMessageRef.current;
    if (pending && pending.chatId !== activeConversationId) pendingMessageRef.current = null;
  }, [activeConversationId]);

  // Replay the stashed message once the chat has a text model, with the render that carries it (not an old closure).
  useEffect(() => {
    const pending = pendingMessageRef.current;
    if (!pending || !hasTextModel || pending.chatId !== activeConversationId) return;
    pendingMessageRef.current = null;
    const fresh = genDepsRef.current ?? genDeps;
    void handleSendFn(fresh, { text: pending.text, attachments: pending.attachments, imageMode: fresh.researchMode ? 'disabled' : undefined, startGeneration: startGenerationRef.current, setDebugInfo });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs when a text model becomes available
  }, [hasTextModel, activeConversationId, activeModelId]);

  useChatImageModelEffects({ setDownloadedImageModels, settings, activeImageModelId, downloadedModels });
  useChatModelStateSync({ activeModelInfo, activeModelId, activeModel, modelDeps, activeRemoteModel, activeRemoteTextModelId, isModelLoading, setSupportsVision, setSupportsToolCalling, setSupportsThinking });

  const isGeneratingForThisConversation = generatingConversationId != null && generatingConversationId === activeConversationId;
  const researchStatus = research ? (research.chatId === activeConversationId ? research.text : null) : null;
  const displayMessages = getDisplayMessages(activeConversation?.messages || [], { isThinking, streamingMessage, streamingReasoningContent, isStreamingForThisConversation, isModelLoading, loadingModelName: loadingModel?.name, isGeneratingForThisConversation });

  // A starter (Share, Look up, an example task) is handed over once: after the chat has messages it is cleared from the route,
  // so deleting every message later does not put the old starter back in the box.
  useEffect(() => {
    if (route.params?.starter && displayMessages.length > 0) (navigation as unknown as { setParams?: (p: object) => void }).setParams?.({ starter: undefined });
  }, [route.params?.starter, displayMessages.length, navigation]);
  useEffect(() => {
    const prev = lastMessageCountRef.current, curr = displayMessages.length;
    if (curr > prev && prev > 0) setAnimateLastN(curr - prev);
    lastMessageCountRef.current = curr;
  }, [displayMessages.length]);
  useEffect(() => { lastMessageCountRef.current = 0; setAnimateLastN(0); }, [activeConversationId]);
  const prevStreamingRef = useRef(false);

  // NOTE: stopping stale TTS on a new turn is done in handleSendFn (and retry/
  // voice/navigation), NOT here. A previous effect fired audio.stop whenever
  // `isStreamingForThisConversation` became true — but that flag bounces
  // false→true on every tool-call round within a single turn, so it re-fired
  // audio.stop mid-answer and aborted the current answer's streaming-TTS queue
  // (the "streams, then stops speaking once the answer is prepared" bug).

  // When streaming ends, the voice feature speaks the final assistant
  // message (only if voice mode is active + TTS ready). No-op when none is registered.
  useEffect(() => {
    const was = prevStreamingRef.current;
    prevStreamingRef.current = isStreamingForThisConversation;
    if (!was || isStreamingForThisConversation || !activeConversationId) return;
    callHook(HOOKS.audioOnStreamingEnd, activeConversationId);
  }, [isStreamingForThisConversation]); // eslint-disable-line react-hooks/exhaustive-deps

  const startGeneration = async (targetConversationId: string, messageText: string) => {
    await startGenerationFn(genDeps, { setDebugInfo, targetConversationId, messageText });
  };
  startGenerationRef.current = startGeneration;
  const enabledTools = toolsForConversation(activeConversation, settings.enabledTools || []); // this chat's own choice, shown before load
  const toolsReachable = supportsToolCalling || isModelLoading || !hasActiveModel; // open while a load is in progress; N/A only once a model is known to lack tools
  const handleToggleTool = (toolId: string) => {
    if (activeConversationId) { toggleChatTool(activeConversationId, toolId); return; }
    const cur = settings.enabledTools || [];
    useAppStore.getState().updateSettings({ enabledTools: cur.includes(toolId) ? cur.filter((id: string) => id !== toolId) : [...cur, toolId] });
  };
  // Whether settings changed since the model was loaded (drives the reload banner).
  const hasPendingSettings = computePendingSettings(activeModel?.engine, settings, loadedSettings);

  const handleReloadTextModel = useCallback(async () => {
    if (!activeModelInfo.modelId || activeModelInfo.isRemote) return;
    // Reload in place. Opening the model picker here hides the composer mid-reload
    // and prevents sending even when the same model loaded successfully.
    // Unload with keepSelection=true so a failed reload never clears activeModelId
    // (the default unload cleared it, so an OOM stranded the chat: stuck banner +
    // wedged send). The unload still nulls loadedTextModelId, so loadTextModel
    // won't fast-path-skip. The memory gate — including the "Load Anyway" override
    // — is owned by initiateModelLoad, so reload matches normal load exactly (no
    // duplicated/stricter check in the view).
    // activeModelService.unloadTextModel now unloads whichever engine is active (LiteRT or llama)
    // and no-ops when nothing is loaded — so no engine branch here.
    await activeModelService.unloadTextModel(true);
    const outcome = await initiateModelLoad(modelDeps, false);
    // A failed explicitly selected accelerator must remain visible in the conversation
    // after the transient alert is dismissed. Never claim that CPU was used.
    if (!outcome.ok && outcome.detail && activeConversationId &&
        ['opencl', 'htp', 'vulkan'].includes(String(settings.inferenceBackend)) &&
        /gpu|opencl|npu|vulkan|context init|timed out|accelerator/i.test(outcome.detail)) {
      addMessage(activeConversationId, {
        role: 'assistant', isSystemInfo: true,
        content: `Acceleration initialization failed: ${outcome.detail}. CPU was not selected automatically.`,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeModelInfo.modelId, activeModelInfo.isRemote, settings, activeModel?.engine]);

  const handleSend = (text: string, attachments?: MediaAttachment[], imageMode?: 'auto' | 'force' | 'disabled') =>
    handleSendFn(genDeps, { text, attachments, imageMode: researchMode ? 'disabled' : imageMode, startGeneration, setDebugInfo });

  /** "Check this answer": sends a follow-up asking the model to check that reply, with the figures nothing earlier supports. */
  const handleCheckAnswer = (message: Message) => {
    const msgs = activeConversation?.messages ?? [];
    const upTo = msgs.findIndex((m) => m.id === message.id);
    const earlier = (upTo < 0 ? msgs : msgs.slice(0, upTo)).map((m) => m.content);
    const askModel = () => handleSend(checkAnswerPrompt(message.content, earlier));
    if (!showCodeCheck(message.content, askModel)) askModel(); // calculations are recomputed in code first, not by asking the same model again
  };

  const handleModelSelect = async (model: DownloadedModel) => { await handleModelSelectFn(modelDeps, model); }; // the effect above replays any stashed message


    // Resending an edit replaces the text and drops the replies after it: remember both so Undo can put them back.
  return {
    isModelLoading, loadingModel, supportsVision,
    showProjectSelector, setShowProjectSelector,
    showDebugPanel, setShowDebugPanel,
    showModelSelector, setShowModelSelector,
    showSettingsPanel, setShowSettingsPanel,
    supportsToolCalling, supportsThinking,
    debugInfo, alertState, setAlertState,
    showScrollToBottom, setShowScrollToBottom,
    isClassifying, animateLastN, queueCount, queuedTexts, clearQueueHere, starter: route.params?.starter, starterFor: route.params?.conversationId,
    viewerImageUri, setViewerImageUri, imageGenState,
    researchMode, setResearchMode, researchDepth, setResearchDepth, researchStatus,
    enabledTools, handleToggleTool, toolsReachable,
    activeModelId: activeModelInfo.modelId, activeConversationId, activeConversation, activeModel,
    activeModelInfo, hasActiveModel, hasTextModel, activeRemoteModel, activeModelName,
    activeProject, activeImageModel, imageModelLoaded, isGeneratingImage,
    imageGenerationProgress: imageGenState.progress,
    imageGenerationStatus: imageGenState.status,
    imagePreviewPath: imageGenState.previewPath,
    isStreaming, isStreamingForThisConversation, isThinking, isCompacting, isGeneratingForThisConversation, hasPendingSettings, handleReloadTextModel, textModelEvicted, displayMessages, downloadedModels, hasAvailableModels, projects, settings,
    // The chat knows the active model IS a vision model but is missing its projector — surface repair, not a crash.
    visionNeedsRepair: !activeModelInfo.isRemote && needsVisionRepair(activeModel),
    navigation, hardwareService,
    handleSend,
    handleCheckAnswer,
    handleStop: () => handleStopFn(genDeps),
    handleModelSelect,
    handleUnloadModel: () => handleUnloadModelFn(modelDeps),
    handleDeleteConversation: () =>
      // Stopping a reply belongs only to the chat being deleted; a reply in another chat keeps going.
      handleDeleteConversationFn({ ...genDeps, isStreaming: isStreamingForThisConversation }, { activeConversationId, activeConversation, setAlertState }),
    handleSaveReportToProject: async (message: Message) => {
      const { activeConversationId: chatId, activeProject: project } = freshChatRef.current;
      if (!chatId || !project?.id) return;
      try { const filename = await saveReportToProject(project.id, chatId, message); Alert.alert('Saved to project', `${filename  } has been indexed in the project knowledge base.`); }
      catch (e: any) { Alert.alert('Could not save report', whatToTry(e)); }
    },
    handleDeleteMessage: (message: Message) => {
      // Not while Deep Research gathers sources: the turn it is building would lose its question.
      if (!activeConversationId || isStreaming || isGeneratingImage || researchStatus) return;
      const chatId = activeConversationId;
      const doDelete = () => { deleteMessage(chatId, message.id); contextCompactionService.clearSummary(chatId); void llmService.clearKVCache(false).catch(() => undefined); };
      Alert.alert('Delete message?', 'Remove this message from the conversation?', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => deleteMessageWithUndo(chatId, message, doDelete) },
      ]);
    },
    handleCopyMessage: (_content: string) => { },
    handleRetryMessage: (message: Message) => { const f = genDepsRef.current ?? genDeps; return handleRetryMessageFn(message, f, { activeConversationId: f.activeConversationId, hasActiveModel: f.hasActiveModel, activeConversation: f.activeConversation, deleteMessagesAfter, setDebugInfo }); },
    handleEditMessage: (message: Message, newContent: string, opts?: { resend?: boolean }) => {
      const f = genDepsRef.current ?? genDeps; // a memoized row can call a handler from an older render
      if (opts?.resend === false && f.activeConversationId) return Promise.resolve(updateMessageContent(f.activeConversationId, message.id, newContent));
      return editAndResendWithUndo({ chatId: f.activeConversationId ?? null, message, doEdit: () => handleEditMessageFn(f, { message, newContent, activeConversationId: f.activeConversationId, hasActiveModel: f.hasActiveModel, activeConversation: f.activeConversation, updateMessageContent, deleteMessagesAfter, setDebugInfo }) });
    },
    handleSelectProject: (project: Project | null) => {
      setPendingProjectId(project?.id);
      if (!activeConversationId) {
        setShowProjectSelector(false);
      } else {
        handleSelectProjectFn({ activeConversationId, setConversationProject, setShowProjectSelector }, project);
      }
    },
    handleGenerateImageFromMessage: (prompt: string) => { const f = genDepsRef.current ?? genDeps; return handleGenerateImageFromMsgFn(prompt, f, { activeConversationId: f.activeConversationId, activeImageModel: f.activeImageModel, setAlertState }); },
    handleImagePress: (uri: string) => setViewerImageUri(uri),
    handleSaveImage: () => {
      // Close the fullscreen viewer FIRST. The "Image Saved" confirmation is an AppSheet
      // (a modal); iOS cannot present it on top of the still-open viewer <Modal> — two
      // simultaneous modals wedge the UI and the chat input stops responding while nav
      // still works (device 2026-07-15). Dismiss the viewer, then save + alert on the next
      // tick once it has faded out. Harmless on Android (no nested-modal conflict there).
      const uri = viewerImageUri;
      setViewerImageUri(null);
      // Let the viewer <Modal> (animationType="fade", ~300ms) finish dismissing before the "Saved"
      // AppSheet presents, so the two modals never overlap on iOS. Named + given headroom over the
      // fade duration so the coupling is explicit (Gitar).
      const VIEWER_FADE_OUT_MS = 350;
      setTimeout(() => { saveImageToGallery(uri, setAlertState).catch(logIgnored('saveImageToGallery(uri, setAlertState)')); }, VIEWER_FADE_OUT_MS);
    },
  };
};

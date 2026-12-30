import { isBranchableText } from '../../services/chatBranchPolicy';
/* eslint-disable max-lines-per-function, complexity, max-lines -- Existing chat orchestrator coordinates many native model and UI lifecycles. */
import { agentModeOffered } from '../../platform/agentScope';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useOfflineSendQueue } from '../../services/chat/offlineSendQueue';
import { useChatStore } from '../../stores';
import { logIgnored } from '../../utils/logIgnored';
import { useWideLayout } from '../../hooks/useWideLayout';
import { isProtectedProjectUnlocked } from '../../stores/protectedProjectStorage';
import { FlatList, Keyboard, InteractionManager, Platform, ScrollView, StyleSheet, View } from 'react-native';
// Edge-to-edge-aware KeyboardAvoidingView. RN's own version leaves a residual
// padding band on Android under edge-to-edge (adjustResize is a no-op there);
// this one reconciles the keyboard frame against the navigation-bar inset.
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useUiModeStore } from '../../stores/uiModeStore';
import { useVoiceSummary } from '../../atlasVoice/voiceSummary';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { generationService } from '../../services/generationService';
import { currentCompose } from '../../services/compose/composeRequest';
import { useChatDrafts } from '../../chats/draftStore';
import { shouldDeleteEmptyChatOnLeave } from './blankChatPolicy';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../../navigation/types';
import { useSpotlightTour } from 'react-native-spotlight-tour';
import { CustomAlert, hideAlert, showAlert, SharePromptSheet } from '../../components';
import { useEjectAllModels } from '../../hooks/useEjectAllModels';
import { consumePendingSpotlight } from '../../components/onboarding/spotlightState';
import { VOICE_HINT_STEP_INDEX, IMAGE_SETTINGS_STEP_INDEX } from '../../components/onboarding/spotlightConfig';
import { useAppStore } from '../../stores/appStore';
import { useChatOptions } from '../../components/ChatOptions';
import type { Conversation, Message } from '../../types';
import { useTheme, useThemedStyles } from '../../theme';
import { isMessageLook, lookBackground } from '../../theme/messageLooks';
import { createStyles } from './styles';
import { useChatScreen } from './useChatScreen';
import { MessageRenderer } from './MessageRenderer';
import { WorkDetailsGroup } from './WorkDetailsGroup';
import { isWorkGroupItem } from './workDetails';
import { shellyVariantFor } from '../../assistant/ShellyArt';
import { useChatBranchActions } from './useChatBranchActions';
import { BranchComparisonSheet } from './BranchComparisonSheet';
import { NoModelScreen, ChatHeader } from './ChatScreenComponents';
import { OfflineNote } from '../../components/OfflineNote';
import { OfflineBanner } from '../../components/OfflineBanner';
import { ChatModalSection } from './ChatModalSection';
import { AppSheet } from '../../components/AppSheet';
import { ChatPinGate } from '../../components/ChatPinGate';
import { LongTasksPanel, lastUserMessageText } from '../../assistant/LongTasksPanel';
import { ChatMessageArea } from './ChatMessageArea';
import { ChatSearchBar } from './ChatSearchBar';
import { useFindFromRoute } from './useFindFromRoute';
import { messageMatches, stepMatch } from './chatSearch';
import { TabletDocumentPane } from '../../components/TabletDocumentPane';
import { ModelsManagerSheet, ModelRowType } from '../../components/models/ModelsManagerSheet';
import { WhisperPickerSheet } from '../../components/models/WhisperPickerSheet';
import { VoiceModelsSheet } from '../../components/models/VoiceModelsSheet';
import { useWhisperStore } from '../../stores/whisperStore';
import { WHISPER_MODELS } from '../../services';
import { getTextRuntimeInfo } from '../../services/activeModelService/runtimeInfo';
import { addSourceCheckNote } from '../../services/sourceCheck';
import { formatRemoteRuntimeStatus, formatTextRuntimeStatus } from '../../services/modelRuntimeStatus';
import { speedHealthLabel, useSpeedStats } from '../../atlasTools/speed';
import { confirmRewind } from './rewindMessage';
import { SIZES } from '../../design/tokens';
import { SPACING } from '../../constants';
import { WorkIndicator } from '../../workcenter/WorkIndicator';
import { useVisualNovelStore } from '../../visualNovel/store';
import { canContinueAssistantMessage, continuationInstruction } from '../../chats/interruptedResponse';

function countConversationImages(conv: Conversation | undefined): number {
  return (conv?.messages || []).reduce((n: number, m: Message) =>
    n + (m.attachments?.filter((a) => a.type === 'image').length || 0), 0);
}
export const ChatScreen: React.FC = () => {
  const flatListRef = React.useRef<FlatList>(null);
  const isNearBottomRef = React.useRef(true);
  const [unreadCount, setUnreadCount] = React.useState(0);
  const [retryAfterModelPick, setRetryAfterModelPick] = React.useState<Message | null>(null);
  const selectModelForRetry = async (model: any) => {
    const target = retryAfterModelPick;
    setRetryAfterModelPick(null);
    await chat.handleModelSelect(model);
    if (target) chat.handleRetryMessage(target);
  };
  const rootNavigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors, isDark } = useTheme();
  const styles = useThemedStyles(createStyles);
  const chat = useChatScreen();
  const messageCount = chat.displayMessages.length;
  const previousMessageCountRef = React.useRef(messageCount);
  React.useEffect(() => {
    const previous = previousMessageCountRef.current;
    previousMessageCountRef.current = messageCount;
    if (messageCount > previous && !isNearBottomRef.current) {
      const added = chat.displayMessages.slice(previous).filter((m) => m.role === 'assistant').length;
      if (added > 0) setUnreadCount((count) => count + added);
    }
  }, [messageCount, chat.displayMessages]);
  React.useEffect(() => { setUnreadCount(0); }, [chat.activeConversationId]);
  const visualNovelChat = useVisualNovelStore((s) => s.chatPresentation);
  const setVisualNovelChat = useVisualNovelStore((s) => s.setChatPresentation);
  // Leaving an empty chat deletes it, except while the full-screen editor is open above it or the chat holds unsent text.
  useFocusEffect(useCallback(() => () => {
    const store = useChatStore.getState();
    const conv = store.conversations.find((c) => c.id === store.activeConversationId);
    if (!conv) return;
    // A chat with a queued first message is not empty: it is waiting to send.
    const waiting = generationService.getState().queuedMessages.some((m) => m.conversationId === conv.id)
      || useOfflineSendQueue.getState().items.some((i) => i.conversationId === conv.id);
    const hasDraft = !!useChatDrafts.getState().drafts[conv.id];
    if (shouldDeleteEmptyChatOnLeave({
      hasMessages: conv.messages.length > 0,
      streaming: store.streamingForConversationId === conv.id,
      waiting,
      hasDraft,
      composeOpen: !!currentCompose(),
    })) store.deleteConversation(conv.id);
  }, []));
  // Find in this chat: the matches are positions in the list as shown; the list jumps to the current one.
  const [searchOpen, setSearchOpen] = useState(false);
  const [longTasksOpen, setLongTasksOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  useFindFromRoute((q) => { setSearchOpen(true); setSearchQuery(q); });
  const [matchIndex, setMatchIndex] = useState(0);
  const route = useRoute();
  const findFromRoute = (route.params as { find?: string } | undefined)?.find;
  // A different chat starts at the newest message, with no old find bar or scroll button; a find request still opens the bar.
  const findChatIdRef = useRef(chat.activeConversationId);
  useEffect(() => {
    if (findChatIdRef.current === chat.activeConversationId) return;
    findChatIdRef.current = chat.activeConversationId;
    isNearBottomRef.current = true;
    chat.setShowScrollToBottom(false);
    if (findFromRoute) return;
    setSearchOpen(false); setSearchQuery(''); setMatchIndex(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the chat setter is stable
  }, [chat.activeConversationId, findFromRoute]);
  const matches = useMemo(() => messageMatches(chat.displayMessages, searchQuery), [chat.displayMessages, searchQuery]);
  const currentMatch = Math.min(matchIndex, Math.max(0, matches.length - 1));
  // Keyed on the positions, not the array: a streaming reply changes the messages, and must not pull the list back to a match.
  const matchKey = matches.join(',');
  useEffect(() => { setMatchIndex(0); }, [searchQuery]);
  useEffect(() => {
    if (!searchOpen || matches.length === 0) return;
    flatListRef.current?.scrollToIndex({ index: matches[currentMatch], viewPosition: 0.5, animated: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- matchKey stands for matches
  }, [searchOpen, matchKey, currentMatch]);
  // Messages queued while no model was selected go out one at a time, in order, once a model is selected. A send that
  // is still running holds the next one back, so two queued messages never start at the same time.
  const queuedHere = useOfflineSendQueue((s) => s.items.some((i) => i.conversationId === chat.activeConversationId));
  const flushingQueue = useRef(false);
  // A queued message whose send failed stays in the queue, and is not retried until the app restarts.
  const failedQueued = useRef(new Set<string>());
  const [queueTick, setQueueTick] = useState(0);
  useEffect(() => {
    // Queued messages for a chat that was deleted are dropped. Only once the chats are loaded, or every queued message would go.
    if (!useChatStore.persist.hasHydrated()) return;
    useOfflineSendQueue.getState().keepOnly(new Set(useChatStore.getState().conversations.map((c) => c.id)));
  }, []);
  useEffect(() => {
    if (flushingQueue.current || !chat.hasActiveModel || chat.isStreaming || !chat.activeConversationId || !queuedHere) return;
    const queue = useOfflineSendQueue.getState();
    const next = queue.nextFor(chat.activeConversationId, failedQueued.current);
    if (!next) return;
    flushingQueue.current = true;
    Promise.resolve(chat.handleSend(next.text))
      .then(() => queue.remove(next.id))
      .catch((error) => { failedQueued.current.add(next.id); logIgnored('chat.handleSend(queued message)')(error); })
      .finally(() => { flushingQueue.current = false; setQueueTick((t) => t + 1); });
  }, [chat.hasActiveModel, chat.isStreaming, chat.activeConversationId, queuedHere, queueTick]); // eslint-disable-line react-hooks/exhaustive-deps
  const branchBusy = chat.isStreaming || chat.isThinking || chat.isGeneratingForThisConversation || chat.isClassifying || chat.isGeneratingImage || !!chat.researchStatus;
  const branches = useChatBranchActions({ chatId: chat.activeConversationId, busy: branchBusy, openChat: id => rootNavigation.navigate('Chat', { conversationId: id }) });
  // Deleting the open chat from its header menu leaves the screen instead of showing a deleted chat.
  const chatOptions = useChatOptions({ onDeleted: () => { if (rootNavigation.canGoBack()) rootNavigation.goBack(); } });
  const { goTo, current } = useSpotlightTour();

  // Collapsed Models control (shared with home): header "Models" → manager sheet.
  const [modelsManagerOpen, setModelsManagerOpen] = useState(false);
  // Which tab the model selector opens on — set from the manager row the user tapped so
  // tapping "Image" focuses the Image tab (it defaulted to Text regardless of the row).
  const [modelSelectorTab, setModelSelectorTab] = useState<'text' | 'image'>('text');
  const [whisperOpen, setWhisperOpen] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const voiceInfo = useVoiceSummary();
  const whisperModelId = useWhisperStore((s) => s.downloadedModelId);
  const modelNicknames = useAppStore(s => s.modelNicknames);
  const modelLabels: Record<ModelRowType, string> = {
    text: chat.activeModelInfo?.modelId && modelNicknames[chat.activeModelInfo.modelId]
      || chat.activeModelName || chat.activeModel?.name || '—',
    image: chat.activeImageModel?.name ?? '—',
    voice: voiceInfo.label,
    speech: WHISPER_MODELS.find((m) => m.id === whisperModelId)?.name ?? '—',
  };

  // Subscribe to the service's reactive residency projection so this status flips
  // immediately from selected -> loading -> actually loaded (and loaded -> evicted).
  const loadedTextModelId = useAppStore((s) => s.loadedTextModelId);
  const textModelEvicted = useAppStore((s) => s.textModelEvicted);
  let localRuntimeInfo = getTextRuntimeInfo(loadedTextModelId, !!chat.isModelLoading);
  if (chat.isModelLoading && !chat.activeModelInfo?.isRemote) {
    localRuntimeInfo = {
      ...localRuntimeInfo,
      state: 'loading',
      modelId: chat.loadingModel?.id ?? localRuntimeInfo.modelId,
      modelName: chat.loadingModel?.name ?? localRuntimeInfo.modelName,
    };
  } else if (chat.activeModelId && loadedTextModelId !== chat.activeModelId && textModelEvicted) {
    localRuntimeInfo = { ...localRuntimeInfo, state: 'evicted' };
  }
  const textRuntime = chat.activeModelInfo?.isRemote
    ? formatRemoteRuntimeStatus(chat.activeModelName)
    : formatTextRuntimeStatus(localRuntimeInfo);
  const activeSpeed = useSpeedStats((s) => chat.activeModelInfo?.modelId ? s.byModel[chat.activeModelInfo.modelId]?.decode : undefined);
  // Speed numbers belong to the advanced AI usage details; normal chat shows only the model state.
  const textRuntimeDetail = chat.settings.showGenerationDetails && activeSpeed && activeSpeed > 0
    ? `${textRuntime.detail} · typical ${activeSpeed.toFixed(1)} tok/s (${speedHealthLabel(activeSpeed)})`
    : textRuntime.detail;

  const pendingModelRowRef = useRef<ModelRowType | null>(null);
  // Eject All — shared with Home via one hook (the unload side-effect lives in the
  // service, not duplicated per screen). Deferred until the sheet fully closes so
  // the confirm dialog isn't rendered under it (same pattern as the row pickers).
  const { isEjecting, hasActiveModel: hasEjectableModel, ejectAll } = useEjectAllModels();
  const pendingEjectRef = useRef(false);
  const confirmEjectAll = () => {
    chat.setAlertState(showAlert('Eject All Models', 'Unload all active models to free up memory?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Eject', style: 'destructive',
        onPress: async () => {
          chat.setAlertState(hideAlert());
          try {
            const count = await ejectAll();
            if (count > 0) chat.setAlertState(showAlert('Done', `Unloaded ${count} model${count > 1 ? 's' : ''}`));
          } catch {
            chat.setAlertState(showAlert('Error', 'Failed to unload models'));
          }
        },
      },
    ]));
  };
  const openModelRowNow = (type: ModelRowType) => {
    if (type === 'text' || type === 'image') { setModelSelectorTab(type); chat.setShowModelSelector(true); }
    else if (type === 'speech') setWhisperOpen(true);
    else setVoiceOpen(true);
  };
  const openModelRow = (type: ModelRowType) => {
    // Defer opening the target sheet until the manager sheet has FULLY closed.
    // Presenting a sheet while another is still dismissing drops the present on
    // iOS, so the row tap just closed the manager and nothing opened.
    pendingModelRowRef.current = type;
    setModelsManagerOpen(false);
  };
  const pendingNextRef = useRef<number | null>(null);

  // Keyboard avoidance is handled by KeyboardAvoidingView behavior="padding"
  // (same as main, on both platforms). The custom androidKbPad mechanism that
  // previously lived here floated the input mid-screen, so it was removed.

  // Clean layout (the default) uses more of a tablet's width; Bubbles keeps the narrower reading column.
  const chatLayout = useAppStore((s) => s.settings.appearance?.chatLayout ?? 'clean');
  // Keep the chat in a readable column on a wide desktop window instead of stretching it across the screen.
  const wide = useWideLayout(SIZES.readableColumn);
  // A messaging-app chat look also sets the screen's background (WhatsApp's beige, Telegram's blue-grey...).
  const lookBackgroundStyle = useMemo(() => (isMessageLook(chatLayout) ? { backgroundColor: lookBackground(chatLayout, isDark) } : undefined), [chatLayout, isDark]);
  const [sharePromptVisible, setSharePromptVisible] = useState(false);
  // Atlas: no share prompts.

  // Only ONE AttachStep mounted at a time to avoid waypoint dots/lines.
  // chatSpotlight controls which index is active (3, 12, 15, or 16).
  const [chatSpotlight, setChatSpotlight] = useState<number | null>(null);
  const onboardingChecklist = useAppStore(s => s.onboardingChecklist);
  const shownSpotlights = useAppStore(s => s.shownSpotlights);
  const markSpotlightShown = useAppStore(s => s.markSpotlightShown);
  const step3ShownRef = useRef(false);
  // If user arrived here via onboarding spotlight flow, show input spotlight
  useEffect(() => {
    const pending = consumePendingSpotlight();
    if (pending === 3) {
      // Chain: step 3 (ChatInput) → step 12 (VoiceRecordButton)
      pendingNextRef.current = VOICE_HINT_STEP_INDEX;
      step3ShownRef.current = false;
      const task = InteractionManager.runAfterInteractions(() => {
        step3ShownRef.current = true;
        goTo(3);
      });
      return () => task.cancel();
    } else if (pending !== null) {
      const task = InteractionManager.runAfterInteractions(() => goTo(pending));
      return () => task.cancel();
    }
  }, [goTo]);
  const chainingRef = useRef(false);
  // When the spotlight tour stops after step 3, fire the chained step 12
  useEffect(() => {
    if (current === undefined && step3ShownRef.current && pendingNextRef.current !== null) {
      step3ShownRef.current = false;
      chainingRef.current = true;
      const next = pendingNextRef.current;
      pendingNextRef.current = null;
      // Switch AttachStep index — need time for new AttachStep to mount + measure layout
      setChatSpotlight(next);
      setTimeout(() => {
        chainingRef.current = false;
        goTo(next);
      }, 800);
    } else if (current === undefined && !chainingRef.current && !step3ShownRef.current && pendingNextRef.current === null) {
      // Tour stopped and no chain pending — clear spotlight
      setChatSpotlight(null);
    }
  }, [current, goTo]);
  useFocusEffect(
    useCallback(() => {
      const pending = consumePendingSpotlight();
      if (pending !== null) {
        const task = InteractionManager.runAfterInteractions(() => goTo(pending));
        return () => task.cancel();
      }
    }, [goTo]),
  );
  const generatedImages = useAppStore(s => s.generatedImages);
  useEffect(() => {
    if (
      generatedImages.length > 0 &&
      !shownSpotlights.imageSettings &&
      onboardingChecklist.triedImageGen
    ) {
      markSpotlightShown('imageSettings');
      InteractionManager.runAfterInteractions(() => goTo(IMAGE_SETTINGS_STEP_INDEX));
    }
  }, [generatedImages.length, shownSpotlights, onboardingChecklist.triedImageGen, markSpotlightShown, goTo]);

  React.useEffect(() => {
    if (chat.activeConversation?.messages.length && isNearBottomRef.current) {
      setTimeout(() => { flatListRef.current?.scrollToEnd({ animated: true }); }, 100);
    }
  }, [chat.activeConversation?.messages.length]);

  React.useEffect(() => {
    const event = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const sub = Keyboard.addListener(event, () => {
      // Keep the newest message in view on keyboard open, but never pull down someone reading older messages.
      if (isNearBottomRef.current) flatListRef.current?.scrollToEnd({ animated: true });
    });
    return () => sub.remove();
  }, []);

  // Reset scroll when switching between chat/audio interface modes
  const interfaceMode = useUiModeStore((s) => s.interfaceMode);
  const prevModeRef = React.useRef(interfaceMode);
  React.useEffect(() => {
    if (prevModeRef.current !== interfaceMode) {
      prevModeRef.current = interfaceMode;
      isNearBottomRef.current = true;
      chat.setShowScrollToBottom(false);
      // FlatList re-renders via extraData; onContentSizeChange fires and scrolls.
      // Backup: scroll after items have had time to re-measure.
      setTimeout(() => { flatListRef.current?.scrollToEnd({ animated: false }); }, 300);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [interfaceMode]);

  const alertEl = (
    <CustomAlert
      visible={chat.alertState.visible}
      title={chat.alertState.title}
      message={chat.alertState.message}
      buttons={chat.alertState.buttons}
      prominentMessage={chat.alertState.prominentMessage}
      onClose={() => chat.setAlertState(hideAlert())}
    />
  );
  if (!chat.hasActiveModel && chat.displayMessages.length === 0) {
    return (
      <>
        <NoModelScreen
          styles={styles} colors={colors}
          navigation={chat.navigation}
          hasAvailableModels={chat.hasAvailableModels}
          showModelSelector={chat.showModelSelector}
          setShowModelSelector={chat.setShowModelSelector}
          onSelectModel={retryAfterModelPick ? selectModelForRetry : chat.handleModelSelect}
          onUnloadModel={chat.handleUnloadModel}
          isModelLoading={chat.isModelLoading}
        />
        {alertEl}
      </>
    );
  }

  // Model loading is shown inline (a "Loading model" bar above the input via
  // ChatMessageArea), so the chat stays visible while a text/image model loads —
  // no full-screen takeover.

  const handleScroll = (event: any) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    const distFromBottom = contentSize.height - layoutMeasurement.height - contentOffset.y;
    isNearBottomRef.current = distFromBottom < 100;
    chat.setShowScrollToBottom(!isNearBottomRef.current);
    if (isNearBottomRef.current) setUnreadCount(0);
  };

  const isCodingChat = chat.activeConversation?.kind === 'coding' || chat.activeConversation?.agentId === 'coder';
  const shellyVariant = shellyVariantFor({
    isCoding: isCodingChat,
    research: chat.researchMode,
    agentId: chat.activeConversation?.agentId,
  });

  const handleContinueAnswer = (message: Message) => {
    if (!canContinueAssistantMessage(message, chat.isStreaming)) return;
    chat.handleSend(continuationInstruction(), undefined, undefined);
  };

  const renderMessage = (item: any, index: number, group = { start: true, end: true }) => (
    <MessageRenderer
      conversationId={chat.activeConversation?.id}
      shellyVariant={shellyVariant}
      groupStart={group.start}
      groupEnd={group.end}
      item={item} index={index}
      displayMessagesLength={chat.displayMessages.length}
      animateLastN={chat.animateLastN}
      imageModelLoaded={chat.imageModelLoaded}
      isStreaming={chat.isStreaming}
      isGeneratingImage={chat.isGeneratingImage}
      showGenerationDetails={chat.settings.showGenerationDetails}
      onCopy={chat.handleCopyMessage}
      onRetry={chat.handleRetryMessage}
      onContinue={handleContinueAnswer}
      onRetryAnotherModel={(m) => { setRetryAfterModelPick(m); chat.setShowModelSelector(true); }}
      onRewind={confirmRewind}
      onEdit={chat.handleEditMessage}
      onDelete={chat.handleDeleteMessage}
      onBranch={!branchBusy && chat.activeConversation && isBranchableText(item) ? branches.request : undefined}
      onCompareBranch={!branchBusy && chat.activeConversation?.branchOrigin?.role === 'user' ? branches.compare : undefined}
      onCheckAnswer={chat.handleCheckAnswer}
      onCheckSources={(m) => { if (chat.activeConversation) void addSourceCheckNote(chat.activeConversation.id, m.content, chat.activeConversation.projectId); }}
      onSaveToProject={chat.activeProject && !chat.activeConversation?.isPrivate &&
        (chat.activeProject.pinVerifier ? isProtectedProjectUnlocked(chat.activeProject.id) : !chat.activeConversation?.pinVerifier)
        ? chat.handleSaveReportToProject : undefined}
      onGenerateImage={chat.handleGenerateImageFromMessage}
      onImagePress={chat.handleImagePress}
    />
  );

  const renderItem = ({ item, index, groupStart, groupEnd }: { item: any; index: number; groupStart?: boolean; groupEnd?: boolean }) => {
    if (isWorkGroupItem(item)) {
      return (
        <WorkDetailsGroup item={item} defaultExpanded={!!chat.settings.showGenerationDetails}>
          {item.messages.map((message, childIndex) => (
            <React.Fragment key={message.id}>{renderMessage(message, childIndex)}</React.Fragment>
          ))}
        </WorkDetailsGroup>
      );
    }
    return renderMessage(item, index, { start: groupStart ?? true, end: groupEnd ?? true });
  };

  const imageCount = countConversationImages(chat.activeConversation);

  // Bottom safe-area is applied on the input footer (ChatMessageArea), not here
  // — otherwise the inset stacks on top of the input's own padding and leaves a
  // gap below the bar.
  return (
    <SafeAreaView style={[styles.container, lookBackgroundStyle]} edges={['top']}>
      <KeyboardAvoidingView testID="chat-screen" style={styles.keyboardView} behavior={Platform.OS === 'android' ? 'height' : 'padding'} keyboardVerticalOffset={0}>
        {/* Bounded column: compact header, ONE flexible message list and a docked composer. */}
        <View style={styles.chatColumn}>
          <View style={[wide.column, styles.headerBlock]} testID="chat-header-block">
            <ChatHeader
              styles={styles} colors={colors}
              activeConversation={chat.activeConversation}
              activeProject={chat.activeProject}
              navigation={chat.navigation}
              onOpenModels={() => setModelsManagerOpen(true)}
              onOpenChatOptions={() => chat.activeConversation && chatOptions.open(chat.activeConversation)}
              onOpenSearch={chat.activeConversation ? () => setSearchOpen(true) : undefined}
              setShowSettingsPanel={chat.setShowSettingsPanel}
              researchMode={chat.researchMode}
              setShowProjectSelector={chat.setShowProjectSelector}
              isRemote={chat.activeModelInfo?.isRemote}
              modelRuntimeLabel={textRuntime.compact}
              modelRuntimeState={textRuntime.state}
              onToggleAgentMode={chat.activeConversation && agentModeOffered() ? () => { const conv = chat.activeConversation; if (conv) useChatStore.getState().setConversationAgentMode(conv.id, !conv.agentMode); } : undefined}
              onOpenLongTasks={chat.activeConversation ? () => setLongTasksOpen(true) : undefined}
              visualNovelChat={visualNovelChat}
              onToggleVisualNovelChat={chat.activeConversation?.kind === 'coding' || chat.activeConversation?.agentId === 'coder'
                ? undefined : () => setVisualNovelChat(!visualNovelChat)}
            />
            <WorkIndicator
              testID="chat-work-indicator"
              hideChatId={chat.activeConversationId}
              style={{ marginHorizontal: SPACING.lg }}
              onNavigate={(screen, params) => (rootNavigation.navigate as (name: string, args?: Record<string, unknown>) => void)(screen, params)}
            />
            <OfflineNote mode="status" />
            <OfflineBanner />
          </View>
          <TabletDocumentPane projectId={chat.activeConversation?.isPrivate || chat.activeConversation?.pinVerifier ? undefined : chat.activeProject?.id}>
            <View style={[flexOne.fill, wide.column, flexOne.column]}>
              {searchOpen && (
                <ChatSearchBar
                  query={searchQuery}
                  onChangeQuery={setSearchQuery}
                  position={matches.length ? currentMatch + 1 : 0}
                  count={matches.length}
                  onPrevious={() => setMatchIndex((i) => stepMatch(i, matches.length, -1))}
                  onNext={() => setMatchIndex((i) => stepMatch(i, matches.length, 1))}
                  onClose={() => { setSearchOpen(false); setSearchQuery(''); }}
                />
              )}
              <ChatMessageArea
                flatListRef={flatListRef}
                isNearBottomRef={isNearBottomRef}
                chat={chat}
                styles={styles}
                colors={colors}
                handleScroll={handleScroll}
                renderItem={renderItem}
                chatSpotlight={chatSpotlight}
                unreadCount={unreadCount}
                onJumpToLatest={() => { setUnreadCount(0); flatListRef.current?.scrollToEnd({ animated: true }); }}
              />
            </View>
          </TabletDocumentPane>
        </View>
        <ModelsManagerSheet
          visible={modelsManagerOpen}
          onClose={() => setModelsManagerOpen(false)}
          onClosed={() => {
            const t = pendingModelRowRef.current;
            pendingModelRowRef.current = null;
            if (t) openModelRowNow(t);
            if (pendingEjectRef.current) { pendingEjectRef.current = false; confirmEjectAll(); }
          }}
          labels={modelLabels}
          details={{ text: textRuntimeDetail }}
          remote={{ text: !!chat.activeModelInfo?.isRemote }}
          loadingState={{ isLoading: !!chat.isModelLoading, type: 'text' }}
          isEjecting={isEjecting}
          hasActiveModel={hasEjectableModel}
          onOpenRow={openModelRow}
          onEject={() => { pendingEjectRef.current = true; setModelsManagerOpen(false); }}
        />
        <WhisperPickerSheet visible={whisperOpen} onClose={() => setWhisperOpen(false)} />
        <VoiceModelsSheet visible={voiceOpen} onClose={() => setVoiceOpen(false)} />
        <AppSheet visible={longTasksOpen} onClose={() => setLongTasksOpen(false)} title="Long tasks" enableDynamicSizing>
          <ScrollView style={longTasksSheet.scroll} contentContainerStyle={longTasksSheet.content} keyboardShouldPersistTaps="handled" testID="long-tasks-sheet-scroll">
            <LongTasksPanel starter={lastUserMessageText(chat.activeConversation)} onNavigate={() => setLongTasksOpen(false)} />
          </ScrollView>
        </AppSheet>
        <ChatModalSection
          styles={styles} colors={colors}
          onOpenModels={() => { chat.setShowSettingsPanel(false); setTimeout(() => setModelsManagerOpen(true), 250); }}
          showProjectSelector={chat.showProjectSelector}
          setShowProjectSelector={chat.setShowProjectSelector}
          showDebugPanel={chat.showDebugPanel}
          setShowDebugPanel={chat.setShowDebugPanel}
          showModelSelector={chat.showModelSelector}
          setShowModelSelector={chat.setShowModelSelector}
          modelSelectorTab={modelSelectorTab}
          showSettingsPanel={chat.showSettingsPanel}
          setShowSettingsPanel={chat.setShowSettingsPanel}
          researchMode={chat.researchMode}
          setResearchMode={chat.setResearchMode}
          researchDepth={chat.researchDepth}
          setResearchDepth={chat.setResearchDepth}
          researchBusy={chat.isStreaming || chat.isGeneratingImage || !!chat.researchStatus}
          researchStatus={chat.researchStatus}
          debugInfo={chat.debugInfo}
          activeProject={chat.activeProject}
          activeConversation={chat.activeConversation}
          settings={chat.settings}
          projects={chat.projects}
          handleSelectProject={chat.handleSelectProject}
          handleModelSelect={retryAfterModelPick ? selectModelForRetry : chat.handleModelSelect}
          handleUnloadModel={chat.handleUnloadModel}
          handleDeleteConversation={chat.handleDeleteConversation}
          isModelLoading={chat.isModelLoading}
          imageCount={imageCount}
          activeConversationId={chat.activeConversationId}
          navigation={chat.navigation}
          viewerImageUri={chat.viewerImageUri}
          setViewerImageUri={chat.setViewerImageUri}
          handleSaveImage={chat.handleSaveImage}
          isRemote={chat.activeModelInfo?.isRemote}
        />
      </KeyboardAvoidingView>
      {alertEl}
      <SharePromptSheet visible={sharePromptVisible} onClose={() => setSharePromptVisible(false)} />
      {chatOptions.element}
      {branches.comparisonId && branches.comparisonId === chat.activeConversationId && <BranchComparisonSheet id={branches.comparisonId} onClose={branches.closeComparison} />}
      <ChatPinGate conversationId={chat.activeConversationId} />
    </SafeAreaView>
  );
};

const flexOne = StyleSheet.create({ fill: { flex: 1, minHeight: 0 }, column: { flexDirection: 'column' } });
const longTasksSheet = StyleSheet.create({ scroll: { flexShrink: 1 }, content: { paddingHorizontal: SPACING.md, paddingBottom: SPACING.lg } });

import { PersonQuestionCard } from '../../components/PersonQuestionCard';
import React, { useState, useMemo, useEffect, useRef } from 'react';
import { View, FlatList, Text, Keyboard, ActivityIndicator, Platform, StyleSheet } from 'react-native';
import { ReadableColumn } from '../../components/ReadableColumn';
import { useUiModeStore } from '../../stores/uiModeStore';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useKeyboardVisible } from '../../hooks/useKeyboardVisible';
import Icon from 'react-native-vector-icons/Feather';
import Animated, { FadeIn } from 'react-native-reanimated';
import { AttachStep } from 'react-native-spotlight-tour';
import { ChatInput, ThinkingIndicator, ModelFailureCard, ImageGenAdviceCard } from '../../components';
import { ReplyEta } from '../../components/ReplyEta';
import { LiveProgressPanel, RunSummaryCard } from '../../components/LiveProgressPanel';
import { ChatWidgets } from './ChatWidgets';
import { SlowReplyHint } from '../../components/SlowReplyHint';
import { AnimatedPressable } from '../../components/AnimatedPressable';
import { cancelDeepResearch } from '../../services/deepResearch';
import { ShellyArt, shellyVariantFor } from '../../assistant/ShellyArt';
import { EmptyChat, ImageProgressIndicator } from './ChatScreenComponents';
import { useChatScreen } from './useChatScreen';
import { composerPlaceholder } from './types';
import { createStyles } from './styles';
import { useTheme } from '../../theme';
import { AVAILABLE_TOOLS } from '../../services/tools/registry';
import { getSlot, SLOTS } from '../../bootstrap/slotRegistry';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../../navigation/types';
import { codingModeHandler, usesDirectCodingSend } from './codingModeSend';
import { useCodingChat } from './useCodingChat';
import { useBringBackVision } from './useBringBackVision';
import { CodingTestBar } from '../../coding/CodingTestBar';
import { LiveShellCard } from '../../coding/LiveShellCard';
import { ToolsStoppedBanner } from '../../services/tools/ToolsStoppedBanner';
import { CodingSplit, useCodingPanel } from '../../coding/CodingSidePanel';
import { FONT_SIZE } from '../../constants';
import { useStableComposerKey } from './useStableComposerKey';
import { ReplyControlPanel } from '../../workcenter/ReplyControlPanel';
import { useReplyControl } from '../../workcenter/replyControl';
import { groupWorkMessages } from './workDetails';
import { VisualNovelChatStage } from '../../visualNovel/VisualNovelChatStage';
import { useVisualNovelStore } from '../../visualNovel/store';

export type ChatMessageAreaProps = {
  flatListRef: React.RefObject<FlatList | null>;
  isNearBottomRef: React.MutableRefObject<boolean>;
  chat: ReturnType<typeof useChatScreen>;
  styles: ReturnType<typeof createStyles>;
  colors: ReturnType<typeof useTheme>['colors'];
  handleScroll: (event: any) => void;
  renderItem: (info: { item: any; index: number }) => React.JSX.Element;
  chatSpotlight: number | null;
};

// The bottom gap below the input controls should visually MATCH the top gap
// (the ChatInput container's paddingTop = 12), not consume the full home-indicator
// safe-area inset — that made the bottom feel like a large dead band vs the top.
// The container already pads its bottom by 8, so cap the extra footer at 4 → 12
// total, symmetric with the top. Collapses to 0 while the keyboard is up.
//
// BUT that cap only applies to a thin overlay inset (iOS home indicator / gesture
// nav), which draws *over* content. A 3-button navigation bar is opaque and owns
// real space at the bottom — capping there renders the input controls UNDER the
// nav buttons. We distinguish by the inset size (not Platform.OS): anything above
// the overlay threshold is a real nav bar, so honor the full inset and clear it.
const FOOTER_SAFE_CAP = 4;
// Home-indicator / gesture-nav overlays sit at ~24px or below on the devices we
// target; a 3-button nav bar is taller. Above this, treat the inset as opaque.
const OVERLAY_INSET_MAX = 24;
export const computeFooterPaddingBottom = (keyboardVisible: boolean, insetBottom: number): number => {
  if (keyboardVisible) return 0;
  // Opaque nav bar (tall inset): pad the full inset so controls clear it.
  if (insetBottom > OVERLAY_INSET_MAX) return insetBottom;
  // Thin overlay inset: keep the symmetric-with-top cap.
  return Math.min(insetBottom, FOOTER_SAFE_CAP);
};

// Show the "tap to continue" bar only when a text reply is genuinely PENDING — the
// selected text model was evicted AND the last message is an unanswered user turn.
// After a completed turn (text or image), the last message is an assistant reply, so
// the bar hides — it read as misplaced when it lingered after a finished image turn.
// Checking the tail role is modality-agnostic: any completed turn ends with 'assistant'.
export const shouldShowEvictedBar = (chat: ReturnType<typeof useChatScreen>): boolean => {
  if (!chat.textModelEvicted || chat.isModelLoading || chat.isCompacting) return false;
  if (chat.isGeneratingImage) return false;
  if (!chat.activeModelId || chat.activeModelInfo?.isRemote) return false;
  const last = chat.displayMessages[chat.displayMessages.length - 1];
  return last?.role === 'user';
};

// "Model unloaded to free memory — tap to continue": the active text model was evicted
// (e.g. an image/TTS load in voice mode) but stays selected. Tapping reloads it.
const ModelEvictedBar: React.FC<{ visible: boolean; onPress: () => void; styles: any; colors: any }> = ({
  visible, onPress, styles, colors,
}) => {
  if (!visible) return null;
  return (
    <Animated.View entering={FadeIn.duration(200)}>
      <AnimatedPressable style={styles.pendingSettingsBar} onPress={onPress}>
        <Icon name="cpu" size={16} color={colors.warning} />
        <Text style={styles.pendingSettingsText}>Model unloaded to free memory - tap to continue</Text>
        <Icon name="refresh-cw" size={14} color={colors.warning} />
      </AnimatedPressable>
    </Animated.View>
  );
};

// Small status bar above the input: classifying takes precedence over the
// background model-load indicator.
const ModelStatusBar: React.FC<{ loading: boolean; classifying: boolean; modelName?: string; styles: any; colors: any }> = ({
  loading, classifying, modelName, styles, colors,
}) => {
  if (classifying) {
    return (
      <View style={styles.classifyingBar}>
        <ActivityIndicator size="small" color={colors.primary} />
        <Text style={styles.classifyingText}>Understanding your request...</Text>
      </View>
    );
  }
  if (loading) {
    return (
      <View style={styles.classifyingBar}>
        <ActivityIndicator size="small" color={colors.primary} />
        <Text style={styles.classifyingText}>{modelName ? `Loading ${modelName}…` : 'Loading model…'}</Text>
      </View>
    );
  }
  return null;
};

/**
 * The message box's identity and the text it opens with. A starter handed over by another screen (Share, Look up, Ask
 * later, Learning) belongs to the chat it was made for, and only while that chat has no messages, so it never lands in
 * another chat's box and is not put back after it was sent. A starter for a new chat with no id shows only there.
 */
export function composerScope(chat: Pick<ChatMessageAreaProps['chat'], 'activeConversationId' | 'starter' | 'starterFor' | 'displayMessages'>) {
  const key = chat.activeConversationId ?? 'new-chat-composer';
  const mine = chat.starterFor ? chat.starterFor === chat.activeConversationId && chat.displayMessages.length === 0 : !chat.activeConversationId;
  return { key, starter: mine ? chat.starter : undefined };
}

/** Switching chats in the open screen starts at the newest message, not at the old chat's scroll position. */
function useScrollResetOnChatSwitch(chatId: string | null | undefined, flatListRef: React.RefObject<FlatList | null>, hasScrolledRef: React.MutableRefObject<boolean>): void {
  const previousChatIdRef = useRef(chatId);
  useEffect(() => {
    if (previousChatIdRef.current === chatId) return;
    previousChatIdRef.current = chatId;
    hasScrolledRef.current = true;
    flatListRef.current?.scrollToEnd({ animated: false });
    requestAnimationFrame(() => flatListRef.current?.scrollToEnd({ animated: false }));
  }, [chatId, flatListRef, hasScrolledRef]);
}

/** The Stop control shows only for the open chat: its reply, its image run, or its Deep Research. */
function isGeneratingHere(chat: Pick<ChatMessageAreaProps['chat'], 'activeConversationId' | 'isStreamingForThisConversation' | 'isGeneratingForThisConversation' | 'researchStatus'>): boolean {
  return (!!chat.activeConversationId && chat.isStreamingForThisConversation) || !!chat.isGeneratingForThisConversation || !!chat.researchStatus;
}

/** True when the composer should show reply pause/resume: a chat is open and its reply is running or paused. */
export function shouldShowComposerReplyControl(chatId: string | null | undefined, generating: boolean, paused: boolean): boolean {
  return !!chatId && (generating || paused);
}

/**
 * Pause/resume for the reply in the open chat (audit E06). Hidden on an idle or empty chat so the composer stays quiet;
 * one small button sits above the message box, and it stays visible while paused so Resume is always one tap away.
 */
export const ComposerReplyControl: React.FC<{ chatId: string | null | undefined; generating: boolean }> = ({ chatId, generating }) => {
  const paused = useReplyControl((state) => (chatId ? !!state.paused[chatId] : false));
  if (!shouldShowComposerReplyControl(chatId, generating, paused)) return null;
  return <ReplyControlPanel compact chatId={chatId} />;
};

/** What the message list does when its content height arrives. Pure so the first-send reveal is tested. */
export function messageListContentAction(input: { ready: boolean; height: number; scrolled: boolean; nearBottom: boolean }) {
  if (input.height <= 0) return { reveal: false, scrollToEnd: false, markScrolled: false };
  const firstLayout = !input.scrolled;
  return { reveal: !input.ready, scrollToEnd: firstLayout || input.nearBottom, markScrolled: firstLayout };
}

/** What the message list does when its own height changes (keyboard, rotation, panel resize). */
export function messageListLayoutAction(input: { previousHeight: number; height: number; nearBottom: boolean }) {
  return { scrollToEnd: input.previousHeight > 0 && input.height < input.previousHeight && input.nearBottom };
}

/** True for an Agent mode chat. */
export function isAgentChatOf(chat: Pick<ChatMessageAreaProps['chat'], 'activeConversation'>): boolean {
  return !!chat.activeConversation?.agentMode;
}

/** The route starter wins over a tapped example task. */
export function pickStarter(starter: string | undefined, tryAskText: string | undefined): string | undefined {
  return starter ?? tryAskText;
}

/** The example task to put in the message box, only while the chat it was tapped in is open. */
export function tryAskFor(tryAsk: { text: string; for: string | null } | null, chatId: string | null | undefined): string | undefined {
  return tryAsk && tryAsk.for === chatId ? tryAsk.text : undefined;
}

/** The composer's send: the normal chat tool loop in every coding chat, or the direct runner when tools are not available. */
function composerSendFor(input: {
  isCodingChat: boolean; hasProject: boolean; toolsReachable: boolean;
  codingHandler: ((text: string) => void) | undefined;
  normal: (message: string, attachments?: any[], imageMode?: any) => void;
}) {
  return usesDirectCodingSend(input.isCodingChat, input.hasProject, input.toolsReachable) && input.codingHandler
    ? (text: string) => input.codingHandler!(text) : input.normal;
}

/** Places the scroll-to-bottom control above the composer. The active chat has no New chat button. */
function scrollToBottomPlacement(inputHeight: number): { bottom: number; right: number } {
  return { bottom: inputHeight + 8, right: 16 };
}

/** Optional visual-novel stage above the normal chat list. Keeps its own store subscriptions out of ChatMessageArea. */
const ChatVisualNovelStage: React.FC<{ messages: any[]; isStreaming: boolean; isCodingChat: boolean }> = ({
  messages, isStreaming, isCodingChat,
}) => {
  const enabled = useVisualNovelStore((s) => s.chatPresentation);
  const guideId = useVisualNovelStore((s) => s.chatGuideId);
  const setGuideId = useVisualNovelStore((s) => s.setChatGuideId);
  const setPresentation = useVisualNovelStore((s) => s.setChatPresentation);
  if (!enabled || isCodingChat) return null;
  return (
    <VisualNovelChatStage
      messages={messages}
      isStreaming={isStreaming}
      guideId={guideId}
      onSelectGuide={setGuideId}
      onExit={() => setPresentation(false)}
    />
  );
};

export const ChatMessageArea: React.FC<ChatMessageAreaProps> = ({
  flatListRef, isNearBottomRef, chat, styles, colors, handleScroll, renderItem, chatSpotlight,
}) => {
  // Hide FlatList until initial layout + scroll is complete to prevent visible scroll jump
  const [isListReady, setIsListReady] = useState(false);
  const hasScrolledRef = React.useRef(false);
  const interfaceMode = useUiModeStore((s) => s.interfaceMode);
  const tabNav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const enabledToolCount = chat.enabledTools.filter(id => AVAILABLE_TOOLS.some(t => t.id === id)).length;
  const [inputHeight, setInputHeight] = useState(84);
  const flatListHeightRef = useRef(0);

  // Bottom safe-area for the input footer. We own it here (rather than on the
  // screen's SafeAreaView) so the inset replaces — not stacks on top of — the
  // input's own bottom padding, and collapses while the keyboard is open (the
  // keyboard already covers the home-indicator / gesture area). Using the live
  // inset value keeps this correct on both iOS and Android without any
  // Platform.OS layout branching.
  const insets = useSafeAreaInsets();
  const keyboardVisible = useKeyboardVisible();
  const footerPaddingBottom = computeFooterPaddingBottom(keyboardVisible, insets.bottom);
  const scope = composerScope(chat);
  const composerKey = useStableComposerKey(chat.activeConversationId, scope.key);
  const isAgentChat = isAgentChatOf(chat);
  // An example task tapped in an empty Agent mode chat fills the box once; it is cleared on send and on chat change.
  const [tryAsk, setTryAsk] = useState<{ text: string; for: string | null; nonce: number } | null>(null);
  const hasMessages = chat.displayMessages.length > 0;
  const tryAskText = tryAskFor(tryAsk, chat.activeConversationId);
  useEffect(() => { setTryAsk(null); }, [chat.activeConversationId, hasMessages]);
  useScrollResetOnChatSwitch(chat.activeConversationId, flatListRef, hasScrolledRef);
  const isStreaming = chat.isStreaming || chat.isThinking;
  const prevIsStreamingRef = useRef(isStreaming);
  useEffect(() => {
    prevIsStreamingRef.current = isStreaming;
  }, [isStreaming]);
  const activeModelRepoId = chat.activeModelId?.split('/').slice(0, 2).join('/');
  const bringBackVision = useBringBackVision(chat.activeModel, chat.activeModelInfo.isRemote);
  const handleRepairVision = activeModelRepoId
    ? () => tabNav.navigate('DownloadManager')
    : undefined;
  const scrollToBottomStyle = useMemo(
    () => [styles.scrollToBottomContainer, scrollToBottomPlacement(inputHeight)],
    [styles.scrollToBottomContainer, inputHeight],
  );
  // A coding chat sends every message as a coding task on its project; a normal chat is unchanged.
  // A coding chat always runs on the Coder agent (see useCodingChat).
  const isCodingChat = useCodingChat(chat.activeConversationId, chat.activeProject);
  const activeChatId = chat.activeConversationId;
  const listItems = useMemo(() => groupWorkMessages(chat.displayMessages), [chat.displayMessages]);
  const codingHandler = codingModeHandler(chat.activeConversationId, chat.activeProject?.id);
  // Every coding chat uses the normal tool loop; the direct runner is only the fallback for a model without tool calling.
  const composerSend = composerSendFor({ isCodingChat, hasProject: !!chat.activeProject?.id, toolsReachable: chat.toolsReachable, codingHandler, normal: chat.handleSend });
  const codingPanel = useCodingPanel(isCodingChat);
  const visualNovelStage = (
    <ChatVisualNovelStage messages={chat.displayMessages} isStreaming={isStreaming} isCodingChat={isCodingChat} />
  );
  return (
    <>
      <PersonQuestionCard />
      {chat.displayMessages.length === 0 ? (
        // Voice mode gets its own welcome hero (big "tap to speak" mic); free
        // builds / chat mode fall back to the standard empty chat.
        <>
          {visualNovelStage}
          {(() => {
            const AudioEmpty = getSlot(SLOTS.chatEmptyAudio);
            return AudioEmpty && interfaceMode === 'audio' ? <AudioEmpty /> : (
          <EmptyChat
            styles={styles} colors={colors}
            activeModel={chat.activeModel}
            activeModelName={chat.activeModelName}
            activeProject={chat.activeProject}
            setShowProjectSelector={chat.setShowProjectSelector}
            isRemote={chat.activeModelInfo.isRemote}
            isAgent={isAgentChat}
            onTryAsk={(ask) => setTryAsk({ text: ask, for: chat.activeConversationId, nonce: Date.now() })}
            variant={shellyVariantFor({ isCoding: isCodingChat, research: chat.researchMode, agentId: chat.activeConversation?.agentId })}
          />
            );
          })()}
        </>
      ) : (
        <CodingSplit show={codingPanel} chatId={activeChatId}>
        <ReadableColumn>
          {visualNovelStage}
          <FlatList
            ref={flatListRef}
            style={[staticStyles.messageList, !isListReady && hiddenStyle.hidden]}
            data={listItems}
            renderItem={renderItem}
            onScrollToIndexFailed={(info) => flatListRef.current?.scrollToOffset({ offset: info.averageItemLength * info.index, animated: true })}
            keyExtractor={(item) => item.id}
            extraData={interfaceMode}
            ListFooterComponent={<><ChatWidgets conversationId={activeChatId} /><RunSummaryCard runKey={activeChatId} onContinue={() => { void composerSend('Continue from the next step of the plan.'); }} /></>}
            contentContainerStyle={styles.messageList}
            onScroll={handleScroll}
            onContentSizeChange={(_w, h) => {
              const action = messageListContentAction({ ready: isListReady, height: h, scrolled: hasScrolledRef.current, nearBottom: isNearBottomRef.current });
              if (action.scrollToEnd) flatListRef.current?.scrollToEnd({ animated: false });
              if (action.markScrolled) hasScrolledRef.current = true;
              // Reveal whenever the first real content arrives, even if a chat switch already scrolled the list.
              if (action.reveal) requestAnimationFrame(() => requestAnimationFrame(() => setIsListReady(true)));
            }}
            onLayout={(e) => {
              const newHeight = e.nativeEvent.layout.height;
              const prevHeight = flatListHeightRef.current;
              flatListHeightRef.current = newHeight;
              const action = messageListLayoutAction({ previousHeight: prevHeight, height: newHeight, nearBottom: isNearBottomRef.current });
              if (action.scrollToEnd) {
                setTimeout(() => flatListRef.current?.scrollToEnd({ animated: true }), 50);
              }
            }}
            scrollEventThrottle={16}
            keyboardDismissMode="on-drag"
            keyboardShouldPersistTaps="handled"
            onTouchStart={() => Keyboard.dismiss()}
            maintainVisibleContentPosition={{ minIndexForVisible: 0, autoscrollToTopThreshold: 100 }}
            removeClippedSubviews={Platform.OS !== 'android'}
          />
        </ReadableColumn>
        </CodingSplit>
      )}
      {chat.showScrollToBottom && chat.displayMessages.length > 0 && (
        <Animated.View entering={FadeIn.duration(150)} style={scrollToBottomStyle}>
          <AnimatedPressable hapticType="impactLight" style={styles.scrollToBottomButton} accessibilityRole="button" accessibilityLabel="Scroll to the newest message" onPress={() => flatListRef.current?.scrollToEnd({ animated: true })}>
            <Icon name="chevron-down" size={20} color={colors.textSecondary} />
          </AnimatedPressable>
        </Animated.View>
      )}
      {chat.isGeneratingImage && (
        <ImageProgressIndicator
          styles={styles} colors={colors}
          imagePreviewPath={chat.imagePreviewPath}
          imageGenerationStatus={chat.imageGenerationStatus}
          imageGenerationProgress={chat.imageGenerationProgress}
          onStop={chat.handleStop}
        />
      )}
      {!!chat.researchStatus && (
        <View style={styles.classifyingBar} testID="deep-research-status">
          <ShellyArt size={30} variant="research" testID="shelly-research-art" />
          <ActivityIndicator size="small" color={colors.primary} />
          <Text style={styles.classifyingText}>{chat.researchStatus}</Text>
          <AnimatedPressable testID="cancel-deep-research" onPress={() => {
            cancelDeepResearch();
          }} style={staticStyles.h1}>
            <Text style={[staticStyles.h2, { color: colors.primary }]}>Cancel</Text>
          </AnimatedPressable>
        </View>
      )}
      <ModelStatusBar
        // While generating for this chat the loading state is shown inside the
        // reply bubble ("Loading <model>…"), so don't also show it in this bar.
        loading={chat.isModelLoading && !chat.isGeneratingForThisConversation}
        classifying={chat.isClassifying}
        modelName={chat.loadingModel?.name}
        styles={styles}
        colors={colors}
      />
      {chat.isCompacting && (
        <Animated.View entering={FadeIn.duration(200)} style={styles.classifyingBar}>
          <ThinkingIndicator text="Compacting your conversation..." />
        </Animated.View>
      )}
      {chat.hasPendingSettings && !chat.isCompacting && !chat.activeModelInfo?.isRemote && (
        <Animated.View entering={FadeIn.duration(200)}>
          <AnimatedPressable testID="reload-model-banner" style={styles.pendingSettingsBar} onPress={chat.handleReloadTextModel}>
            <Icon name="alert-circle" size={16} color={colors.warning} />
            <Text style={styles.pendingSettingsText}>
              Settings changed - tap to reload model
            </Text>
            <Icon name="refresh-cw" size={14} color={colors.warning} />
          </AnimatedPressable>
        </Animated.View>
      )}
      {/* Single dismissible surface for every model failure (text/image/tts/stt/
          embedding). Reads modelFailureStore itself - no props. Rendered ABOVE the
          evicted snackbar so the rounded failure card is never capped by a flat bar. */}
      <ModelFailureCard />
      {/* GPU-path (no-NPU) image tips - shown in chat (not buried in settings) so a user
          hitting slow/garbled generations sees the fix. Self-hides at good settings. */}
      <ImageGenAdviceCard />
      {/* Text model evicted to free RAM (e.g. voice-mode image/TTS load) but still
          selected - reload it on demand, even a large model. This flat "tap to continue"
          snackbar sits directly above the composer, BELOW the rounded failure card. */}
      <ModelEvictedBar
        visible={shouldShowEvictedBar(chat)}
        onPress={chat.handleReloadTextModel}
        styles={styles}
        colors={colors}
      />
      {/* Steps 3/15 share the same AttachStep wrapping ChatInput (multi-index).
         Steps 12/16 are handled inside ChatInput via activeSpotlight prop. */}
      <View
        onLayout={(e) => setInputHeight(e.nativeEvent.layout.height)}
        style={[staticStyles.composer, { backgroundColor: colors.background, paddingBottom: footerPaddingBottom }]}
      >
        <ToolsStoppedBanner />
        {!codingPanel && <LiveShellCard />}
        <CodingTestBar conversationId={activeChatId} show={isCodingChat} />
        <LiveProgressPanel runKey={activeChatId} phaseAlone={!!chat.activeModelInfo?.isRemote} />
        <ComposerReplyControl chatId={activeChatId} generating={isGeneratingHere(chat) || isStreaming} />
        <ReplyEta remote={!!chat.activeModelInfo?.isRemote} />
        {!chat.activeModelInfo?.isRemote && <SlowReplyHint />}
        <AttachStep index={[3, 15]} fill>
          <ChatInput
            key={composerKey}
            starterText={pickStarter(scope.starter, tryAskText)}
            starterNonce={tryAsk?.nonce}
            onSend={composerSend}
            onStop={chat.handleStop}
            disabled={!chat.hasActiveModel}
            isGenerating={isGeneratingHere(chat)}
            supportsVision={chat.supportsVision}
            visionNeedsRepair={chat.visionNeedsRepair}
            onBringBackVision={bringBackVision}
            conversationId={chat.activeConversationId}
            privateChat={!!chat.activeConversation?.isPrivate}
            imageModelLoaded={chat.imageModelLoaded}
            onOpenSettings={() => chat.setShowSettingsPanel(true)}
            queueCount={chat.queueCount}
            queuedTexts={chat.queuedTexts}
            onClearQueue={chat.clearQueueHere}
            placeholder={composerPlaceholder(!!chat.activeConversation?.isPrivate, isCodingChat, {
              hasModel: chat.hasActiveModel,
              isModelLoading: chat.isModelLoading,
              supportsVision: chat.supportsVision,
              imageOnly: chat.imageModelLoaded && !chat.hasTextModel,
              isAgent: isAgentChat,
            })}
            onToolsPress={() => tabNav.navigate('Tools', { conversationId: chat.activeConversationId ?? undefined })}
            enabledToolCount={enabledToolCount}
            supportsToolCalling={chat.toolsReachable}
            supportsThinking={chat.supportsThinking}
            onRepairVision={handleRepairVision}
            isRemote={chat.activeModelInfo.isRemote}
            activeSpotlight={chatSpotlight === 12 ? chatSpotlight : null}
            onImagePress={chat.handleImagePress}
          />
        </AttachStep>
      </View>
    </>
  );
};

const hiddenStyle = StyleSheet.create({
  hidden: { opacity: 0 },
});

const staticStyles = StyleSheet.create({
  messageList: { flex: 1, minHeight: 0 },
  composer: { flexShrink: 0 },
  h1: { minWidth: 48, minHeight: 48, alignItems: 'center' as const, justifyContent: 'center' as const, paddingHorizontal: 10 },
  h2: { fontSize: FONT_SIZE.small },
});

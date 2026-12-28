import { describeToolCall, describeToolResult } from '../../services/progress/toolLines';
import { CitationChips } from '../CitationChips';
import { LessonChips } from '../LessonChips';
import { sourcesFromSearch, type CheckedCitation } from '../../study/citations';
import { quoteForAsk, useQuoteDraft } from '../../utils/quoteDraft';
import { WhyAnswerSheet } from '../WhyAnswerSheet';

import { sourcesBefore, citedNumbers, markSources } from '../../study/replySources';
import React, { useMemo, useState } from 'react';
import { Alert, View, Text, TouchableOpacity, Clipboard, StyleSheet } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import { useTheme, useThemedStyles } from '../../theme';
import { useUiModeStore, useAccordionExpanded, useAppStore, useChatStore } from '../../stores';
import { useAgentStore } from '../../stores/agentStore';
import { senderLabelFor } from '../../chats/messageGroups';
import { callHook, HOOKS } from '../../bootstrap/hookRegistry';
import Icon from 'react-native-vector-icons/Feather';
import { CustomAlert, showAlert, hideAlert, AlertState, initialAlertState } from '../CustomAlert';
import { AnimatedEntry } from '../AnimatedEntry';
import { triggerHaptic } from '../../services/haptics';
import { createStyles } from './styles';
import { useWideLayout } from '../../hooks/useWideLayout';
import { MessageAttachments } from './components/MessageAttachments';
import { MessageContent } from './components/MessageContent';
import { GenerationMeta } from './components/GenerationMeta';
import { explainDelay } from '../../atlasTools/delayNote';
import { ToolsSentCollapsible } from './components/ToolsSentCollapsible';
import { MessageOverlays } from './components/MessageOverlays';
import { MarkdownText } from '../MarkdownText';
import { formatTime, formatDuration, buildMessageData } from './utils';
import { ThinkingBlock } from './components/ThinkingBlock';
import type { ChatMessageProps } from './types';
import type { Message } from '../../types';
import { applyMessageLook, messageTime } from '../../theme/messageLooks';
import { usePins } from '../../pins/store';
import { slidesFromReply } from '../../presentations/replySlides';
import { useStepProgress } from '../../workflows/stepProgress';
import { StepProgressList } from '../../workflows/StepProgressList';
import { requestCompose } from '../../services/compose/composeRequest';
import { NumberRecheckNotice } from './NumberRecheckNotice';
import { useReplyFeedback } from '../../services/replyFeedback';
import { ResumeResultCard } from '../../resume/ResumeResultCard';
import { RESUME_TOOL_IDS } from '../../resume/resumeTools';
import { RoleStatusCard } from '../../roles/RoleStatusCard';
import { ROLE_TOOL_IDS } from '../../roles/roleTools';
import { SPACING } from '../../constants';
import { ShellyArt, type ShellyVariant } from '../../assistant/ShellyArt';
import { copyInFormat } from '../../chatTools/conversationUtilities';
import { useMessageBookmarks } from '../../chatTools/bookmarkStore';

/** The "Ask a stronger model" action shows only when a computer or cloud model is set up. */
const hasRemoteServer = (): boolean => { try { return require('../../stores').useRemoteServerStore.getState().servers.length > 0; } catch { return false; } };

function getToolIcon(toolName?: string): string {
  switch (toolName) {
    case 'web_search': return 'globe';
    case 'calculator': return 'hash';
    case 'get_current_datetime': return 'clock';
    case 'get_device_info': return 'smartphone';
    case 'work_in_steps': return 'list';
    case 'ask_specialist': return 'users';
    default: return 'tool';
  }
}

function getToolLabel(toolName?: string, content?: string): string {
  switch (toolName) {
    case 'web_search': {
      const queryMatch = content ? /^No results found for "([^"]+)"/.exec(content) : null;
      if (queryMatch) return `Searched: "${queryMatch[1]}" (no results)`;
      return 'Web search result';
    }
    case 'calculator': return content || 'Calculated';
    case 'get_current_datetime': return 'Retrieved date/time';
    case 'get_device_info': return 'Retrieved device info';
    case 'work_in_steps': { const n = content ? /^Done in (\d+) steps/.exec(content)?.[1] : null; return n ? `Did the job in ${n} steps` : 'Big job in steps'; }
    case 'ask_specialist': { const who = content ? /^Asked ([^.\n]+)\./.exec(content)?.[1] : null; return who ? `Asked ${who}` : 'Asked another agent'; }
    default: {
      if (!toolName) return 'Tool result';
      // A plain line for how the call went, such as "Ran the tests" or "Could not finish reading a.ts" with the reason.
      const failed = /^Tool "[^"]+" failed \([a-z-]+\): ([\s\S]*?)\. It returned no data/.exec(content ?? '');
      const empty = /^Tool "[^"]+" ran but returned no content/.test(content ?? '');
      const line = describeToolResult(toolName, {}, failed ? { status: 'error', error: failed[1], content: '' } : { status: empty ? 'empty' : 'ok', content: content ?? '' });
      return line.why ? `${line.text}. ${line.why}` : line.text;
    }
  }
}


type ToolResultBubbleProps = {
  /** Stable identity for persisting expanded state across the streaming→finalized
   *  remount (not the message id, which changes on finalize). */
  stableKey: string;
  toolIcon: string;
  toolLabel: string;
  toolName: string;
  durationLabel: string;
  content: string;
  hasDetails: boolean;
  styles: ReturnType<typeof createStyles>;
  colors: any;
};

const ToolResultBubbleInner: React.FC<ToolResultBubbleProps> = ({
  stableKey, toolIcon, toolLabel, toolName, durationLabel, content, hasDetails, styles, colors,
}) => {
  const [expanded, toggle] = useAccordionExpanded(`tool-result:${stableKey}`);
  return (
    <View testID="tool-message" style={styles.systemInfoContainer}>
      <TouchableOpacity
        style={styles.toolStatusRow}
        onPress={hasDetails ? toggle : undefined}
        activeOpacity={hasDetails ? 0.6 : 1}
        disabled={!hasDetails}
      >
        <Icon name={toolIcon} size={13} color={colors.textMuted} />
        <Text style={styles.toolStatusText} numberOfLines={expanded ? undefined : 2} testID={`tool-result-label-${toolName || 'unknown'}`}>
          {toolLabel}{durationLabel}
        </Text>
        {hasDetails && (
          <Icon
            name={expanded ? 'chevron-up' : 'chevron-down'}
            size={12}
            color={colors.textMuted}
          />
        )}
      </TouchableOpacity>
      {hasDetails && (toolName === 'web_search') && <CitationChips cites={sourcesFromSearch(content)} />}
      {expanded && hasDetails && (
        <View style={styles.toolDetailContainer}>
          <MarkdownText dimmed>{content}</MarkdownText>
        </View>
      )}
    </View>
  );
};

/**
 * Memoized so token churn on a streaming sibling (which re-renders the chat subtree
 * every token) does not re-render this row and reset its TouchableOpacity press target
 * mid-gesture — the tap-during-streaming drop in bug #37. Props are stable for a
 * finalized tool-result message; the expanded flag lives in accordionStore so a real
 * toggle still re-renders it.
 */
const ToolResultBubble = React.memo(ToolResultBubbleInner);

/** Renders the routed-tools collapsible for a finished assistant message, or nothing. */
const RoutedToolsRow: React.FC<{ message: Message; isUser: boolean; isStreaming?: boolean; styles: any; colors: any }> = ({ message, isUser, isStreaming, styles, colors }) => {
  const names = message.generationMeta?.routedToolNames;
  if (isUser || isStreaming || !names?.length) return null;
  // This row only renders on a finalized assistant message (isStreaming is false),
  // so message.id is already the real, stable id here.
  return <ToolsSentCollapsible names={names} stableKey={message.id} styles={styles} colors={colors} />;
};

const ToolResultMessage: React.FC<{ message: Message; styles: any; colors: any; showGenerationDetails: boolean }> = ({ message, styles, colors, showGenerationDetails }) => {
  const toolIcon = getToolIcon(message.toolName);
  const toolLabel = getToolLabel(message.toolName, message.content);
  const durationLabel = showGenerationDetails && message.generationTimeMs != null ? ` (${message.generationTimeMs}ms)` : '';
  const hasDetails = !!(message.content && message.content.length > 0 && !message.content.startsWith('No results'));
  // Prefer toolCallId (carried on every tool-result message and stable across the
  // streaming→finalized remount); fall back to the message id.
  const stableKey = message.toolCallId || message.id;
  return <ToolResultBubble stableKey={stableKey} toolIcon={toolIcon} toolLabel={toolLabel} toolName={message.toolName || 'unknown'} durationLabel={durationLabel} content={message.content} hasDetails={hasDetails} styles={styles} colors={colors} />;
};

/** The steps of a big job, live, under the call that is doing them. */
const LiveSteps: React.FC = () => {
  const { active, items } = useStepProgress();
  return active && items.length ? <StepProgressList items={items} testID="chat-step-progress" /> : null;
};

/** The call as a plain line ("Searching the web for ..."); a tool with no line of its own shows its name and arguments. */
function plainCall(name: string, rawArgs: string, preview: string): string {
  let args: Record<string, unknown> = {};
  try { args = JSON.parse(rawArgs) ?? {}; } catch { /* the preview below is used */ }
  const line = describeToolCall(name, args);
  return line.startsWith('Using ') && preview ? `${line}: ${preview.slice(0, 80)}` : line;
}

const ToolCallMessage: React.FC<{ message: Message; styles: any; colors: any }> = ({ message, styles, colors }) => (
  <View testID="tool-call-message" style={styles.systemInfoContainer}>
    {message.toolCalls?.map((tc, i) => {
      let argsPreview = '';
      try { argsPreview = Object.values(JSON.parse(tc.arguments)).join(', '); } catch { argsPreview = tc.arguments; }
      return (
        <View key={`${tc.id || i}`}>
          <View style={styles.toolStatusRow}>
            <Icon name={getToolIcon(tc.name)} size={13} color={colors.primary} />
            <Text style={[styles.toolStatusText, { color: colors.primary }]} numberOfLines={1}>
              {plainCall(tc.name, tc.arguments, argsPreview)}
            </Text>
          </View>
          {tc.name === 'work_in_steps' && <LiveSteps />}
          {RESUME_TOOL_IDS.has(tc.name) && <ResumeResultCard />}
          {ROLE_TOOL_IDS.has(tc.name) && <RoleStatusCard />}
        </View>
      );
    })}
  </View>
);

const SystemInfoMessage: React.FC<{
  content: string; styles: ReturnType<typeof createStyles>;
  alertState: AlertState; onCloseAlert: () => void;
}> = ({ content, styles, alertState, onCloseAlert }) => (
  <>
    <View testID="system-info-message" style={styles.systemInfoContainer}>
      <Text style={styles.systemInfoText}>{content}</Text>
    </View>
    <CustomAlert
      visible={alertState.visible} title={alertState.title}
      message={alertState.message} buttons={alertState.buttons}
      onClose={onCloseAlert}
    />
  </>
);

type MetaRowProps = {
  message: Message;
  styles: ReturnType<typeof createStyles>;
  isStreaming?: boolean;
  showActions: boolean;
  showGenerationDetails: boolean;
  onMenuOpen: () => void;
  metaExtra?: React.ReactNode;
};

/** Row under one message: generation time when details are on, the speak control, and ONE overflow menu button. The sender and time live in the group header, once per group. */
const MessageMetaRow: React.FC<MetaRowProps> = ({ message, styles, isStreaming, showActions, showGenerationDetails, onMenuOpen, metaExtra }) => {
  const generationTime = showGenerationDetails && message.generationTimeMs != null && message.role === 'assistant';
  if (!generationTime && !metaExtra && !(showActions && !isStreaming)) return null;
  return (
    <View style={styles.metaRow}>
      {generationTime && (
        <Text style={styles.generationTime}>{formatDuration(message.generationTimeMs!)}</Text>
      )}
      {metaExtra}
      {showActions && !isStreaming && (
        <TouchableOpacity
          style={styles.actionHint}
          onPress={onMenuOpen}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Message actions"
          testID={`message-actions-${message.id}`}
        >
          <Text style={styles.actionHintText}>•••</Text>
        </TouchableOpacity>
      )}
    </View>
  );
};

const ToolCallWithThinking: React.FC<{
  message: Message; showThinking: boolean; onToggle: () => void; styles: any; colors: any;
}> = ({ message, showThinking, onToggle, styles, colors }) => {
  // Use buildMessageData (the single source that honors message.reasoningContent from the
  // separate reasoning channel AND inline <think> in content) so a tool-call message keeps
  // its pre-tool-call thinking block. Reading only parseThinkingContent(content) missed the
  // reasoningContent case → the first round of thinking vanished when the tool fired (OD14).
  const tc = (message.content || message.reasoningContent)
    ? buildMessageData(message).parsedContent
    : null;
  const hasText = !!tc?.response?.trim();
  // Left-aligned + bubble-width, matching a NORMAL assistant reply — a tool-call reply is an
  // assistant message, so its thinking box + pre-text + tool cards must line up with every other
  // AI message. (Previously used systemInfoContainer — centered, full-bleed — so the pre-tool-call
  // thinking box lost its left alignment and ran full width in both text and voice mode.)
  return (
    <View style={[styles.container, styles.assistantContainer]}>
      <View style={styles.toolCallReplyContent}>
        {!!tc?.thinking && (
          <View style={styles.thinkingBlockWrapper}>
            <ThinkingBlock parsedContent={tc} showThinking={showThinking} onToggle={onToggle} styles={styles} />
          </View>
        )}
        {hasText && (
          <View testID="tool-call-pre-text" style={styles.toolCallPreText}>
            <MarkdownText>{tc!.response}</MarkdownText>
          </View>
        )}
        <ToolCallMessage message={message} styles={styles} colors={colors} />
      </View>
    </View>
  );
};

// The rendered message bubble (attachments + content + tool row + meta). Split out of
// ChatMessage so its per-section conditionals don't inflate ChatMessage's complexity.
interface MessageBubbleProps {
  message: Message;
  styles: ReturnType<typeof createStyles>;
  colors: ReturnType<typeof useTheme>['colors'];
  isUser: boolean;
  isStreaming?: boolean;
  hasAttachments: boolean;
  bubbleStyle: StyleProp<ViewStyle>;
  parsedContent: ReturnType<typeof buildMessageData>['parsedContent'];
  showThinking: boolean;
  showActions: boolean;
  showGenerationDetails: boolean;
  metaExtra?: React.ReactNode;
  onImagePress?: (uri: string) => void;
  onToggleThinking: () => void;
  onLongPress: () => void;
  onMenuOpen: () => void;
  /** Clean chat layout: smaller gaps between messages. */
  clean?: boolean;
  /** A name shown above the message (Discord style). */
  label?: string;
  /** Learned lessons the reply was written with, shown as a small note under it. */
  lessonsUsed?: string[];
  /** Numbered sources the reply cites, listed under it. */
  sources?: CheckedCitation[];
  /** The message's time, shown inside the bubble in a messaging-app look. */
  time?: string;
  timeStyle?: object;
  /** First message of a same-sender group: the sender and time render once here. */
  groupStart: boolean;
  /** Last message of a same-sender group. */
  groupEnd: boolean;
  /** Sender shown in the group header (You or the assistant's name). */
  senderLabel: string;
  /** Show the group header above the bubble (default chat layouts). */
  showGroupHeader: boolean;
  /** Hide the time while the reply is still arriving. */
  showGroupTime: boolean;
}

/** The bubble's styles: Clean = plain-text replies and a rounded bubble for your own message; Bubbles = every message boxed. */
function bubbleStyleFor(o: { styles: any; isUser: boolean; clean: boolean; isWide: boolean; hasAttachments: boolean }) {
  const { styles, isUser, clean, isWide, hasAttachments } = o;
  const base = [styles.bubble, isUser ? styles.userBubble : styles.assistantBubble];
  const width = isWide ? { maxWidth: isUser ? '70%' as const : '92%' as const } : undefined;
  if (clean) return [...base, isUser ? styles.cleanUserBubble : styles.cleanAssistantBubble, isUser ? width : undefined, hasAttachments ? styles.bubbleWithAttachments : undefined];
  return [...base, width, hasAttachments ? styles.bubbleWithAttachments : undefined];
}

const MessageBubble: React.FC<MessageBubbleProps> = ({
  message, styles, colors, isUser, isStreaming, hasAttachments, bubbleStyle,
  parsedContent, showThinking, showActions, showGenerationDetails, metaExtra,
  onImagePress, onToggleThinking, onLongPress, onMenuOpen, clean, label, lessonsUsed, sources, time, timeStyle,
  groupStart, groupEnd, senderLabel, showGroupHeader, showGroupTime,
}) => (
  <TouchableOpacity
    testID={isUser ? 'user-message' : 'assistant-message'}
    style={[
      styles.container,
      clean ? styles.cleanContainer : undefined,
      groupStart ? styles.groupStart : undefined,
      groupEnd ? styles.groupEnd : undefined,
      isUser ? styles.userContainer : styles.assistantContainer,
    ]}
    activeOpacity={0.8}
    onLongPress={onLongPress}
    delayLongPress={300}
  >
    {showGroupHeader && (
      <View style={styles.groupHeader} testID={`message-group-header-${message.id}`}>
        <Text style={styles.groupSender} testID="message-sender">{senderLabel}</Text>
        {showGroupTime && <>
          <Text style={styles.groupDot}>·</Text>
          <Text style={styles.groupTime} testID="message-time">{formatTime(message.timestamp)}</Text>
        </>}
      </View>
    )}
    <View style={bubbleStyle}>
      {!!label && <Text style={styles.lookLabel}>{label}</Text>}
      {hasAttachments && (
        <MessageAttachments
          attachments={message.attachments!}
          isUser={isUser}
          styles={styles}
          colors={colors}
          onImagePress={onImagePress}
        />
      )}

      <MessageContent
        isUser={isUser}
        isThinking={message.isThinking}
        content={message.content}
        isStreaming={isStreaming}
        parsedContent={parsedContent}
        showThinking={showThinking}
        onToggleThinking={onToggleThinking}
        styles={styles}
      />
      {!!time && <Text style={timeStyle} testID="look-time">{time}</Text>}
    </View>

    <RoutedToolsRow message={message} isUser={isUser} isStreaming={isStreaming} styles={styles} colors={colors} />

    {!isUser && !isStreaming && message.generationMeta?.truncated && (
      <View testID="message-cutoff-indicator" style={styles.toolStatusRow}>
        <Icon name="alert-triangle" size={12} color={colors.textMuted} />
        <Text style={styles.toolStatusText}>Reply cut off at the token limit. Retry to continue.</Text>
      </View>
    )}

    {!!sources?.length && <CitationChips cites={sources} testID="reply-sources" />}
    {!isUser && !isStreaming && !!message.generationMeta?.sourceAudit && <Text style={styles.generationMetaText} testID="source-audit">{message.generationMeta.sourceAudit}</Text>}

    {!!lessonsUsed?.length && <LessonChips names={lessonsUsed} />}

    <MessageMetaRow
      message={message}
      styles={styles}
      isStreaming={isStreaming}
      showActions={showActions}
      showGenerationDetails={showGenerationDetails}
      onMenuOpen={onMenuOpen}
      metaExtra={metaExtra}
    />

    {showGenerationDetails && !isUser && !!explainDelay(message.generationMeta) && (
      <Text style={styles.generationMetaText} testID="delay-note">{explainDelay(message.generationMeta)}</Text>
    )}
    {showGenerationDetails && !isUser && message.generationMeta && (
      <GenerationMeta generationMeta={message.generationMeta} styles={styles} />
    )}
  </TouchableOpacity>
);

/** A small Shelly pose beside the first reply of a group; the reply itself already says who is speaking. */
const ReplyAvatar: React.FC<{ variant: ShellyVariant; showArt?: boolean; children: React.ReactNode }> = ({ variant, showArt = true, children }) => (
  <View style={replyStyles.row}>
    <View style={replyStyles.avatar}>
      {showArt ? <ShellyArt size={22} variant={variant} testID="shelly-reply-art" decorative /> : null}
    </View>
    <View style={replyStyles.body}>{children}</View>
  </View>
);

const replyStyles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', paddingLeft: SPACING.xs },
  avatar: { width: 22, marginTop: 12, marginRight: SPACING.xs },
  body: { flex: 1, minWidth: 0 },
});

export const ChatMessage: React.FC<ChatMessageProps> = ({
  message,
  conversationId,
  isStreaming,
  onImagePress,
  onCopy,
  onRetry,
  onContinue,
  onRetryAnotherModel,
  onRewind,
  onEdit,
  onCheckAnswer,
  onCheckSources,
  onDelete,
  onBranch,
  onCompareBranch,
  onSaveToProject,
  onGenerateImage,
  showActions = true,
  canGenerateImage = false,
  canSpeak: canSpeakProp = false,
  onSpeak: onSpeakProp,
  showGenerationDetails = false,
  animateEntry = false,
  metaExtra,
  shellyVariant = 'mascot',
  groupStart = true,
  groupEnd = true,
}) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const ttsCanSpeak = callHook<boolean>(HOOKS.audioCanSpeak) ?? false;
  const interfaceMode = useUiModeStore((s) => s.interfaceMode);
  const [showActionMenu, setShowActionMenu] = useState(false);
  const [showSelectText, setShowSelectText] = useState(false);
  const [showThinking, setShowThinking] = useState(!!isStreaming);
  const [alertState, setAlertState] = useState<AlertState>(initialAlertState);
  const [showWhy, setShowWhy] = useState(false);

  const { displayContent, parsedContent: rawParsed } = buildMessageData(message);
  // Source numbers: a reply that cites a search result as [1] shows a small raised 1 and lists the sources under it.
  const sources = useMemo(() => {
    if (message.role !== 'assistant' || !/\[\d{1,2}\]/.test(rawParsed.response ?? '')) return [];
    const chat = useChatStore.getState();
    // Use this message's own chat, not whichever chat happens to be open elsewhere on screen.
    const chatId = conversationId ?? chat.activeConversationId;
    const msgs = chat.conversations.find((c: { id: string }) => c.id === chatId)?.messages ?? [];
    const searched = sourcesBefore(msgs as any, message.id);
    if (searched.length) return searched;
    // No web search led to this reply: the numbers refer to the project-document excerpts it was written from.
    return (message.generationMeta?.sources ?? []).map((s) => ({ title: s.title, quote: s.quote, file: s.file, verified: true, ignored: s.ignored }));
  }, [conversationId, message.id, message.role, rawParsed.response, message.generationMeta?.sources]);
  const cited = citedNumbers(rawParsed.response ?? '', sources.length).length > 0;
  const parsedContent = cited ? { ...rawParsed, response: markSources(rawParsed.response ?? '', sources.length) } : rawParsed;

  const isUser = message.role === 'user';
  const hasAttachments = Boolean(message.attachments?.length);
  const agentId = useChatStore((s) => (conversationId ? s.conversations.find((c) => c.id === conversationId)?.agentId ?? null : null));
  const assistantName = useAgentStore((s) => (agentId ? s.getAgent(agentId)?.name : undefined));
  const senderLabel = senderLabelFor(message.role, assistantName);
  // Tablet/unfolded column: shorter user bubbles, more room for long answers and code.
  const { isWide } = useWideLayout();
  const layout = useAppStore((s) => s.settings.appearance?.chatLayout ?? 'clean');
  const showLessons = useAppStore((s) => s.settings.showLessonsUsed !== false);
  const clean = layout === 'clean';
  const { look, lookStyles, timeStyle } = applyMessageLook({ layout, isUser, background: colors.background, styles });
  const bubbleStyle = look ? [...bubbleStyleFor({ styles, isUser, clean: false, isWide, hasAttachments }), look.bubble] : bubbleStyleFor({ styles, isUser, clean, isWide, hasAttachments });

  const handleCopy = () => {
    Clipboard.setString(displayContent);
    triggerHaptic('notificationSuccess');
    onCopy?.(displayContent);
    setShowActionMenu(false);
    setAlertState(showAlert('Copied', 'Message copied to clipboard'));
  };
  const handleCopyFormat = (format: 'plain' | 'html') => {
    Clipboard.setString(copyInFormat(displayContent, format));
    triggerHaptic('selection');
    setShowActionMenu(false);
    setAlertState(showAlert('Copied', format === 'plain' ? 'Message copied as plain text' : 'Message copied as HTML'));
  };

  const handleRetry = () => {
    onRetry?.(message);
    setShowActionMenu(false);
  };
  const handleContinue = () => {
    onContinue?.(message);
    setShowActionMenu(false);
  };
  const handleRetryAnotherModel = () => {
    onRetryAnotherModel?.(message);
    setShowActionMenu(false);
  };

  const handleDelete = () => {
    setShowActionMenu(false);
    onDelete?.(message);
  };
  const pinned = usePins((st) => st.pins.some((p) => p.id === message.id));
  const bookmarkConversationId = conversationId ?? useChatStore.getState().activeConversationId ?? '';
  const bookmarked = useMessageBookmarks((st) => st.bookmarks.some((b) => b.conversationId === bookmarkConversationId && b.messageId === message.id));
  const handleBookmark = () => {
    const added = useMessageBookmarks.getState().toggle({ conversationId: bookmarkConversationId, messageId: message.id, label: displayContent.slice(0, 80), at: Date.now() });
    setShowActionMenu(false);
    setAlertState(showAlert(added ? 'Bookmarked' : 'Bookmark removed', added ? 'Find it in the bookmarks list.' : 'The bookmark was removed.'));
  };
  const handlePin = () => {
    setShowActionMenu(false);
    if (pinned) { usePins.getState().remove(message.id); return; }
    const chat = useChatStore.getState();
    const conversation = chat.conversations.find((c: { id: string }) => c.id === chat.activeConversationId);
    try {
      usePins.getState().add({ id: message.id, text: displayContent, role: message.role, conversationId: conversation?.id ?? null, conversationTitle: conversation?.title ?? 'Chat' });
      triggerHaptic('notificationSuccess');
    } catch (error) { Alert.alert('Cannot pin reply', (error as Error).message); }
  };
  const handleAsk = () => {
    setShowActionMenu(false);
    const chat = useChatStore.getState();
    const conversation = chat.conversations.find(c => c.id === chat.activeConversationId);
    if (conversation?.messages.some(m => m.id === message.id)) useQuoteDraft.getState().set(quoteForAsk(displayContent), conversation.id);
  };
  const handleStronger = () => {
    setShowActionMenu(false);
    const chatId = useChatStore.getState().activeConversationId;
    if (!chatId) return;
    setAlertState(showAlert('Asking a stronger model', 'The answer is added to this chat when it arrives.'));
    require('../../quick/strongerModel').askStronger(chatId, message.id).catch((e: unknown) => setAlertState(showAlert('Could not ask', e instanceof Error ? e.message : String(e))));
  };
  const handleWhy = () => {
    setShowActionMenu(false);
    setShowWhy(true);
  };
  const handleSources = () => {
    setShowActionMenu(false);
    setTimeout(() => onCheckSources?.(message), 350);
  };
  const handleCheck = () => {
    setShowActionMenu(false);
    setTimeout(() => onCheckAnswer?.(message), 350); // let the menu finish closing
  };

  const handleSlides = () => {
    setShowActionMenu(false);
    const chat = useChatStore.getState();
    const title = chat.conversations.find((c: { id: string }) => c.id === chat.activeConversationId)?.title;
    const made = slidesFromReply(displayContent, title);
    // Loaded when used: screens that mock the navigation library do not need it.
    require('../../utils/navigationRef').navigationRef.navigate('Presentations', { slides: made.slides, name: made.name });
  };

  const handleBranch = () => { setShowActionMenu(false); onBranch?.(message); };
  const handleCompareBranch = () => { setShowActionMenu(false); onCompareBranch?.(); };

  const handleArtifact = () => {
    setShowActionMenu(false);
    const chat = useChatStore.getState().getActiveConversation();
    if (!chat || !chat.messages.some(m => m.id === message.id && m.content === message.content)) return;
    try {
      const id = require('../../artifacts/store').useArtifacts.getState().create({
        title: (chat.title || 'Atlantis reply').trim().slice(0, 100), format: 'markdown', text: displayContent,
        source: { conversationId: chat.id, messageId: message.id },
      });
      Alert.alert('Saved to artifacts', 'A separate local copy is saved. Open Artifacts from Workspace or Search to edit and export it.');
      return id;
    } catch (error) { Alert.alert('Cannot save artifact', (error as Error).message); }
  };
  const handleSaveToProject = () => {
    setShowActionMenu(false);
    onSaveToProject?.(message);
  };

  /** Edit opens the full-screen editor with this message's text. Done sends it again (your message) or only keeps it (a reply). */
  const handleEdit = async () => {
    setShowActionMenu(false);
    const result = await requestCompose({ title: 'Edit message', initial: message.content, offerSaveOnly: isUser });
    if (!result) return;
    const resend = isUser && result.resend;
    if (result.text === message.content) return;
    if (resend) onEdit?.(message, result.text); else onEdit?.(message, result.text, { resend: false });
  };

  const handleSelectText = () => {
    setShowActionMenu(false);
    // Let the action sheet finish closing before opening the select-text sheet.
    setTimeout(() => setShowSelectText(true), 350);
  };

  const handleLongPress = () => {
    if (!showActions || isStreaming) return;
    triggerHaptic('impactMedium');
    setShowActionMenu(true);
  };

  const handleGenerateImage = () => {
    const source = isUser ? message.content : parsedContent.response;
    onGenerateImage?.(source.trim().slice(0, 500));
    setShowActionMenu(false);
  };

  const canSpeak = !isUser && !isStreaming && (canSpeakProp || ttsCanSpeak);

  const handleSpeak = () => {
    setShowActionMenu(false);
    if (onSpeakProp) {
      onSpeakProp();
      return;
    }
    callHook(HOOKS.audioSpeak, displayContent, message.id);
  };

  if (message.isSystemInfo) {
    return <SystemInfoMessage content={displayContent} styles={styles}
      alertState={alertState} onCloseAlert={() => setAlertState(hideAlert())} />;
  }
  if (message.role === 'tool') return <ToolResultMessage message={message} styles={styles} colors={colors} showGenerationDetails={showGenerationDetails} />;
  if (message.role === 'assistant' && message.toolCalls?.length) {
    return <ToolCallWithThinking message={message} showThinking={showThinking}
      onToggle={() => setShowThinking(!showThinking)} styles={styles} colors={colors} />;
  }
  const bubble = (
    <MessageBubble
      clean={clean}
      label={look?.label && groupStart ? `${look.label} · ${messageTime(message.timestamp)}` : undefined}
      lessonsUsed={!isUser && showLessons ? message.generationMeta?.lessonsUsed : undefined}
      sources={cited ? sources : undefined}
      time={look && !look.label && groupStart ? messageTime(message.timestamp) : undefined}
      timeStyle={timeStyle}
      groupStart={groupStart}
      groupEnd={groupEnd}
      senderLabel={senderLabel}
      showGroupHeader={!look && groupStart}
      showGroupTime={!isStreaming && !message.isThinking}
      message={message}
      styles={lookStyles}
      colors={colors}
      isUser={isUser}
      isStreaming={isStreaming}
      hasAttachments={hasAttachments}
      bubbleStyle={bubbleStyle}
      parsedContent={parsedContent}
      showThinking={showThinking}
      showActions={showActions}
      showGenerationDetails={showGenerationDetails}
      metaExtra={metaExtra}
      onImagePress={onImagePress}
      onToggleThinking={() => setShowThinking(!showThinking)}
      onLongPress={handleLongPress}
      onMenuOpen={() => setShowActionMenu(true)}
    />
  );
  const messageBody = isUser ? bubble : <ReplyAvatar variant={shellyVariant} showArt={groupStart}>{bubble}</ReplyAvatar>;

  return (
    <>
      {animateEntry ? <AnimatedEntry index={0}>{messageBody}</AnimatedEntry> : messageBody}
      {!isUser && !isStreaming ? <NumberRecheckNotice text={displayContent} /> : null}

      <MessageOverlays
        styles={styles}
        showActionMenu={showActionMenu}
        showSelectText={showSelectText}
        isUser={isUser}
        canEdit={!!onEdit}
        canRetry={!!onRetry}
        canContinue={!!onContinue && !isStreaming && !isUser && !!displayContent.trim()}
        canRewind={!!onRewind}
        canFeedback={!isUser && !isStreaming && !message.isSystemInfo}
        canDelete={!!onDelete && !isStreaming}
        canSaveToProject={!!onSaveToProject && !isUser && !isStreaming}
        canGenerateImage={canGenerateImage && !!onGenerateImage}
        canSpeak={canSpeak}
        showSelectTextAction={interfaceMode === 'chat'}
        displayContent={displayContent}
        alertState={alertState}
        onCloseActionMenu={() => setShowActionMenu(false)}
        onCloseSelectText={() => setShowSelectText(false)}
        onCopy={handleCopy}
        onEdit={handleEdit}
        onRetry={handleRetry}
        onContinue={handleContinue}
        onRetryAnotherModel={!isUser && !isStreaming && onRetryAnotherModel ? handleRetryAnotherModel : undefined}
        onRewind={() => { setShowActionMenu(false); onRewind?.(message); }}
        onFeedback={(kind) => {
          setShowActionMenu(false);
          const id = useReplyFeedback.getState().submit({ kind, messageId: message.id, reply: displayContent, conversationId: conversationId ?? '' });
          Alert.alert(id ? 'Saved for review' : 'Not saved', id ? 'Nothing changes until you approve it in Approvals.' : 'Reply feedback is saved only from a regular personal chat.');
        }}
        onDelete={handleDelete}
        onSaveToProject={handleSaveToProject}
        extras={{ pinned, onPin: handlePin, bookmarked, onBookmark: handleBookmark, onCopyPlain: () => handleCopyFormat('plain'), onCopyHtml: () => handleCopyFormat('html'), onSlides: isStreaming ? undefined : handleSlides, onCheck: isStreaming || !onCheckAnswer ? undefined : handleCheck, onSources: isStreaming || !onCheckSources ? undefined : handleSources, onWhy: isStreaming ? undefined : handleWhy, onAsk: isStreaming ? undefined : handleAsk, onBranch: onBranch ? handleBranch : undefined, onCompareBranch: onCompareBranch ? handleCompareBranch : undefined, onArtifact: !isUser && !isStreaming && message.role === 'assistant' ? handleArtifact : undefined, onStronger: !isUser && !isStreaming && hasRemoteServer() ? handleStronger : undefined }}
        onGenerateImage={handleGenerateImage}
        onSpeak={handleSpeak}
        onSelectText={handleSelectText}
        onCloseAlert={() => setAlertState(hideAlert())}
      />
      {!isUser && <WhyAnswerSheet visible={showWhy} onClose={() => setShowWhy(false)} meta={message.generationMeta} sources={sources} />}
    </>
  );
};

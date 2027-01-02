import { SPACING, TYPOGRAPHY } from '../../constants';
import { agentModeOffered } from '../../platform/agentScope';
import React from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Image,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AttachStep } from 'react-native-spotlight-tour';
import { ModelSelectorModal } from '../../components';
import { AnimatedEntry } from '../../components/AnimatedEntry';
import { TryAsks } from '../../windowsHost/TryAsks';
import { createStyles } from './styles';

export { ImageViewerModal } from './ChatImageViewerModal';
import { useTheme } from '../../theme';
import { useSlot, SLOTS } from '../../bootstrap/slotRegistry';
import { usePhone } from '../../phone/usePhone';
import { PhoneActionSheet, type PhoneAction } from '../../phone/PhoneActionSheet';
import { useAgentStore } from '../../stores/agentStore';
import { currentTarget } from '../../platform/featureSupport';
import { ShellyArt, shellyVariantFor, type ShellyVariant } from '../../assistant/ShellyArt';
import { shellyActivityClick } from '../../theme/polish';
import { useCharacterDirector } from '../../characters';
import { agentModeShort } from '../../assistant/agentModeCopy';
import { codingModeBannerNote } from '../../coding/codingModeCopy';
import { CODING_STARTERS, codingRunsHere } from '../../coding/codingStarters';
import { projectType } from '../../projects/projectTypes';

type StylesType = ReturnType<typeof createStyles>;
type ColorsType = ReturnType<typeof useTheme>['colors'];

/** Follows late voice registration so the call button appears without reopening chat. */
const HeaderVoiceAction: React.FC<{ styles: StylesType }> = ({ styles }) => {
  const ModeToggle = useSlot(SLOTS.chatInputModeToggle);
  return ModeToggle ? <View style={styles.modeToggleWrap}><ModeToggle /></View> : null;
};

export const NoModelScreen: React.FC<{
  styles: StylesType;
  colors: ColorsType;
  navigation: any;
  hasAvailableModels: boolean;
  showModelSelector: boolean;
  setShowModelSelector: (v: boolean) => void;
  onSelectModel: (model: any) => void;
  onUnloadModel: () => void;
  isModelLoading: boolean;
}> = ({ styles, colors, navigation, hasAvailableModels, showModelSelector, setShowModelSelector, onSelectModel, onUnloadModel, isModelLoading }) => (
  <SafeAreaView style={styles.container} edges={['top']}>
    <View style={styles.header}>
      <View style={styles.headerRow}>
        {currentTarget() !== 'windows' && (
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" style={styles.backButton} onPress={() => navigation.goBack()}>
            <Icon name="arrow-left" size={20} color={colors.text} />
          </TouchableOpacity>
        )}
        <View style={styles.headerLeft}>
          <Text style={styles.headerTitle} accessibilityRole="header">New Chat</Text>
        </View>
        <View style={styles.headerActions} />
      </View>
    </View>
    <View style={styles.noModelContainer}>
      {isModelLoading ? (
        // A model was selected and is loading in the background. activeModelId stays
        // null until the native load finishes, so this empty state would otherwise
        // remain with no feedback — the user thinks nothing happened. Show a loading
        // indicator instead of the "Select Model" prompt.
        <>
          <ActivityIndicator size="large" color={colors.primary} testID="no-model-loading-indicator" accessibilityLabel="Loading model" />
          <Text style={[styles.noModelTitle, styles.noModelLoadingTitle]}>Loading Model</Text>
          <Text style={styles.noModelText}>Getting your model ready. This can take a moment.</Text>
        </>
      ) : (
        <>
          <View style={styles.noModelIconContainer}>
            <Icon name="cpu" size={32} color={colors.textMuted} />
          </View>
          <Text style={styles.noModelTitle}>No Model Selected</Text>
          <Text style={styles.noModelText}>
            {hasAvailableModels
              ? 'Select a text or image model to get started.'
              : 'Download a text or image model from the Models tab to get started.'}
          </Text>
          {hasAvailableModels ? (
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Select model" style={styles.selectModelButton} onPress={() => setShowModelSelector(true)} testID="no-model-select">
              <Text style={styles.selectModelButtonText}>Select Model</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Open Models" style={styles.selectModelButton} onPress={() => navigation.navigate('ModelsTab', { initialTab: 'text' })} testID="no-model-open-models">
              <Text style={styles.selectModelButtonText}>Open Models</Text>
            </TouchableOpacity>
          )}
        </>
      )}
    </View>
    <ModelSelectorModal
      visible={showModelSelector}
      onClose={() => setShowModelSelector(false)}
      onSelectModel={onSelectModel}
      onUnloadModel={onUnloadModel}
      isLoading={isModelLoading}
    />
  </SafeAreaView>
);

const bannerStyles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, borderRadius: SPACING.sm, marginTop: SPACING.xs },
  compact: { minHeight: 40, paddingVertical: SPACING.xs },
  grow: { flex: 1 },
  incognito: { paddingVertical: SPACING.sm + 2 },
  agent: { borderWidth: 1 },
  title: { ...TYPOGRAPHY.h3 },
  note: { ...TYPOGRAPHY.meta, flexShrink: 1 },
});

/** A band under the header of an incognito chat that stays on screen: what it is, that nothing is kept, and (for a remote model) that the provider still sees the messages. */
const IncognitoBanner: React.FC<{ colors: ColorsType; isRemote?: boolean }> = ({ colors, isRemote }) => (
  <View
    testID="incognito-banner" accessible accessibilityRole="text"
    accessibilityLabel={`Incognito mode. Not saved on this device.${isRemote ? ' Your messages are still sent to the remote model provider.' : ''}`}
    style={[bannerStyles.row, bannerStyles.incognito, { backgroundColor: colors.primary }]}
  >
    <Icon name="eye-off" size={18} color={colors.background} />
    <View style={bannerStyles.grow}>
      <Text style={[bannerStyles.title, { color: colors.background }]}>Incognito mode · not saved</Text>
      <Text style={[bannerStyles.note, { color: colors.background }]} numberOfLines={isRemote ? 2 : undefined}>
        {isRemote ? 'Gone when you close it. Remote model still receives your messages.' : 'Nothing from this chat is saved. It is gone when you close it.'}
      </Text>
    </View>
  </View>
);

/** One compact line under the header when agent mode is on: the short scope, and a tap opens chat settings. The full explanation lives in the "What can this agent do?" sheet. */
const AgentModeBanner: React.FC<{ colors: ColorsType; onPress?: () => void }> = ({ colors, onPress }) => (
  <TouchableOpacity
    testID="agent-mode-banner" accessibilityRole="button" onPress={onPress}
    accessibilityLabel={`Agent mode is on. Shelly can use ${agentModeShort()}. Open chat settings to turn it off.`}
    style={[bannerStyles.row, bannerStyles.agent, bannerStyles.compact, { borderColor: colors.primary }]}
  >
    <ShellyArt size={20} variant="desk" decorative testID="agent-mode-shelly-art" />
    <Text style={[bannerStyles.title, bannerStyles.grow, { color: colors.primary }]} numberOfLines={1}>
      {`Agent mode · ${agentModeShort()}`}
    </Text>
    <Icon name="chevron-right" size={16} color={colors.primary} />
  </TouchableOpacity>
);

/** A band under the header of a coding chat: the Coder plans, writes, tests and fixes code (the note follows the platform). */
const CodingModeBanner: React.FC<{ colors: ColorsType }> = ({ colors }) => (
  <View
    testID="coding-mode-banner" accessible accessibilityRole="text"
    accessibilityLabel={`Coding mode. ${codingModeBannerNote()}`}
    style={[bannerStyles.row, bannerStyles.agent, { borderColor: colors.border }]}
  >
    <ShellyArt size={24} variant="coding" decorative testID="coding-mode-shelly-art" />
    <View style={bannerStyles.grow}>
      <Text style={[bannerStyles.title, { color: colors.text }]}>Coding mode</Text>
      <Text style={[bannerStyles.note, { color: colors.textSecondary }]} numberOfLines={1}>{codingModeBannerNote()}</Text>
    </View>
  </View>
);

/** A small icon beside the chat title: eye-off for a private chat, code for a coding chat, nothing for a normal one. */
function ChatKindIcon({ conversation, styles, colors }: { conversation?: { isPrivate?: boolean; kind?: string; agentId?: string | null } | null; styles: any; colors: any }) {
  if (conversation?.isPrivate) return <Icon name="eye-off" size={13} color={colors.textMuted} style={styles.headerKindIcon} accessibilityLabel="Private chat, not saved" testID="private-chat-indicator" />;
  if (conversation?.kind === 'agent') return <Icon name="cpu" size={13} color={colors.primary} style={styles.headerKindIcon} accessibilityLabel="Agent mode chat" testID="agent-chat-indicator" />;
  if (conversation?.kind === 'coding' || conversation?.agentId === 'coder') return <Icon name="code" size={13} color={colors.textMuted} style={styles.headerKindIcon} accessibilityLabel="Coding chat" testID="coding-chat-indicator" />;
  return null;
}

/** The model's state beside its name in the chat header: loading, remote, loaded, paused, or not loaded. */
const ModelRuntimeIcon: React.FC<{ state?: string; isRemote?: boolean; styles: StylesType; colors: ColorsType }> = ({ state, isRemote, styles, colors }) => {
  if (state === 'loading') return <ActivityIndicator size="small" color={colors.primary} style={styles.remoteIcon} />;
  if (isRemote || state === 'remote') return <Icon name="cloud" size={12} color={colors.primary} style={styles.remoteIcon} />;
  if (state === 'loaded') return <Icon name="check-circle" size={12} color={colors.success ?? colors.primary} style={styles.remoteIcon} />;
  if (state === 'evicted') return <Icon name="pause-circle" size={12} color={colors.textMuted} style={styles.remoteIcon} />;
  return <Icon name="layers" size={12} color={colors.textSecondary} style={styles.remoteIcon} />;
};

/** The chat header's row of buttons on a wide window: find, options, the call, and chat settings. */
const WideHeaderActions: React.FC<{
  styles: StylesType; colors: ColorsType; activeConversation: any; onOpenChatOptions?: () => void; onOpenSearch?: () => void;
  setShowSettingsPanel: (v: boolean) => void; researchMode?: boolean; onToggleAgentMode?: () => void; onOpenLongTasks?: () => void;
  visualNovelChat?: boolean; onToggleVisualNovelChat?: () => void;
}> = ({ styles, colors, activeConversation, onOpenChatOptions, onOpenSearch, setShowSettingsPanel, researchMode, onToggleAgentMode, onOpenLongTasks, visualNovelChat, onToggleVisualNovelChat }) => (
  <>
        {onToggleVisualNovelChat && (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={visualNovelChat ? 'Visual novel chat, on' : 'Visual novel chat, off'}
            accessibilityState={{ selected: !!visualNovelChat }}
            testID="chat-visual-novel-toggle"
            style={[styles.iconButton, visualNovelChat && styles.iconButtonActive]}
            onPress={onToggleVisualNovelChat}
          >
            <Icon name="book-open" size={19} color={visualNovelChat ? colors.primary : colors.textSecondary} />
          </TouchableOpacity>
        )}
        {onOpenLongTasks && (
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Long tasks" testID="chat-long-tasks" style={styles.iconButton} onPress={onOpenLongTasks}>
            <Icon name="briefcase" size={18} color={colors.textSecondary} />
          </TouchableOpacity>
        )}
        {activeConversation && onToggleAgentMode && (
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={activeConversation.agentMode ? 'Agent mode, on' : 'Agent mode, off'}
            accessibilityState={{ selected: !!activeConversation.agentMode }} testID="chat-agent-mode-toggle"
            style={[styles.iconButton, activeConversation.agentMode && styles.iconButtonActive]} onPress={onToggleAgentMode}>
            <Icon name="cpu" size={19} color={activeConversation.agentMode ? colors.primary : colors.textSecondary} />
          </TouchableOpacity>
        )}
        {onOpenSearch && (
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Find in this chat" testID="chat-search-open" style={styles.iconButton} onPress={onOpenSearch}>
            <Icon name="search" size={19} color={colors.textSecondary} />
          </TouchableOpacity>
        )}
        {activeConversation && !activeConversation.isPrivate && onOpenChatOptions && (
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Chat options and privacy" testID="chat-more-options"
            style={styles.iconButton} onPress={onOpenChatOptions}>
            <Icon name={activeConversation.pinVerifier ? 'lock' : 'more-horizontal'} size={19} color={colors.textSecondary} />
          </TouchableOpacity>
        )}
        <HeaderVoiceAction styles={styles} />
        <AttachStep index={16}>
          <TouchableOpacity style={styles.iconButton} onPress={() => setShowSettingsPanel(true)}
            accessibilityRole="button"
            accessibilityLabel={researchMode ? 'Chat settings, Deep Research enabled' : 'Chat settings'}
            testID="chat-settings-icon">
            <Icon name="settings" size={18} color={researchMode ? colors.primary : colors.textSecondary} />
          </TouchableOpacity>
        </AttachStep>
  </>
);

/* eslint-disable complexity -- the header shows wide and phone actions, banners and the chat kind icon in one place */
export const ChatHeader: React.FC<{
  styles: StylesType;
  colors: ColorsType;
  activeConversation: any;
  activeProject: any;
  navigation: any;
  onOpenModels: () => void;
  onOpenChatOptions?: () => void;
  onOpenSearch?: () => void;
  setShowSettingsPanel: (v: boolean) => void;
  researchMode?: boolean;
  setShowProjectSelector: (v: boolean) => void;
  isRemote?: boolean;
  modelRuntimeLabel?: string;
  modelRuntimeState?: 'none' | 'selected' | 'loading' | 'loaded' | 'evicted' | 'remote';
  /** Turns agent mode on or off for this chat. */
  onToggleAgentMode?: () => void;
  /** Opens the Long tasks sheet (always available, in every mode). */
  onOpenLongTasks?: () => void;
  /** Shows ordinary chat with a visual-novel stage and guide portrait. */
  visualNovelChat?: boolean;
  onToggleVisualNovelChat?: () => void;
}> = ({ styles, colors, activeConversation, navigation, onOpenModels, onOpenChatOptions, onOpenSearch, setShowSettingsPanel, researchMode, isRemote, modelRuntimeLabel, modelRuntimeState, onToggleAgentMode, onOpenLongTasks, visualNovelChat, onToggleVisualNovelChat }) => {
  // A phone keeps one control on the right: the actions go in a bottom sheet, and the agent answering is named with the model.
  const phone = usePhone();
  const agentName = useAgentStore((st) => st.getAgent(activeConversation?.agentId ?? st.activeAgentId)?.name);
  const coderChat = activeConversation?.kind === 'coding' || activeConversation?.agentId === 'coder';
  const shellyVariant = shellyVariantFor({ isCoding: coderChat, research: researchMode, agentId: activeConversation?.agentId });
  // Shelly reacts to real work: reading, writing, coding, waiting, completed or failed (S2-04).
  const character = useCharacterDirector(activeConversation?.id);
  const shellyActivity = shellyActivityClick({
    label: character.state ? `Shelly: ${character.state}` : undefined,
    status: activeConversation?.agentMode ? 'running' : 'idle',
    conversationId: activeConversation?.id,
  });
  const showOptions = !!(activeConversation && !activeConversation.isPrivate && onOpenChatOptions);
  const phoneActions: PhoneAction[] = [
    ...(onOpenSearch ? [{ id: 'search', label: 'Find in this chat', icon: 'search', onPress: onOpenSearch }] : []),
    ...(showOptions ? [{ id: 'options', label: 'Chat options and privacy', icon: activeConversation.pinVerifier ? 'lock' : 'shield', hint: 'Rename, move, lock, share or delete', onPress: onOpenChatOptions! }] : []),
    ...(onOpenLongTasks ? [{ id: 'long-tasks', label: 'Long tasks', icon: 'briefcase', hint: 'Write a book, run a long job, or open overnight plans', onPress: onOpenLongTasks }] : []),
    ...(onToggleVisualNovelChat ? [{ id: 'visual-novel', label: 'Visual novel chat', icon: 'book-open', active: !!visualNovelChat, hint: visualNovelChat ? 'On: chat shows a guide portrait and dialogue box' : 'Show chat with a guide portrait and dialogue box', onPress: onToggleVisualNovelChat }] : []),
    ...(activeConversation && onToggleAgentMode ? [{ id: 'agent-mode', label: 'Agent mode', icon: 'cpu', active: !!activeConversation.agentMode, hint: activeConversation.agentMode ? `On: Shelly uses ${agentModeShort()} and long jobs` : `Let Shelly use ${agentModeShort()} from start to finish`, onPress: onToggleAgentMode }] : []),
    { id: 'settings', label: 'Chat settings', icon: 'settings', active: researchMode, hint: researchMode ? 'Deep Research is on' : 'Agent, project, tools and answer style', onPress: () => setShowSettingsPanel(true) },
  ];
  return (
  <View style={styles.header}>
    <View style={styles.headerRow}>
      {currentTarget() !== 'windows' && (
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" style={styles.backButton} onPress={() => navigation.goBack()}>
          <Icon name="arrow-left" size={20} color={colors.text} />
        </TouchableOpacity>
      )}
      <View style={styles.headerLeft}>
        <View style={styles.headerSubtitleRow}>
          <TouchableOpacity testID="shelly-activity" accessibilityRole="button" accessibilityLabel={shellyActivity.label}
            accessibilityState={{ disabled: !shellyActivity.route }}
            disabled={!shellyActivity.route} hitSlop={10}
            onPress={() => { if (shellyActivity.route === 'Chat') navigation.navigate('Chat', { conversationId: shellyActivity.conversationId }); }}>
            <ShellyArt size={28} variant={shellyVariant} state={character.state} testID="shelly-header-art" />
          </TouchableOpacity>
          <ChatKindIcon conversation={activeConversation} styles={styles} colors={colors} />
          <Text style={styles.headerTitle} numberOfLines={1} accessibilityRole="header">
            {activeConversation?.isPrivate ? 'Incognito chat' : activeConversation?.title || 'New Chat'}
          </Text>
        </View>
        <View style={styles.headerSubtitleRow}>
          <TouchableOpacity style={styles.modelSelector} onPress={onOpenModels} testID="model-selector" accessibilityRole="button" accessibilityLabel="Choose model" hitSlop={{ top: 14, bottom: 14, left: 4, right: 4 }}>
            <ModelRuntimeIcon state={modelRuntimeState} isRemote={isRemote} styles={styles} colors={colors} />
            <Text style={styles.headerSubtitle} numberOfLines={1} testID="model-loaded-indicator">
              {phone && agentName ? `${agentName} · ${modelRuntimeLabel || 'Models'}` : modelRuntimeLabel || 'Models'}
            </Text>
            <Text style={styles.modelSelectorArrow}>▼</Text>
          </TouchableOpacity>
          {/* Project and agent selection live in Chat Settings to keep the model visible. */}
        </View>
      </View>
      <View style={styles.headerActions} testID="chat-header-actions">
        {phone ? (
          <>
            <HeaderVoiceAction styles={styles} />
            <AttachStep index={16}>
              <PhoneActionSheet title="Chat" label={researchMode ? 'Chat actions, Deep Research enabled' : 'Chat actions'} testID="chat-phone-actions" actions={phoneActions} />
            </AttachStep>
          </>
        ) : (
          <WideHeaderActions styles={styles} colors={colors} activeConversation={activeConversation} onOpenChatOptions={onOpenChatOptions}
            onOpenSearch={onOpenSearch} setShowSettingsPanel={setShowSettingsPanel} researchMode={researchMode}
            onToggleAgentMode={onToggleAgentMode} onOpenLongTasks={onOpenLongTasks}
            visualNovelChat={visualNovelChat} onToggleVisualNovelChat={onToggleVisualNovelChat} />
        )}
      </View>
    </View>
    {activeConversation?.isPrivate && <IncognitoBanner colors={colors} isRemote={isRemote || modelRuntimeState === 'remote'} />}
    {coderChat && !activeConversation?.isPrivate && <CodingModeBanner colors={colors} />}
    {activeConversation?.agentMode && agentModeOffered() && <AgentModeBanner colors={colors} onPress={() => setShowSettingsPanel(true)} />}
  </View>
  );
};
/* eslint-enable complexity */

/** Example tasks for an empty Agent mode chat: a tap puts the words in the message box to edit or send; nothing is sent by itself. */
export const AGENT_TRY_ASKS = [
  'Open example.com and click Learn more',
  'Search the web and sum up the top results',
  'Make a step-by-step plan for a small task and do the first step',
];

export const EmptyChat: React.FC<{
  styles: StylesType;
  colors: ColorsType;
  activeModel: any;
  activeModelName?: string;
  activeProject: any;
  setShowProjectSelector: (v: boolean) => void;
  isRemote?: boolean;
  variant?: ShellyVariant;
  isAgent?: boolean;
  /** A coding chat offers example jobs and says what code can run on this device. */
  isCoding?: boolean;
  onTryAsk?: (ask: string) => void;
  /** Compact agent intro rows (project/folder, help, permissions, saved run) shown in place of the plain project hint. */
  agentIntro?: React.ReactNode;
}> = ({ styles, colors, activeModel, activeModelName, activeProject, setShowProjectSelector, isRemote, variant = 'mascot', isAgent = false, isCoding = false, onTryAsk, agentIntro }) => (
  <View style={styles.emptyChat}>
    <AnimatedEntry index={0} staggerMs={60}>
      <View style={styles.emptyChatIconContainer}>
        <ShellyArt size={76} variant={variant} />
      </View>
    </AnimatedEntry>
    <AnimatedEntry index={1} staggerMs={60}>
      <Text style={styles.emptyChatTitle} accessibilityRole="header">{isAgent ? 'What should Shelly do?' : 'Start a Conversation'}</Text>
    </AnimatedEntry>
    <AnimatedEntry index={2} staggerMs={60}>
      <Text style={styles.emptyChatShelly}>{isAgent ? 'Agent mode is on. Give Shelly a task.' : "Hi, I'm Shelly, your assistant."}</Text>
    </AnimatedEntry>
    <AnimatedEntry index={2} staggerMs={60}>
      <Text style={styles.emptyChatText}>
        {isAgent
          ? `Give Shelly a task. It asks before it changes anything. Model: ${activeModelName || activeModel?.name || 'Unknown'}.`
          : `Type a message below to begin chatting with ${activeModelName || activeModel?.name || 'Unknown'}.`}
      </Text>
    </AnimatedEntry>
    {isAgent && onTryAsk && (
      <View style={styles.tryAskRow} testID="agent-try-asks">
        {AGENT_TRY_ASKS.map((ask) => (
          <TouchableOpacity key={ask} style={styles.tryAskChip} accessibilityRole="button" accessibilityLabel={ask} testID={`agent-try-ask-${ask}`} onPress={() => onTryAsk(ask)}>
            <Text style={styles.tryAskText}>{ask}</Text>
          </TouchableOpacity>
        ))}
      </View>
    )}
    {isCoding && onTryAsk && (
      <View style={styles.tryAskRow} testID="coding-starters">
        {CODING_STARTERS.map((ask) => (
          <TouchableOpacity key={ask} style={styles.tryAskChip} accessibilityRole="button" accessibilityLabel={ask} testID={`coding-starter-${ask}`} onPress={() => onTryAsk(ask)}>
            <Text style={styles.tryAskText}>{ask}</Text>
          </TouchableOpacity>
        ))}
      </View>
    )}
    {isCoding && <Text style={styles.privacyText} testID="coding-runs-here">{codingRunsHere()}</Text>}
    {agentIntro ? agentIntro : (
      <AnimatedEntry index={3} staggerMs={60}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Choose project, now ${activeProject?.name || 'Default'}`} style={styles.projectHint} onPress={() => setShowProjectSelector(true)}>
          <View style={styles.projectHintIcon}>
            <Icon name={activeProject ? projectType(activeProject.kind).icon : 'folder'} size={15} color={colors.primary} testID="empty-chat-project-icon" />
          </View>
          <Text style={styles.projectHintText}>
            Project: {activeProject?.name || 'Default'} - tap to change
          </Text>
        </TouchableOpacity>
      </AnimatedEntry>
    )}
    <AnimatedEntry index={4} staggerMs={60}>
      <Text style={styles.privacyText}>
        {isRemote
          ? 'This conversation uses a remote model. Your messages will be sent to the remote server.'
          : 'This chat runs on this device. Messages leave the device only if you use a remote model or an online tool.'}
      </Text>
    </AnimatedEntry>
    <TryAsks />
  </View>
);

export const ImageProgressIndicator: React.FC<{
  styles: StylesType;
  colors: ColorsType;
  imagePreviewPath: string | null | undefined;
  imageGenerationStatus: string | null | undefined;
  imageGenerationProgress: { step: number; totalSteps: number } | null | undefined;
  onStop: () => void;
}> = ({ styles, colors, imagePreviewPath, imageGenerationStatus, imageGenerationProgress, onStop }) => {
  const step = imageGenerationProgress?.step ?? 0;
  const total = imageGenerationProgress?.totalSteps ?? 0;
  const percent = total > 0 ? Math.max(0, Math.min(100, (step / total) * 100)) : 0;
  return (
  <View style={styles.imageProgressContainer}>
    <View style={styles.imageProgressCard}>
      <View style={styles.imageProgressRow}>
        {imagePreviewPath && (
          <Image source={{ uri: imagePreviewPath }} style={styles.imagePreview} resizeMode="cover" accessibilityLabel="Generated image preview" accessibilityRole="image" />
        )}
        <View style={styles.imageProgressContent}>
          <View style={styles.imageProgressHeader}>
            {/* The placeholder image glyph is only meaningful BEFORE the live preview renders.
                Once the preview thumbnail is up (Refining Image), drop it - it just overlapped
                the real image (device 2026-07-16). */}
            {!imagePreviewPath && (
              <View style={styles.imageProgressIconContainer} testID="image-progress-placeholder-icon">
                <Icon name="image" size={18} color={colors.primary} />
              </View>
            )}
            <View style={styles.imageProgressInfo}>
              <Text style={styles.imageProgressTitle}>
                {imagePreviewPath ? 'Refining Image' : 'Generating Image'}
              </Text>
              {imageGenerationStatus && (
                <Text style={styles.imageProgressStatus}>{imageGenerationStatus}</Text>
              )}
            </View>
            {imageGenerationProgress && (
              <Text style={styles.imageProgressSteps}>
                {imageGenerationProgress.step}/{imageGenerationProgress.totalSteps}
              </Text>
            )}
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Stop making the image" style={styles.imageStopButton} onPress={onStop}>
              <Icon name="x" size={16} color={colors.error} />
            </TouchableOpacity>
          </View>
          {imageGenerationProgress && (
            <View style={styles.imageProgressBarContainer}>
              <View style={styles.imageProgressBar} accessible accessibilityRole="progressbar"
                accessibilityLabel="Image progress"
                accessibilityValue={{ min: 0, max: total, now: Math.max(0, Math.min(total, step)), text: total > 0 ? `${step} of ${total} steps` : undefined }}>
                <View
                  style={[
                    styles.imageProgressFill,
                    { width: `${percent}%` },
                  ]}
                />
              </View>
            </View>
          )}
        </View>
      </View>
    </View>
  </View>
  );
};

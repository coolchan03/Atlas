import { logIgnored } from '../utils/logIgnored';
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { matchChats } from '../chats/chatSearch';
import { hasChatFilters } from '../chats/chatFilters';
import { useChatListFilters } from '../chats/useChatListFilters';
import { ChatSearchFilters } from '../chats/ChatSearchFilters';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { useWideLayout } from '../hooks/useWideLayout';
import { View, Text, FlatList, TouchableOpacity, Platform, TextInput, StyleSheet } from 'react-native';
import { unlockChat, onProtectedChatsRelocked } from '../stores/encryptedChatStorage';
import { useChatOptions } from '../components/ChatOptions';
import { useChatPrefs, useVaultSession, visibleConversations } from '../atlasTools/chatPrefs';
import { formatWait, pinWaitRemaining, recordPinFailure, recordPinSuccess } from '../services/pinThrottle';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { useNavigation, CompositeNavigationProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import Icon from 'react-native-vector-icons/Feather';
import { AttachStep, useSpotlightTour } from 'react-native-spotlight-tour';
import { IMAGE_NEW_CHAT_STEP_INDEX, IMAGE_DRAW_STEP_INDEX } from '../components/onboarding/spotlightConfig';
import { setPendingSpotlight } from '../components/onboarding/spotlightState';
import { ChatsTopBar } from './ChatsTopBar';
import { FloatingAddButton } from '../components/FloatingAddButton';
import { ModelSelectorModal } from '../components';
import { CustomAlert, hideAlert, AlertState, initialAlertState } from '../components/CustomAlert';
import { AnimatedListItem } from '../components/AnimatedListItem';
import { useFocusTrigger } from '../hooks/useFocusTrigger';
import { useTheme, useThemedStyles } from '../theme';
import { createStyles } from './ChatsListScreen.styles';
import { SPACING, TYPOGRAPHY } from '../constants';
import { startCodingChat } from '../chats/startCodingChat';
import { ChatsVaultModal } from '../chats/ChatsVaultModal';
import { ContextMenu } from '../windowsHost/ContextMenu';
import { ChatsSplitFrame, PaneRoute, useSplitLayout } from './ChatsSplitPane';
import { ChatsEmptyState } from './ChatsEmptyState';
import { closeBeside, useWorkspace } from '../tablet/workspaceStore';

import { useChatStore, useProjectStore, useAppStore } from '../stores';
import { archiveVisibleFolder } from '../chats/archiveFolder';
import { projectType } from '../projects/projectTypes';
import { projectIconName } from '../projects/projectIcons';
import { useChatSelection } from '../chats/useChatSelection';
import { ChatBulkBar } from '../chats/ChatBulkBar';
import { useAgentStore } from '../stores/agentStore';
import { useActiveTextModel } from '../hooks/useActiveTextModel';
import { activeModelService, llmService, remoteServerManager } from '../services';
import { loadModelWithOverride } from '../services/loadModelWithOverride';
import { Conversation } from '../types';
import Swipeable from 'react-native-gesture-handler/Swipeable';
import { ChatSwipeActions } from '../chats/ChatSwipeActions';
import { buildChatListRows, type ChatListRow } from './chatListGrouping';
import { chatListHeadings } from '../chats/dayLabels';
import { useChatDrafts } from '../chats/draftStore';
import { decideDraftRecovery } from '../chats/draftRecovery';
import { RootStackParamList, MainTabParamList } from '../navigation/types';
import { DuplicateChatsBanner } from '../chats/DuplicateChatsBanner';
import { formatChatDate } from '../utils/formatChatDate';
import { SIZES } from '../design/tokens';
import { useShellNav } from '../design/useShellNav';
type NavigationProp = CompositeNavigationProp<
  BottomTabNavigationProp<MainTabParamList, 'ChatsTab'>,
  NativeStackNavigationProp<RootStackParamList>
>;

/** How long typing must pause before the chat list is searched. */
const SEARCH_PAUSE_MS = 180;

/** The title, preview and project badge of one chat row, with a code icon when it is a coding chat. */
function ChatRowContent({ item, nested, project, styles, colors }: { item: Conversation; nested: boolean; project?: { name: string } | null; styles: any; colors: any }) {
  const lastMessage = item.messages[item.messages.length - 1];
  // Words typed and not sent show in the list, so a half-written message is found again.
  // Only a draft that opening the chat would still bring back.
  const draft = useChatDrafts((s) => {
    const text = s.drafts[item.id];
    const found = text ? { chatId: item.id, text, savedAt: s.savedAt[item.id] ?? Date.now() } : null;
    const decision = decideDraftRecovery(found, item.id, Date.now());
    return decision.action === 'restore' ? decision.text : '';
  });
  return (
    <View style={styles.chatContent}>
      <View style={styles.chatHeader}>
        <View style={staticStyles.titleRow}>
          {item.kind === 'agent' && !item.pinVerifier ? <Icon name="cpu" size={14} color={colors.primary} testID="agent-badge" /> : null}
          {(item.kind === 'coding' || item.agentId === 'coder') && !item.pinVerifier ? <Icon name="code" size={14} color={colors.textMuted} testID="coding-badge" /> : null}
          <Text style={[styles.chatTitle, staticStyles.titleText]} numberOfLines={1}>
            {item.pinVerifier ? 'Locked conversation' : item.title}
          </Text>
          {item.isPrivate ? (
            <View style={[styles.incognitoBadge, { backgroundColor: colors.primary }]} testID="incognito-row-badge">
              <Icon name="eye-off" size={11} color={colors.background} />
              <Text style={[styles.incognitoBadgeText, { color: colors.background }]}>Incognito</Text>
            </View>
          ) : null}
        </View>
        <Text style={styles.chatDate}>{formatChatDate(item.updatedAt)}</Text>
      </View>
      {item.isPrivate ? <Text style={styles.chatPreview} testID="incognito-row-note">Incognito · not saved</Text> : item.pinVerifier ? <Text style={styles.chatPreview}>PIN required</Text> : draft.trim() ? (
        <Text style={[styles.chatPreview, { color: colors.primary }]} numberOfLines={1} testID="chat-row-draft">{`Draft: ${draft.trim()}`}</Text>
      ) : lastMessage && (
        <Text style={styles.chatPreview} numberOfLines={1}>
          {lastMessage.role === 'user' ? 'You: ' : ''}{lastMessage.content}
        </Text>
      )}
      {project && !nested && (
        <View style={styles.projectBadge}>
          <Text style={styles.projectBadgeText}>{project.name}</Text>
        </View>
      )}
    </View>
  );
}

/** One project folder row in the chat list: a tap opens the project window, the chevron shows its chats, and a long press picks it for bulk actions. */
function ProjectFolderRow({ row, open, selecting, picked, showingArchived, styles, colors, onPress, onToggle, onLongPress, onArchive }: {
  row: Extract<ChatListRow, { kind: 'folder' }>; open: boolean; selecting: boolean; picked: boolean; showingArchived: boolean;
  styles: any; colors: any; onPress: () => void; onToggle: () => void; onLongPress: () => void; onArchive: () => void;
}) {
  const project = useProjectStore((s) => s.projects.find((p) => p.id === row.projectId));
  const icon = row.locked ? 'lock' : (project ? projectIconName(project) : null) ?? projectType(row.projectKind).icon;
  return (
    <View style={[styles.chatItem, { gap: SPACING.sm, borderWidth: BORDER, borderColor: colors.border }]}>
      <TouchableOpacity testID={`project-chat-folder-${row.projectId}`} style={staticStyles.folderMain}
        accessibilityRole="button" accessibilityLabel={row.locked ? 'Locked project' : `${row.name}, ${row.count} ${row.count === 1 ? 'chat' : 'chats'}. Open project`}
        accessibilityHint={row.locked ? undefined : 'Press and hold to select'}
        accessibilityState={selecting ? { selected: picked } : undefined}
        onPress={onPress} onLongPress={onLongPress}>
        <Icon name={icon} size={21} color={colors.primary} testID={`project-chat-folder-icon-${row.projectId}`} />
        <View style={staticStyles.h1}>
          <Text style={styles.chatTitle} numberOfLines={1}>{row.name}</Text>
          {!row.locked && <Text style={styles.chatPreview}>{row.count} {row.count === 1 ? 'chat' : 'chats'}</Text>}
        </View>
        {row.pinned && <Icon name="star" size={15} color={colors.primary} />}
      </TouchableOpacity>
      {!row.locked && !showingArchived && !selecting && (
        <TouchableOpacity onPress={onArchive} accessibilityRole="button" accessibilityLabel={`Archive ${row.name}`} testID={`project-chat-folder-archive-${row.projectId}`} style={staticStyles.h4} hitSlop={8}>
          <Icon name="archive" size={17} color={colors.textMuted} />
        </TouchableOpacity>
      )}
      {row.locked ? null : selecting
        ? <Icon name={picked ? 'check-circle' : 'circle'} size={18} color={picked ? colors.primary : colors.textMuted} testID={`project-chat-folder-check-${row.projectId}`} />
        : (
          <TouchableOpacity onPress={onToggle} accessibilityRole="button" accessibilityLabel={`${open ? 'Hide' : 'Show'} chats in ${row.name}`}
            accessibilityState={{ expanded: open }}
            testID={`project-chat-folder-expand-${row.projectId}`} style={staticStyles.h4} hitSlop={8}>
            <Icon name={open ? 'chevron-down' : 'chevron-right'} size={18} color={colors.textMuted} />
          </TouchableOpacity>
        )}
    </View>
  );
}

/** Phone: the tab's top bar already keeps clear of the status bar, so the screen adds no top inset of its own. */
const chatsTopEdges = (kind: string): Edge[] => (kind === 'phone' ? [] : ['top']);

export const ChatsListScreen: React.FC = () => {
  const navigation = useNavigation<NavigationProp>();
  const focusTrigger = useFocusTrigger();
  const { colors } = useTheme();
  const wide = useWideLayout();
  const styles = useThemedStyles(createStyles);
  const conversations = useChatStore(s => s.conversations);
  const { setActiveConversation } = useChatStore.getState();
  const [showArchived, setShowArchived] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchText, setSearchText] = useState('');
  const chatOptions = useChatOptions();
  const hideLocked = useChatPrefs(s => s.hideLockedChats);
  const vaultOpen = useVaultSession(s => s.open);
  const setVaultOpen = useVaultSession(s => s.setOpen);
  const [vaultPrompt, setVaultPrompt] = useState(false);
  const [vaultPin, setVaultPin] = useState('');
  const [vaultError, setVaultError] = useState('');
  const [vaultBusy, setVaultBusy] = useState(false);
  useEffect(() => onProtectedChatsRelocked(() => setVaultOpen(false)), [setVaultOpen]);
  // Chats still titled by the start of their first message get a real name when the list is opened (only while the AI is free).
  useEffect(() => { try { void require('../services/autoChatTitle').nameChatsInBackground(); } catch (skippedError) { /* naming is optional */ logIgnored('ChatsListScreen.tsx line 69')(skippedError); } }, [focusTrigger]);
  const closeVault = () => { if (vaultBusy) return; setVaultPrompt(false); setVaultError(''); };
  /** Opens the hidden vault: unlocks every locked chat that uses this PIN. */
  const openVault = async () => {
    if (vaultBusy || vaultPin.length < 4) return;
    setVaultBusy(true);
    try {
      const wait = await pinWaitRemaining('chat');
      if (wait > 0) { setVaultError(`Too many wrong PINs. Try again in ${formatWait(wait)}.`); return; }
      let opened = 0;
      for (const chat of useChatStore.getState().conversations.filter(c => c.pinVerifier)) {
        try { await unlockChat(chat.id, vaultPin); opened++; } catch (skippedError) { /* other PIN */ logIgnored('ChatsListScreen.tsx line 76')(skippedError); }
      }
      setVaultPin('');
      if (!opened) {
        // Same answer for "no chats" and "wrong PIN", so the vault cannot be probed.
        const next = await recordPinFailure('chat');
        setVaultError(next > 0 ? `Nothing opened. Wait ${formatWait(next)}.` : 'Nothing opened with that PIN.');
        return;
      }
      await recordPinSuccess('chat');
      setVaultError(''); setVaultPrompt(false); setVaultOpen(true);
    } finally {
      setVaultBusy(false);
    }
  };
  const { projects, getProject } = useProjectStore();
  const [expandedProjectIds, setExpandedProjectIds] = useState<string[]>([]);
  // Folders the user closed while searching (search opens matching folders by itself).
  const [searchCollapsedIds, setSearchCollapsedIds] = useState<string[]>([]);
  const activeImageModelId = useAppStore(s => s.activeImageModelId);
  const onboardingChecklist = useAppStore(s => s.onboardingChecklist);
  const shownSpotlights = useAppStore(s => s.shownSpotlights);
  const { markSpotlightShown } = useAppStore.getState();
  const { modelId: activeTextModelId } = useActiveTextModel();
  const [alertState, setAlertState] = useState<AlertState>(initialAlertState);
  const [showModelSelector, setShowModelSelector] = useState(false);
  const [isModelLoading, setIsModelLoading] = useState(false);
  const [pendingPrivateChat, setPendingPrivateChat] = useState(false);
  const { goTo } = useSpotlightTour();

  // Reactive: image model loaded → spotlight "New Chat" button (step 14)
  useEffect(() => {
    if (
      activeImageModelId &&
      !shownSpotlights.imageNewChat &&
      !onboardingChecklist.triedImageGen
    ) {
      markSpotlightShown('imageNewChat');
      // Queue step 15 so ChatScreen picks it up when "New Chat" is tapped
      setPendingSpotlight(IMAGE_DRAW_STEP_INDEX);
      setTimeout(() => goTo(IMAGE_NEW_CHAT_STEP_INDEX), 800);
    }
  }, [activeImageModelId, shownSpotlights, onboardingChecklist.triedImageGen, markSpotlightShown, goTo]);

  const hasModels = !!activeTextModelId || !!activeImageModelId;

  // On wide screens the chat opens in the pane beside the list; on phones it opens full screen as before.
  const split = useSplitLayout();
  // On a phone the tab's own top bar already keeps clear of the status bar; a second top inset here was the empty band under it.
  const shell = useShellNav();
  const topEdges = chatsTopEdges(shell.kind);
  // The open chat is kept in the workspace store, so folding, rotating or resizing never loses it.
  const pane = useWorkspace((s) => s.chat);
  const setPane = useWorkspace((s) => s.setChat);
  const closePane = useCallback(() => { setPane(null); closeBeside('chats'); }, [setPane]);

  const openChat = (route: PaneRoute) => {
    if (split) setPane(route);
    else navigation.navigate('Chat', route);
  };

  // Project chats are grouped into expandable folders; no duplicate top-level rows.
  const sortedConversations = useMemo(() => visibleConversations(conversations, hideLocked, vaultOpen)
    .filter(c => !!c.isArchived === showArchived), [conversations, hideLocked, vaultOpen, showArchived]);
  const { selecting, picked, pickedProjects, count, togglePick, togglePickProject, startSelecting, startSelectingProject, stopSelecting, runBulk } = useChatSelection(setAlertState, sortedConversations);
  const handleChatPress = (conversation: Conversation) => { if (selecting) { togglePick(conversation.id); } else { setActiveConversation(conversation.id); openChat({ conversationId: conversation.id }); } };

  const handleNewChat = (privateChat = false) => {
    setPendingPrivateChat(privateChat);
    useAgentStore.getState().setActiveAgent(null);
    if (hasModels) openChat(privateChat ? { privateChat: true } : {});
    else setShowModelSelector(true);
  };

  /** A coding chat starts with no project; its messages go to the model as normal chat until it is moved into a project. */
  const handleNewCodingChat = () => {
    if (!activeTextModelId) { setShowModelSelector(true); return; }
    const id = startCodingChat(activeTextModelId);
    if (id) openChat({ conversationId: id });
  };

  const handleSelectTextModel = async (model: any) => {
    // Shared inline Load-Anyway flow: a memory-blocked load offers "Load Anyway"
    // here just like the chat screen (was a dead-end "Failed to load model").
    await loadModelWithOverride(
      (opts) => activeModelService.loadTextModel(model.id, undefined, opts),
      {
        setAlertState,
        onAttemptStart: () => setIsModelLoading(true),
        onAttemptEnd: () => setIsModelLoading(false),
        onSuccess: () => { setShowModelSelector(false); openChat(pendingPrivateChat ? { privateChat: true } : {}); },
      },
    );
  };

  const handleSelectImageModel = async (model: any) => {
    await loadModelWithOverride(
      (opts) => activeModelService.loadImageModel(model.id, undefined, opts),
      {
        setAlertState,
        onAttemptStart: () => setIsModelLoading(true),
        onAttemptEnd: () => setIsModelLoading(false),
        onSuccess: () => { setShowModelSelector(false); openChat(pendingPrivateChat ? { privateChat: true } : {}); },
      },
    );
  };

  const handleUnloadTextModel = async () => {
    setIsModelLoading(true);
    try {
      remoteServerManager.clearActiveRemoteModel();
      if (llmService.isModelLoaded()) {
        await activeModelService.unloadTextModel();
      }
    } finally {
      setIsModelLoading(false);
    }
  };

  const handleUnloadImageModel = async () => {
    setIsModelLoading(true);
    try {
      await activeModelService.unloadImageModel();
    } finally {
      setIsModelLoading(false);
    }
  };

  const renderChat = ({ item, index, nested = false }: { item: Conversation; index: number; nested?: boolean }) => {
    const project = item.projectId ? getProject(item.projectId) : null;
    const title = item.pinVerifier ? 'Locked conversation' : item.title;
    const selected = selecting && picked.has(item.id);
    const label = [title, item.isPrivate ? 'incognito' : '', project ? ['project', project.name].join(' ') : '', selected ? 'selected' : ''].filter(Boolean).join(', ');

    const row = (
      <Swipeable enabled={!selecting} overshootRight={false} renderRightActions={() => <ChatSwipeActions chat={item} index={index} onDelete={chatOptions.confirmDelete} onMore={chatOptions.open} />}>
        <View style={[styles.chatItem, nested && { marginLeft: SPACING.lg }]} testID={`conversation-row-${index}`}>
          <AnimatedListItem
            index={index}
            trigger={focusTrigger}
            style={staticStyles.chatMain}
            onPress={() => handleChatPress(item)}
            onLongPress={() => { if (!selecting) startSelecting(item.id); }}
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={{ selected }}
            accessibilityHint={selecting ? undefined : 'Press and hold to select'}
            testID={`conversation-item-${index}`}
          >
            <ChatRowContent item={item} nested={nested} project={project} styles={styles} colors={colors} />
            {!!item.isPinned && <Icon name="star" size={15} color={colors.primary} testID={`conversation-pin-${index}`} />}
            {selecting ? <Icon name={picked.has(item.id) ? 'check-circle' : 'circle'} size={20} color={picked.has(item.id) ? colors.primary : colors.textMuted} testID={`conversation-check-${index}`} /> : null}
          </AnimatedListItem>
          {!selecting && (
            <View style={staticStyles.rowActions}>
              <TouchableOpacity testID={`conversation-more-${index}`} accessibilityRole="button" accessibilityLabel={`More options for ${title}`} accessibilityHint="Opens chat actions" style={staticStyles.h4}
                onPress={(event) => { event?.stopPropagation?.(); chatOptions.open(item); }}>
                <Icon name="more-vertical" size={20} color={colors.textMuted} />
              </TouchableOpacity>
              <Icon name="chevron-right" size={20} color={colors.textMuted} />
            </View>
          )}
        </View>
      </Swipeable>
    );
    return <ContextMenu testID={`conversation-context-menu-${index}`} items={() => chatOptions.contextMenuItems(item)}>{row}</ContextMenu>;
  };

  // The search runs once the typing pauses, and only again when the chats or the words change (not on every unrelated render).
  const settledSearch = useDebouncedValue(searchText, SEARCH_PAUSE_MS);
  // Clearing the box shows the whole list at once; only typing waits for a pause.
  const query = searchText.trim() === '' ? '' : settledSearch.trim().toLocaleLowerCase();
  const chatFilterState = useChatListFilters(sortedConversations, searchOpen);
  const matchingConversations = useMemo(() => matchChats(chatFilterState.filtered, query, getProject), [chatFilterState.filtered, query, getProject]);
  const searchExpanded = new Set(expandedProjectIds);
  if (query) for (const chat of matchingConversations) if (chat.projectId && !searchCollapsedIds.includes(chat.projectId)) searchExpanded.add(chat.projectId);
  const chatRows = buildChatListRows(matchingConversations, projects, searchExpanded);
  const headings = chatListHeadings(chatRows);
  // Filters can empty the list while the search words are still blank; that is still a search state, not an empty inbox.
  const filtersActive = hasChatFilters(chatFilterState.activeFilters);
  const searchingNow = !!query || filtersActive;
  const clearSearch = () => { setSearchText(''); setSearchCollapsedIds([]); chatFilterState.reset(); };
  const onFolderPress = (row: Extract<ChatListRow, { kind: 'folder' }>) => {
    if (selecting && !row.locked) { togglePickProject(row.projectId); return; }
    navigation.navigate('ProjectDetail', { projectId: row.projectId });
  };
  const onFolderToggle = (row: Extract<ChatListRow, { kind: 'folder' }>, open: boolean) => {
    if (selecting || row.locked) return;
    setExpandedProjectIds(ids => open ? ids.filter(id => id !== row.projectId) : [...ids, row.projectId]);
    if (query) setSearchCollapsedIds(ids => open ? [...ids, row.projectId] : ids.filter(id => id !== row.projectId));
  };

  return (
    <SafeAreaView style={styles.container} edges={topEdges}>
      <ChatsSplitFrame split={split} pane={pane} onClose={closePane}>
      <ChatsTopBar
        phone={shell.kind === 'phone'}
        showArchived={showArchived}
        vaultOpen={vaultOpen}
        hideLocked={hideLocked}
        searchOpen={searchOpen}
        onCloseVault={() => setVaultOpen(false)}
        onOpenVaultPrompt={() => { setVaultError(''); setVaultPin(''); setVaultBusy(false); setVaultPrompt(true); }}
        onToggleSearch={() => { setSearchOpen(v => !v); setSearchText(''); setSearchCollapsedIds([]); chatFilterState.reset(); }}
        onNewChat={() => handleNewChat()}
        onNewCoding={handleNewCodingChat}
        onNewPrivate={() => handleNewChat(true)}
        onToggleArchived={() => setShowArchived(v => !v)}
      />

      {searchOpen && (
        <View style={[staticStyles.h5, { marginHorizontal: SPACING.lg, borderColor: colors.border, backgroundColor: colors.surface }]}>
          <View style={staticStyles.searchRow}>
            <TextInput autoFocus value={searchText} onChangeText={setSearchText}
              testID="search-chats-input" placeholder="Search chats and projects" accessibilityLabel="Search chats and projects"
              placeholderTextColor={colors.textMuted} style={[staticStyles.h6, staticStyles.searchInput, { color: colors.text }]}
              returnKeyType="search" autoCorrect={false} />
            {!!searchText && (
              <TouchableOpacity testID="clear-chats-search" accessibilityRole="button" accessibilityLabel="Clear chat search" style={staticStyles.h14} onPress={clearSearch}>
                <Icon name="x" size={18} color={colors.textMuted} />
              </TouchableOpacity>
            )}
          </View>
          <ChatSearchFilters filters={chatFilterState.chatFilters} onChange={chatFilterState.setChatFilters} projects={chatFilterState.choices.projects} agents={chatFilterState.choices.agents} />
        </View>
      )}
      {chatRows.length === 0 ? (
        <ChatsEmptyState showArchived={showArchived} searching={searchingNow} hasModels={hasModels} focusTrigger={focusTrigger}
          styles={styles} colors={colors} onNewChat={() => handleNewChat()} onClearSearch={clearSearch} onReturnToChats={() => setShowArchived(false)} />
      ) : (
        <FlatList
          data={chatRows}
          renderItem={({ item, index }) => {
            const row = item.kind === 'folder'
              ? <ProjectFolderRow row={item} open={searchExpanded.has(item.projectId)} selecting={selecting} picked={pickedProjects.has(item.projectId)} showingArchived={showArchived} styles={styles} colors={colors} onPress={() => onFolderPress(item)} onToggle={() => onFolderToggle(item, searchExpanded.has(item.projectId))} onLongPress={() => { if (!selecting && !item.locked) startSelectingProject(item.projectId); }} onArchive={() => archiveVisibleFolder(sortedConversations, item.projectId)} />
              : renderChat({ item: item.conversation, index, nested: item.nested });
            const heading = headings.get(item.id);
            return heading ? <><Text style={[staticStyles.heading, { color: colors.textMuted }]} accessibilityRole="header" testID="chat-list-heading">{heading}</Text>{row}</> : row;
          }}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[styles.list, wide.column]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          removeClippedSubviews={Platform.OS !== 'android'}
          testID="conversation-list"
          ListHeaderComponent={<DuplicateChatsBanner />}
        />
      )}
      <ChatBulkBar visible={selecting} count={count} showingArchived={showArchived} onAction={runBulk} onCancel={stopSelecting} />
      {/* One body-level New chat action: inline on an empty ordinary list (above), floating on a populated phone/tablet
          list, and none while picking chats for a bulk action. Windows keeps New chat in the header/toolbar, so the
          floating button is hidden on the desktop shell. AttachStep adds a wrapper View: anchor that wrapper at the
          FAB size and place, or the absolute FAB sits inside a zero-size wrapper and disappears in installed builds. */}
      {shell.kind !== 'desktop' && chatRows.length > 0 && !selecting && (
        <AttachStep index={[2, 14]} style={staticStyles.fabAnchor}>
          <FloatingAddButton onPress={() => handleNewChat()} label="New chat" testID="new-chat-fab" style={staticStyles.fabInAnchor} />
        </AttachStep>
      )}
      <ChatsVaultModal visible={vaultPrompt} pin={vaultPin} error={vaultError} busy={vaultBusy}
        onPin={setVaultPin} onClose={closeVault} onOpen={() => { void openVault(); }} />
      {chatOptions.element}
      <CustomAlert
        visible={alertState.visible}
        title={alertState.title}
        message={alertState.message}
        buttons={alertState.buttons}
        onClose={() => setAlertState(hideAlert())}
      />
      <ModelSelectorModal
        visible={showModelSelector}
        onClose={() => setShowModelSelector(false)}
        onSelectModel={handleSelectTextModel}
        onSelectImageModel={handleSelectImageModel}
        onUnloadModel={handleUnloadTextModel}
        onUnloadImageModel={handleUnloadImageModel}
        isLoading={isModelLoading}
        onAddServer={() => {
          setShowModelSelector(false);
          navigation.navigate('RemoteServers');
        }}
        onBrowseModels={(tab) => {
          setShowModelSelector(false);
          navigation.navigate('ModelsTab', { initialTab: tab });
        }}
        onSelectionComplete={() => {
          setShowModelSelector(false);
          openChat({ privateChat: pendingPrivateChat });
        }}
      />
      </ChatsSplitFrame>
    </SafeAreaView>
  );
};

/** One pixel borders and the dim layer behind dialogs. */
const BORDER = 1;
const staticStyles = StyleSheet.create({
  heading: { ...TYPOGRAPHY.meta, paddingVertical: SPACING.xs },
  chatMain: { flex: 1, flexDirection: 'row' as const, alignItems: 'center' as const, minWidth: 0 },
  folderMain: { flex: 1, flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.sm, minWidth: 0, minHeight: SIZES.touchTarget },
  searchRow: { flexDirection: 'row' as const, alignItems: 'center' as const },
  searchInput: { flex: 1 },
  h1: { flex: 1 },
  titleRow: { flex: 1, flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.xs },
  titleText: { flexShrink: 1 },
  rowActions: { flexDirection: 'row' as const, alignItems: 'center' as const },
  h4: { minWidth: 48, minHeight: 48, alignItems: 'center' as const, justifyContent: 'center' as const },
  h14: { minWidth: 48, minHeight: 48, alignItems: 'center' as const, justifyContent: 'center' as const },
  h5: { marginTop: 10, marginBottom: 8, borderWidth: 1, borderRadius: 9 },
  h6: { paddingHorizontal: 13, paddingVertical: 10, minHeight: 48 },
  fabAnchor: { position: 'absolute' as const, right: 20, bottom: 20, width: 56, height: 56, zIndex: 20, elevation: 20, alignItems: 'center' as const, justifyContent: 'center' as const },
  fabInAnchor: { position: 'relative' as const, right: 0, bottom: 0, width: 56, height: 56 },
});

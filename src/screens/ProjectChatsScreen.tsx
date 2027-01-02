import React, { useState } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useChatOptions } from '../components/ChatOptions';
import { useChatPrefs, useVaultSession, visibleConversations } from '../atlasTools/chatPrefs';
import Icon from 'react-native-vector-icons/Feather';
import { EmptyState } from '../components/EmptyState';
import type { ConversationKind } from '../types';
import { CustomAlert, showAlert, hideAlert, AlertState, initialAlertState } from '../components/CustomAlert';
import { useTheme, useThemedStyles } from '../theme';
import { useWideLayout } from '../hooks/useWideLayout';
import type { ThemeColors, ThemeShadows } from '../theme';
import { TYPOGRAPHY, SPACING } from '../constants';
import { useChatStore, useProjectStore, useAppStore } from '../stores';
import { AddExistingChatSheet } from '../components/AddExistingChatSheet';
import { whatToTry } from '../utils/whatToTry';
import { isChatUnlocked } from '../stores/encryptedChatStorage';
import { Conversation } from '../types';
import { RootStackParamList } from '../navigation/types';
import { useActiveTextModel } from '../hooks/useActiveTextModel';
import { formatChatDate } from '../utils/formatChatDate';
import { ConnectButton } from '../connect/ConnectButton';
import { ContextMenu } from '../windowsHost/ContextMenu';

type NavigationProp = NativeStackNavigationProp<RootStackParamList>;
type RouteProps = RouteProp<RootStackParamList, 'ProjectChats'>;



const createStyles = (colors: ThemeColors, shadows: ThemeShadows) => ({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  swipeableContainer: {
    overflow: 'visible' as const,
  },
  header: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
    ...shadows.small,
    zIndex: 1,
  },
  backButton: {
    width: 48,
    height: 48,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    marginRight: SPACING.xs,
  },
  headerCenter: {
    flex: 1,
  },
  headerTitle: {
    ...TYPOGRAPHY.h2,
    color: colors.text,
    fontWeight: '400' as const,
  },
  addButton: {
    width: 48,
    height: 48,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  listContent: {
    padding: SPACING.lg,
    paddingBottom: SPACING.xxl,
  },
  chatItem: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    padding: SPACING.md,
    borderRadius: 8,
    marginBottom: SPACING.sm,
    ...shadows.small,
  },
  chatMain: {
    flex: 1,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
  },
  chatMore: {
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    marginLeft: SPACING.xs,
  },
  chatIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.surfaceLight,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    marginRight: SPACING.md,
  },
  chatContent: {
    flex: 1,
  },
  chatHeader: {
    flexDirection: 'row' as const,
    justifyContent: 'space-between' as const,
    alignItems: 'center' as const,
    marginBottom: SPACING.xs,
  },
  chatTitle: {
    ...TYPOGRAPHY.body,
    color: colors.text,
    fontWeight: '400' as const,
    flex: 1,
    marginRight: SPACING.sm,
  },
  chatDate: {
    ...TYPOGRAPHY.labelSmall,
    color: colors.textMuted,
  },
  chatPreview: {
    ...TYPOGRAPHY.bodySmall,
    color: colors.textSecondary,
  },
  emptyState: {
    flex: 1,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    paddingHorizontal: SPACING.xxl,
  },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.surfaceLight,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    marginBottom: SPACING.md,
  },
  emptyTitle: {
    ...TYPOGRAPHY.h3,
    color: colors.text,
    marginBottom: SPACING.sm,
  },
  emptyText: {
    ...TYPOGRAPHY.bodySmall,
    color: colors.textMuted,
    textAlign: 'center' as const,
    marginBottom: SPACING.lg,
  },
  deleteAction: {
    backgroundColor: colors.errorBackground,
    justifyContent: 'center' as const,
    alignItems: 'center' as const,
    width: 50,
    borderRadius: 8,
    marginBottom: SPACING.sm,
    marginLeft: 10,
  },
});

export const ProjectChatsScreen: React.FC = () => {
  const navigation = useNavigation<NavigationProp>();
  const route = useRoute<RouteProps>();
  const { projectId } = route.params;
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const wide = useWideLayout(1100);
  const [alertState, setAlertState] = useState<AlertState>(initialAlertState);

  const { getProject } = useProjectStore();
  const { conversations, setActiveConversation, createConversation, setConversationProject } = useChatStore();
  const [addOpen, setAddOpen] = useState(false);
  const hideLocked = useChatPrefs(s => s.hideLockedChats);
  const vaultOpen = useVaultSession(s => s.open);
  const { downloadedModels, activeModelId } = useAppStore();

  const project = getProject(projectId);
  // A connected remote model (Ollama, LM Studio...) counts, as it does on Home and in the chat list.
  const { modelId: activeTextModelId } = useActiveTextModel();
  const hasModels = downloadedModels.length > 0 || !!activeTextModelId;

  // Get chats for this project
  const projectChats = visibleConversations(conversations, hideLocked, vaultOpen)
    .filter((c) => c.projectId === projectId)
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());

  // Chats that are not in this project yet. Private and locked chats are never offered; the same visibility rules apply as in the list.
  const addCandidates = visibleConversations(conversations, hideLocked, vaultOpen)
    .filter((c) => c.projectId !== projectId && !c.isPrivate && !c.pinVerifier)
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
    .map((c) => ({ id: c.id, title: c.title || 'Chat', projectName: c.projectId ? (getProject(c.projectId)?.name ?? null) : null }));

  const addChatToProject = (chatId: string) => {
    try {
      setConversationProject(chatId, projectId);
      setAddOpen(false);
    } catch (e: any) {
      setAlertState(showAlert('Cannot add chat', whatToTry(e)));
    }
  };

  const handleChatPress = (conversation: Conversation) => {
    setActiveConversation(conversation.id);
    navigation.navigate('Chat', { conversationId: conversation.id });
  };

  const startChat = (kind?: ConversationKind) => {
    if (!hasModels) {
      setAlertState(showAlert('No Model', 'Please download a model first from the Models tab.'));
      return;
    }
    const modelId = activeTextModelId || activeModelId || downloadedModels[0]?.id;
    if (modelId) {
      try {
        const newConversationId = createConversation(modelId, undefined, projectId, false, kind);
        navigation.navigate('Chat', { conversationId: newConversationId, projectId });
      } catch (e) {
        // A locked protected project refuses new chats until it is unlocked.
        setAlertState(showAlert('Protected project', e instanceof Error ? e.message : String(e)));
      }
    }
  };

  const handleNewChat = () => startChat();
  const handleNewCodingChat = () => startChat('coding');

  const chatOptions = useChatOptions();

  const renderChat = ({ item }: { item: Conversation }) => {
    const lastMessage = item.messages[item.messages.length - 1];
    const title = item.pinVerifier && !isChatUnlocked(item.id) ? 'Locked conversation' : item.title;
    const row = (
        <View style={styles.chatItem}>
          <TouchableOpacity
            style={styles.chatMain}
            accessibilityRole="button"
            accessibilityLabel={title}
            onPress={() => handleChatPress(item)}
            onLongPress={() => chatOptions.open(item)}
            accessibilityActions={[{ name: 'longpress', label: 'Chat options' }]}
            onAccessibilityAction={(event) => { if (event.nativeEvent.actionName === 'longpress') chatOptions.open(item); }}
          >
            <View style={styles.chatIcon}>
              <Icon name="message-circle" size={14} color={colors.textMuted} />
            </View>
            <View style={styles.chatContent}>
              <View style={styles.chatHeader}>
                <Text style={styles.chatTitle} numberOfLines={1}>{title}</Text>
                <Text style={styles.chatDate}>{formatChatDate(item.updatedAt)}</Text>
              </View>
              {item.pinVerifier && !isChatUnlocked(item.id) ? <Text style={styles.chatPreview}>PIN required</Text> : lastMessage && (
                <Text style={styles.chatPreview} numberOfLines={1}>
                  {lastMessage.role === 'user' ? 'You: ' : ''}{lastMessage.content}
                </Text>
              )}
            </View>
            <Icon name="chevron-right" size={16} color={colors.textMuted} />
          </TouchableOpacity>
          <TouchableOpacity
            testID={`project-chat-more-${item.id}`}
            accessibilityRole="button"
            accessibilityLabel={`More options for ${title}`}
            accessibilityHint="Opens chat actions"
            style={styles.chatMore}
            onPress={() => chatOptions.open(item)}
          >
            <Icon name="more-vertical" size={18} color={colors.textMuted} />
          </TouchableOpacity>
        </View>
    );
    return <ContextMenu testID={`project-chat-context-menu-${item.id}`} items={() => chatOptions.contextMenuItems(item)}>{row}</ContextMenu>;
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity accessibilityLabel="Go back" accessibilityRole="button" onPress={() => navigation.goBack()} style={styles.backButton}>
          <Icon name="arrow-left" size={20} color={colors.text} />
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle} numberOfLines={1} accessibilityRole="header">
            {project?.name || 'Chats'}
          </Text>
        </View>
        <TouchableOpacity accessibilityLabel="Add an existing chat" accessibilityRole="button" testID="add-existing-chat" onPress={() => setAddOpen(true)} style={styles.addButton}>
          <Icon name="folder-plus" size={20} color={colors.primary} />
        </TouchableOpacity>
        <TouchableOpacity accessibilityLabel="New coding chat" accessibilityRole="button" accessibilityState={{ disabled: !hasModels }} testID="new-coding-chat" onPress={handleNewCodingChat} style={styles.addButton} disabled={!hasModels}>
          <Icon name="code" size={20} color={hasModels ? colors.primary : colors.textMuted} />
        </TouchableOpacity>
        <TouchableOpacity accessibilityLabel="New chat" accessibilityRole="button" accessibilityState={{ disabled: !hasModels }} onPress={handleNewChat} style={styles.addButton} disabled={!hasModels}>
          <Icon name="plus" size={20} color={hasModels ? colors.primary : colors.textMuted} />
        </TouchableOpacity>
        <ConnectButton />
      </View>

      {projectChats.length === 0 ? (
        <EmptyState
          icon="message-circle"
          title="No chats yet"
          body={hasModels ? 'Start a new conversation for this project.' : 'Download a model to start chatting.'}
          action={hasModels ? { label: 'New Chat', onPress: handleNewChat } : { label: 'Browse Models', onPress: () => navigation.navigate('Main', { screen: 'ModelsTab', params: { initialTab: 'text' } }) }}
        />
      ) : (
        <FlatList
          data={projectChats}
          renderItem={renderChat}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[styles.listContent, wide.column]}
          showsVerticalScrollIndicator={false}
          removeClippedSubviews={Platform.OS !== 'android'}
        />
      )}
      <CustomAlert {...alertState} onClose={() => setAlertState(hideAlert())} />
      <AddExistingChatSheet visible={addOpen} candidates={addCandidates} onPick={addChatToProject} onClose={() => setAddOpen(false)} />
      {chatOptions.element}
    </SafeAreaView>
  );
};
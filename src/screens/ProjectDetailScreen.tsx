import React, { useState } from 'react';
import {
  StyleSheet, View,
  Text,
  TouchableOpacity,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useWideLayout } from '../hooks/useWideLayout';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useChatOptions } from '../components/ChatOptions';
import { useChatPrefs, useVaultSession, visibleConversations } from '../atlasTools/chatPrefs';
import Icon from 'react-native-vector-icons/Feather';
import { projectType } from '../projects/projectTypes';
import { projectLayout, type ProjectPanel, type ProjectTool } from '../projects/projectWorkspace';
import { startCodingChat } from '../chats/startCodingChat';
import { ProjectToolsPanel, ProjectMoreToggle, ProjectPinnedTools, ProjectOverview } from '../projects/ProjectWorkspacePanels';
import { Button } from '../components/Button';
import { CustomAlert, showAlert, hideAlert, AlertState, initialAlertState } from '../components/CustomAlert';
import { ErrorState } from '../components/ErrorState';
import { useTheme, useThemedStyles } from '../theme';
import { createStyles } from './ProjectDetailScreen.styles';
import { useChatStore, useProjectStore, useAppStore } from '../stores';
import { deleteProjectWithUndo } from '../projects/undoProjectDelete';
import { GitHubRepoSection } from '../components/GitHubRepoSection';
import { isChatUnlocked } from '../stores/encryptedChatStorage';
import { isProtectedProjectUnlocked } from '../stores/protectedProjectStorage';
import { Conversation } from '../types';
import { RootStackParamList } from '../navigation/types';
import { KnowledgeBaseSection } from './ProjectDetailKnowledgeBaseSection';
import { ProjectActionsSection } from './ProjectActionsSection';
import { ProjectPinnedSection } from './ProjectPinnedSection';
import { ProjectContextCard } from '../projects/ProjectContextCard';
import { MarketResearchStartCard } from '../marketResearch/MarketResearchStartCard';
import { isMarketResearchProject } from '../marketResearch/template';
import { ProjectSnapshotsSection } from './ProjectSnapshotsSection';
import { FolderContents } from './FolderContents';
import { ClientProjectSection } from '../projects/ClientProjectCards';
import { projectDocRoute } from '../artifacts/projectFiles';
import { ProjectBadge } from '../projects/ProjectBadge';
import { exportableProjectChats } from '../projects/projectChatExport';
import { ContextMenu } from '../windowsHost/ContextMenu';
import { LanguageCourseCard } from '../language/LanguageCourseCard';
import { ProjectPinGate } from '../components/ProjectPinGate';
import { useActiveTextModel } from '../hooks/useActiveTextModel';
import { useTopics } from '../topics/store';
import { formatChatDate } from '../utils/formatChatDate';
import { projectDocumentMarkdown } from '../services/chatDocument';
import { safeFileName, saveMarkdown } from '../study/exportFiles';
import { whatToTry } from '../utils/whatToTry';
import { ON_COLOR, glaze } from '../design/hues';
import { FONT_SIZE } from '../constants';
import { SPACING } from '../constants';
import { ConnectButton } from '../connect/ConnectButton';

const COLOR_FFF = ON_COLOR;
const COLOR_RGBA_255_255_255_0_85 = glaze(0.85);
const uiStyles = StyleSheet.create({
  studyBanner: { flexDirection: 'row', alignItems: 'center', marginHorizontal: SPACING.lg, marginTop: SPACING.md, padding: SPACING.md, borderRadius: 12 },
  bannerText: { marginLeft: SPACING.md, flex: 1 },
  bannerTitle: { color: COLOR_FFF, fontWeight: '400', fontSize: FONT_SIZE.bodyLarge },
  bannerDetail: { color: COLOR_RGBA_255_255_255_0_85, fontSize: FONT_SIZE.small },
  actionCard: { flexDirection: 'row', alignItems: 'center', marginHorizontal: SPACING.lg, marginTop: SPACING.sm, padding: SPACING.md, borderRadius: 12, borderWidth: 1 },
  actionTitle: { fontSize: FONT_SIZE.bodyLarge },
  actionDetail: { fontSize: FONT_SIZE.small },
});


type NavigationProp = NativeStackNavigationProp<RootStackParamList>;
type RouteProps = RouteProp<RootStackParamList, 'ProjectDetail'>;

function ProjectDetailChatRow({ item, styles, colors, onPress, onOpen }: {
  item: Conversation;
  styles: ReturnType<typeof createStyles>;
  colors: ReturnType<typeof useTheme>['colors'];
  onPress: () => void;
  onOpen: () => void;
}) {
  const lastMessage = item.messages[item.messages.length - 1];
  const title = item.pinVerifier && !isChatUnlocked(item.id) ? 'Locked conversation' : item.title;
  return (
    <View style={styles.chatItem}>
      <TouchableOpacity
        style={styles.chatMain}
        accessibilityRole="button"
        accessibilityLabel={title}
        onPress={onPress}
        onLongPress={onOpen}
        accessibilityActions={[{ name: 'longpress', label: 'Chat options' }]}
        onAccessibilityAction={(event) => { if (event.nativeEvent.actionName === 'longpress') onOpen(); }}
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
        <Icon name="chevron-right" size={14} color={colors.textMuted} />
      </TouchableOpacity>
      <TouchableOpacity
        testID={`project-chat-more-${item.id}`}
        accessibilityRole="button"
        accessibilityLabel={`More options for ${title}`}
        accessibilityHint="Opens chat actions"
        style={styles.chatMore}
        onPress={onOpen}
      >
        <Icon name="more-vertical" size={18} color={colors.textMuted} />
      </TouchableOpacity>
    </View>
  );
}

export const ProjectDetailScreen: React.FC = () => {
  const wide = useWideLayout(1200);
  const navigation = useNavigation<NavigationProp>();
  const route = useRoute<RouteProps>();
  const { projectId } = route.params;
  const [alertState, setAlertState] = useState<AlertState>(initialAlertState);
  const [showMore, setShowMore] = useState(false);
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);

  const { getProject, updateProject } = useProjectStore();
  const { conversations, setActiveConversation, createConversation } = useChatStore();
  const hideLocked = useChatPrefs(s => s.hideLockedChats);
  const vaultOpen = useVaultSession(s => s.open);
  const chatOptions = useChatOptions();
  const { downloadedModels, activeModelId } = useAppStore();

  const project = getProject(projectId);
  const projectCourses = useTopics((st) => st.courses.filter((c) => c.projectId === projectId).length);
  // A connected remote model (Ollama, LM Studio...) counts, as it does on Home and in the chat list.
  const { modelId: activeTextModelId } = useActiveTextModel();
  const hasModels = downloadedModels.length > 0 || !!activeTextModelId;

  // Get chats for this project
  const projectChats = visibleConversations(conversations, hideLocked, vaultOpen)
    .filter((c) => c.projectId === projectId)
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());

  const handleChatPress = (conversation: Conversation) => {
    setActiveConversation(conversation.id);
    navigation.navigate('Chat', { conversationId: conversation.id });
  };

  const handleNewChat = (starter?: string) => {
    if (project?.pinVerifier && !isProtectedProjectUnlocked(project.id)) {
      setAlertState(showAlert('Protected project', 'Unlock this project to start a chat in it. New chats are encrypted with the project PIN.'));
      return;
    }
    if (!hasModels) {
      setAlertState(showAlert('No Model', 'Please download a model first from the Models tab.'));
      return;
    }
    const modelId = activeTextModelId || activeModelId || downloadedModels[0]?.id;
    if (modelId) {
      try { const newConversationId = createConversation(modelId, undefined, projectId); navigation.navigate('Chat', { conversationId: newConversationId, projectId, ...(starter ? { starter } : {}) }); }
      catch (e) { setAlertState(showAlert('Cannot start chat', whatToTry(e))); }
    }
  };

  const openProjectTool = (t: ProjectTool) => {
    if (t.route) { (navigation as any).navigate(t.route, { ...t.params, projectId }); return; }
    if (!hasModels) { setAlertState(showAlert('No Model', 'Please download a model first from the Models tab.')); return; }
    const id = startCodingChat(activeTextModelId || activeModelId || downloadedModels[0]?.id, projectId);
    if (id) navigation.navigate('Chat', { conversationId: id, projectId });
  };

  const saveProjectMarkdown = () => {
    const name = project?.name || 'Project';
    const chats = exportableProjectChats(projectChats, isChatUnlocked);
    saveMarkdown(safeFileName(name, 'md'), projectDocumentMarkdown(name, chats))
      .catch((e) => setAlertState(showAlert('Could not save', whatToTry(e))));
  };

  const handleDeleteProject = () => {
    setAlertState(showAlert(
      'Delete Project',
      `Delete "${project?.name}"? This will not delete the chats associated with this project.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            deleteProjectWithUndo(projectId);
            navigation.goBack();
          },
        },
      ]
    ));
  };

  const renderChat = ({ item }: { item: Conversation }) => (
    <ContextMenu testID={`project-chat-context-menu-${item.id}`} items={() => chatOptions.contextMenuItems(item)}>
      <ProjectDetailChatRow item={item} styles={styles} colors={colors} onPress={() => handleChatPress(item)} onOpen={() => chatOptions.open(item)} />
    </ContextMenu>
  );

  if (!project) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <ErrorState message="Project not found" retry={{ label: 'Go back', onPress: () => navigation.goBack() }} testID="project-not-found" />
      </SafeAreaView>
    );
  }

  const startsPanel = (
    <>
      {projectType(project.kind).starts.length > 0 && (
        <View style={styles.startsWrap} testID="project-quick-starts">
          <Text style={styles.startsLabel}>{projectType(project.kind).name} quick starts</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.startsRow}>
            {projectType(project.kind).starts.map((q) => (
              <TouchableOpacity key={q.label} style={styles.start} accessibilityRole="button" onPress={() => {
                if (q.roundtable) {
                  if (project?.pinVerifier && !isProtectedProjectUnlocked(project.id)) { handleNewChat(q.prompt); return; }
                  if (!hasModels) { handleNewChat(q.prompt); return; }
                  navigation.navigate('Roundtable', { formatId: q.formatId, topic: project?.name, notes: project?.description, projectId });
                } else handleNewChat(q.prompt);
              }} testID={`project-start-${q.label.toLowerCase().replace(/\s+/g, '-')}`} accessibilityLabel={`${q.label}: start a chat`}>
                <Icon name={q.icon} size={14} color={colors.primary} />
                <Text style={styles.startText}>{q.label}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      )}
    </>
  );
  const studyPanel = (
    <>
      <TouchableOpacity
        onPress={() => navigation.navigate('Study', { projectId })}
        style={[uiStyles.studyBanner, { backgroundColor: colors.primary }]}
        accessibilityRole="button"
        accessibilityLabel="Study. Ask with sources, study guide, flashcards, quiz, mind map, podcast, video"
      >
        <Icon name="book-open" size={20} color={ON_COLOR} />
        <View style={uiStyles.bannerText}>
          <Text style={uiStyles.bannerTitle}>Study</Text>
          <Text style={uiStyles.bannerDetail}>Ask with sources, study guide, flashcards, quiz, mind map, podcast, video</Text>
        </View>
        <Icon name="chevron-right" size={18} color={ON_COLOR} />
      </TouchableOpacity>
    </>
  );
  const notebookPanel = (
    <>
      <TouchableOpacity
        onPress={() => navigation.navigate('ProjectDocument', { projectId, name: `Research notebook ${new Date().toISOString().slice(0, 19).replace('T', ' ').replace(/:/g, '-')}`, template: 'research-notebook' })}
        style={[uiStyles.actionCard, { borderColor: colors.primary }]}
        accessibilityRole="button" accessibilityLabel="New research notebook" testID="project-new-research-notebook"
      >
        <Icon name="file-text" size={20} color={colors.primary} />
        <View style={uiStyles.bannerText}>
          <Text style={[{ color: colors.text }, uiStyles.actionTitle]}>New research notebook</Text>
          <Text style={[{ color: colors.textSecondary }, uiStyles.actionDetail]}>Keep findings, sources, calculations and open questions in this project</Text>
        </View>
        <Icon name="chevron-right" size={18} color={colors.textMuted} />
      </TouchableOpacity>
    </>
  );
  const coursesPanel = (
    <>
      <TouchableOpacity
        onPress={() => navigation.navigate('Topics', { projectId, topic: project?.name })}
        style={[uiStyles.actionCard, { borderColor: colors.primary }]}
        accessibilityRole="button" accessibilityLabel={projectCourses ? `Courses, ${projectCourses}` : 'Courses'}
        testID="project-courses"
      >
        <Icon name="compass" size={20} color={colors.primary} />
        <View style={uiStyles.bannerText}>
          <Text style={[{ color: colors.text }, uiStyles.actionTitle]}>Courses{projectCourses ? ` (${projectCourses})` : ''}</Text>
          <Text style={[{ color: colors.textSecondary }, uiStyles.actionDetail]}>Learn this subject on a board, built from the documents in this project</Text>
        </View>
        <Icon name="chevron-right" size={18} color={colors.textMuted} />
      </TouchableOpacity>
    </>
  );
  const knowledgePanel = (
    <>
        {/* Knowledge Base Section */}
        <View style={styles.sectionHalf}>
          <KnowledgeBaseSection
            projectId={projectId}
            colors={colors}
            styles={styles}
            setAlertState={setAlertState}
            onNavigateToKb={() => navigation.navigate('KnowledgeBase', { projectId })}
            onCreateDocument={(name) => navigation.navigate('ProjectDocument', { projectId, name })}
            onDocumentPress={(doc) => { const r = projectDocRoute(projectId, { id: doc.id, name: doc.name, path: doc.path, size: doc.size }); (navigation.navigate as any)(r.screen, r.params); }}
          />
        </View>
    </>
  );
  const chatsPanel = (
    <>
        {/* Chats Section */}
        <View style={styles.sectionHalf}>
          <View style={styles.sectionHeader}>
            <TouchableOpacity style={styles.sectionTitleRow} onPress={() => navigation.navigate('ProjectChats', { projectId })} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel="Open chats">
              <Text style={styles.sectionTitle}>Chats</Text>
              {projectChats.length > 0 && (
                <Text style={styles.sectionCount}>{projectChats.length}</Text>
              )}
            </TouchableOpacity>
            <View style={styles.sectionActions}>
              <Button title="Team" variant="outline" size="small" onPress={() => navigation.navigate('Teams', { projectId })} testID="project-team-chat" />
              <Button
                title="New"
                variant="primary"
                size="small"
                onPress={() => handleNewChat()}
                disabled={!hasModels}
                icon={<Icon name="plus" size={16} color={hasModels ? colors.primary : colors.textDisabled} />}
              />
              <TouchableOpacity onPress={() => navigation.navigate('ProjectChats', { projectId })} accessibilityRole="button" accessibilityLabel="Open chats" style={styles.navIcon}>
                <Icon name="chevron-right" size={16} color={colors.textMuted} />
              </TouchableOpacity>
            </View>
          </View>

          <ScrollView style={styles.sectionList} nestedScrollEnabled>
            {projectChats.length === 0 ? (
              <View style={styles.emptyState}>
                <Icon name="message-circle" size={24} color={colors.textMuted} />
                <Text style={styles.emptyStateText}>No chats yet</Text>
                {hasModels && (
                  <Button
                    title="Start a Chat"
                    variant="primary"
                    size="small"
                    onPress={() => handleNewChat()}
                    style={styles.emptyStateButton}
                  />
                )}
              </View>
            ) : (
              projectChats.map((chat) => (
                <View key={chat.id} style={styles.chatItemWrapper}>
                  {renderChat({ item: chat })}
                </View>
              ))
            )}
          </ScrollView>
        </View>
    </>
  );
  const layout = projectLayout(project.kind);
  const toolsPanel = <ProjectToolsPanel title={layout.title} tools={layout.tools} onOpen={openProjectTool} />;
  const panel = (id: ProjectPanel): React.ReactNode => {
    switch (id) {
      case 'overview': return <><ProjectOverview projectId={projectId} /><ProjectContextCard projectId={projectId} /></>;
      case 'tools': return toolsPanel;
      case 'widgets': return <ProjectPinnedTools projectId={projectId} projectName={project.name} />;
      case 'starts': return startsPanel;
      case 'study': return studyPanel;
      case 'notebook': return notebookPanel;
      case 'courses': return coursesPanel;
      case 'github': return project && (project.githubFolder || project.githubRepo) ? <GitHubRepoSection project={project} /> : null;
      case 'folders': return <FolderContents projectId={projectId} onOpen={(pid) => navigation.push('ProjectDetail', { projectId: pid })} onNew={(parentId) => navigation.navigate('ProjectEdit', { parentId })} onNewClient={(parentId) => navigation.navigate('ProjectEdit', { parentId, template: 'business-client' })} />;
      case 'snapshots': return <ProjectSnapshotsSection projectId={projectId} setAlertState={setAlertState} />;
      case 'pinned': return <ProjectPinnedSection projectId={projectId} />;
      case 'actions': return <ProjectActionsSection projectId={projectId} />;
      case 'conversations': return (
        <View style={styles.sectionsContainer}>
          {layout.chatsFirst ? <>{chatsPanel}{knowledgePanel}</> : <>{knowledgePanel}{chatsPanel}</>}
        </View>
      );
      default: return <ProjectOverview projectId={projectId} />;
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ProjectPinGate projectId={projectId} />
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={() => navigation.goBack()} style={styles.backButton}>
          <Icon name="arrow-left" size={20} color={colors.text} />
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <View style={styles.projectIcon}>
            <ProjectBadge project={project} size={16} color={colors.primary} letterStyle={styles.projectIconText} iconTestID="project-header-icon" />
          </View>
          <Text style={styles.headerTitle} numberOfLines={1} accessibilityRole="header">{project.name}</Text>
        </View>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Edit project" onPress={() => navigation.navigate('ProjectEdit', { projectId })} style={styles.editButton}>
          <Icon name="edit-2" size={16} color={colors.textSecondary} />
        </TouchableOpacity>
        <ConnectButton />
      </View>

      <ScrollView contentContainerStyle={[styles.pageBody, wide.column]} testID="project-detail-scroll">
      {project.course === 'language' && <LanguageCourseCard />}
      {isMarketResearchProject(project) && <MarketResearchStartCard projectId={projectId} />}

      <ClientProjectSection
        project={project}
        getProject={getProject}
        onNewClient={(parentId) => navigation.navigate('ProjectEdit', { parentId, template: 'business-client' })}
        onOpenFolder={(pid) => navigation.push('ProjectDetail', { projectId: pid })}
      />

      {layout.primary.map((id) => <React.Fragment key={id}>{panel(id)}</React.Fragment>)}

      <ProjectMoreToggle open={showMore} onToggle={() => setShowMore((v) => !v)} />
      {showMore ? layout.secondary.map((id) => <React.Fragment key={id}>{panel(id)}</React.Fragment>) : null}

      {/* One footer holds both actions, so they share a single border and spacing. */}
      <View style={styles.footer}>
        {projectChats.length > 0 && (
          <Button
            title="Save chats as Markdown"
            variant="ghost"
            size="medium"
            numberOfLines={2}
            onPress={saveProjectMarkdown}
            icon={<Icon name="file-text" size={16} color={colors.primary} />}
          />
        )}
        <Button title={project.isArchived ? 'Unarchive project' : 'Archive project'} variant="ghost" size="medium" numberOfLines={2}
          onPress={() => { try { updateProject(project.id, { isArchived: !project.isArchived }); } catch (e) { setAlertState(showAlert('Cannot archive project', whatToTry(e))); } }}
          icon={<Icon name={project.isArchived ? 'inbox' : 'archive'} size={16} color={colors.primary} />} testID="project-archive-toggle" />
        <Button
          title="Delete Project"
          variant="ghost"
          size="medium"
          numberOfLines={2}
          onPress={handleDeleteProject}
          icon={<Icon name="trash-2" size={16} color={colors.error} />}
          textStyle={{ color: colors.error }}
        />
      </View>
      </ScrollView>
      <CustomAlert {...alertState} onClose={() => setAlertState(hideAlert())} />
      {chatOptions.element}
    </SafeAreaView >
  );
};

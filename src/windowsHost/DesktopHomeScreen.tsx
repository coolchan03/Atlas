/**
 * The Windows app's Home: a compact desktop dashboard instead of the phone launcher. A small title line, a slim row of
 * quick actions, and two columns of plain panels (models, recent chats, projects, running work and recent files).
 * Density comes from smaller type, smaller controls and subtle borders; the content is the same data the phone Home reads.
 */
import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useAppStore, useChatStore, useRemoteServerStore, useProjectStore } from '../stores';
import { useActiveTextModel } from '../hooks/useActiveTextModel';
import { projectType } from '../projects/projectTypes';
import { useTasks, displayTitle } from '../tasks/taskRegistry';
import { useArtifacts } from '../artifacts/store';
import { recentArtifacts, recentProjects, unfinishedTasks } from '../screens/HomeScreen/homeSections';
import { isScreenShown } from '../platform/featureSupport';
import { BREAKPOINTS, SIZES } from '../design/tokens';

type Nav = { navigate: (screen: string, params?: object) => void };

interface PanelProps {
  title: string;
  action?: string;
  onAction?: () => void;
  testID: string;
  children: React.ReactNode;
}

const Panel: React.FC<PanelProps> = ({ title, action, onAction, testID, children }) => {
  const { colors } = useTheme();
  return (
    <View style={[styles.panel, { backgroundColor: colors.surface, borderColor: colors.border }]} testID={testID}>
      <View style={styles.panelHeader}>
        <Text style={[styles.panelTitle, { color: colors.textMuted }]}>{title}</Text>
        {action && onAction ? (
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={action} onPress={onAction} style={styles.panelAction} testID={`${testID}-action`}>
            <Text style={[styles.link, { color: colors.primary }]}>{action}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
      {children}
    </View>
  );
};

const TASK_LABEL: Record<string, string> = { running: 'Running', queued: 'Waiting', failed: 'Failed', interrupted: 'Stopped' };

export const DesktopHomeScreen: React.FC<{ navigation: Nav }> = ({ navigation }) => {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const twoColumns = width >= BREAKPOINTS.large;
  const conversations = useChatStore((s) => s.conversations);
  const projects = useProjectStore((s) => s.projects);
  const downloadedModels = useAppStore((s) => s.downloadedModels);
  const downloadedImageModels = useAppStore((s) => s.downloadedImageModels);
  const activeImageModelId = useAppStore((s) => s.activeImageModelId);
  const activeRemoteTextModelId = useRemoteServerStore((s) => s.activeRemoteTextModelId);
  const artifacts = useArtifacts((s) => s.artifacts);
  const tasks = useTasks((s) => s.tasks);
  const { model: activeTextModel, modelName, isRemote } = useActiveTextModel();

  const chats = useMemo(() => [...conversations]
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
    .slice(0, 7), [conversations]);
  const recentProjectList = useMemo(() => recentProjects(projects, conversations, 6), [projects, conversations]);
  const openWork = useMemo(() => unfinishedTasks(tasks, 5), [tasks]);
  const locked = useMemo(() => new Set(projects.filter((p) => p.pinVerifier || p.protectedBlob).map((p) => p.id)), [projects]);
  const files = useMemo(() => recentArtifacts(artifacts, locked, 5), [artifacts, locked]);
  const imageName = downloadedImageModels.find((m) => m.id === activeImageModelId)?.name;
  const hasText = !!activeTextModel || !!activeRemoteTextModelId;

  const quickActions: Array<{ id: string; label: string; icon: string; onPress: () => void }> = [
    { id: 'new-chat', label: 'New chat', icon: 'plus', onPress: () => navigation.navigate('Chat') },
    { id: 'new-project', label: 'New project', icon: 'folder', onPress: () => navigation.navigate('ProjectEdit', {}) },
    { id: 'models', label: 'Models', icon: 'cpu', onPress: () => navigation.navigate('ModelsTab') },
    { id: 'documents', label: 'Documents', icon: 'file-text', onPress: () => navigation.navigate('DocumentsWorkspace') },
    { id: 'tools', label: 'Tools', icon: 'grid', onPress: () => navigation.navigate('ToolsLibrary') },
    { id: 'settings', label: 'Settings', icon: 'settings', onPress: () => navigation.navigate('SettingsTab') },
  ];

  return (
    <View style={[styles.fill, { backgroundColor: colors.background }]} testID="desktop-home">
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Text style={[styles.title, { color: colors.text }]}>Atlantis</Text>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Search chats, projects and settings" onPress={() => navigation.navigate('Search')}
            style={[styles.iconButton, { borderColor: colors.border }]} testID="desktop-home-search">
            <Icon name="search" size={15} color={colors.textSecondary} />
          </TouchableOpacity>
        </View>

        <View style={styles.quickRow}>
          {quickActions.map((a) => (
            <TouchableOpacity key={a.id} accessibilityRole="button" accessibilityLabel={a.label} onPress={a.onPress}
              style={[styles.quick, { backgroundColor: colors.surface, borderColor: colors.border }]} testID={`desktop-home-${a.id}`}>
              <Icon name={a.icon} size={14} color={colors.primary} />
              <Text style={[styles.quickText, { color: colors.text }]}>{a.label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <View style={[styles.columns, twoColumns && styles.columnsWide]}>
          <View style={styles.column}>
            <Panel title="Models" testID="desktop-home-models-panel">
              <Text style={[styles.rowTitle, { color: colors.text }]} numberOfLines={1}>
                {hasText ? `${modelName}${isRemote ? ' (remote)' : ''}` : 'No text model loaded'}
              </Text>
              <Text style={[styles.meta, { color: colors.textMuted }]} numberOfLines={1}>
                {`${downloadedModels.length} text installed · Image: ${imageName ?? 'none'}`}
              </Text>
              <TouchableOpacity accessibilityRole="button" onPress={() => navigation.navigate('ModelsTab')}
                style={[styles.smallButton, { borderColor: colors.border }]} testID="desktop-home-choose-model">
                <Text style={[styles.smallButtonText, { color: colors.primary }]}>{hasText ? 'Change model' : 'Choose model'}</Text>
              </TouchableOpacity>
            </Panel>

            <Panel title="Recent chats" action="All chats" onAction={() => navigation.navigate('ChatsTab')} testID="desktop-home-chats-panel">
              {chats.length === 0 ? <Text style={[styles.empty, { color: colors.textMuted }]}>No chats yet.</Text> : chats.map((c) => (
                <TouchableOpacity key={c.id} accessibilityRole="button" onPress={() => navigation.navigate('Chat', { conversationId: c.id })}
                  style={styles.row} testID={`desktop-home-chat-${c.id}`}>
                  <Icon name="message-square" size={13} color={colors.textMuted} />
                  <Text style={[styles.rowTitle, styles.grow, { color: colors.text }]} numberOfLines={1}>{c.title || 'Untitled chat'}</Text>
                  <Text style={[styles.meta, { color: colors.textMuted }]}>{new Date(c.updatedAt).toLocaleDateString()}</Text>
                </TouchableOpacity>
              ))}
            </Panel>

            <Panel title="Projects" action="All projects" onAction={() => navigation.navigate('ProjectsTab')} testID="desktop-home-projects-panel">
              {recentProjectList.length === 0 ? <Text style={[styles.empty, { color: colors.textMuted }]}>No projects yet.</Text> : recentProjectList.map((p) => (
                <TouchableOpacity key={p.id} accessibilityRole="button" onPress={() => navigation.navigate('ProjectDetail', { projectId: p.id })}
                  style={styles.row} testID={`desktop-home-project-${p.id}`}>
                  <Icon name={projectType(p.kind).icon} size={13} color={colors.textMuted} />
                  <Text style={[styles.rowTitle, styles.grow, { color: colors.text }]} numberOfLines={1}>{p.pinVerifier ? 'Protected project' : p.name}</Text>
                  <Text style={[styles.meta, { color: colors.textMuted }]}>{projectType(p.kind).name}</Text>
                </TouchableOpacity>
              ))}
            </Panel>
          </View>

          <View style={styles.column}>
            <Panel title="Working on" action="Task center" onAction={() => navigation.navigate('TaskCenter')} testID="desktop-home-tasks-panel">
              {openWork.length === 0 ? <Text style={[styles.empty, { color: colors.textMuted }]}>Nothing is running.</Text> : openWork.map((t) => (
                <TouchableOpacity key={t.id} accessibilityRole="button" onPress={() => navigation.navigate('TaskCenter')} style={styles.row} testID={`desktop-home-task-${t.id}`}>
                  <Icon name={t.status === 'failed' ? 'alert-circle' : t.status === 'running' ? 'loader' : 'clock'} size={13} color={t.status === 'failed' ? colors.error : colors.textMuted} />
                  <Text style={[styles.rowTitle, styles.grow, { color: colors.text }]} numberOfLines={1}>{displayTitle(t)}</Text>
                  <Text style={[styles.meta, { color: colors.textMuted }]}>{TASK_LABEL[t.status] ?? t.status}</Text>
                </TouchableOpacity>
              ))}
            </Panel>

            <Panel title="Recent files" action="All files" onAction={() => navigation.navigate('Artifacts')} testID="desktop-home-files-panel">
              {files.length === 0 ? <Text style={[styles.empty, { color: colors.textMuted }]}>No documents or code yet.</Text> : files.map((a) => (
                <TouchableOpacity key={a.id} accessibilityRole="button" onPress={() => navigation.navigate('Artifacts', { artifactId: a.id })}
                  style={styles.row} testID={`desktop-home-file-${a.id}`}>
                  <Icon name={a.format === 'code' ? 'code' : a.format === 'csv' ? 'grid' : 'file-text'} size={13} color={colors.textMuted} />
                  <Text style={[styles.rowTitle, styles.grow, { color: colors.text }]} numberOfLines={1}>{a.title}</Text>
                  <Text style={[styles.meta, { color: colors.textMuted }]}>{a.format === 'code' ? 'Code' : a.format.toUpperCase()}</Text>
                </TouchableOpacity>
              ))}
            </Panel>

            <Panel title="Explore" testID="desktop-home-explore-panel">
              {[
                { id: 'code', label: 'Code workspace', icon: 'code', screen: 'CodeWorkspace' },
                { id: 'widgets', label: 'Widgets', icon: 'layout', screen: 'WidgetStudio' },
                { id: 'library', label: 'Knowledge base', icon: 'book-open', screen: 'Knowledge' },
                { id: 'schedule', label: 'Scheduled and overnight', icon: 'clock', screen: 'Schedule' },
              ].filter((i) => isScreenShown(i.screen)).map((i) => (
                <TouchableOpacity key={i.id} accessibilityRole="button" onPress={() => navigation.navigate(i.screen)} style={styles.row} testID={`desktop-home-explore-${i.id}`}>
                  <Icon name={i.icon} size={13} color={colors.textMuted} />
                  <Text style={[styles.rowTitle, styles.grow, { color: colors.text }]} numberOfLines={1}>{i.label}</Text>
                </TouchableOpacity>
              ))}
            </Panel>
          </View>
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { padding: SPACING.lg, paddingBottom: SPACING.xl },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: SPACING.md },
  title: { ...TYPOGRAPHY.h3 },
  iconButton: { width: SIZES.pointerTarget, height: SIZES.pointerTarget, borderWidth: 1, borderRadius: 4, alignItems: 'center', justifyContent: 'center' },
  quickRow: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs, marginBottom: SPACING.md },
  quick: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: SIZES.pointerTarget, paddingHorizontal: SPACING.sm, borderWidth: 1, borderRadius: 4 },
  quickText: { ...TYPOGRAPHY.bodySmall },
  columns: { gap: SPACING.md },
  columnsWide: { flexDirection: 'row', alignItems: 'flex-start' },
  column: { flex: 1, gap: SPACING.md, minWidth: 0 },
  panel: { borderWidth: 1, borderRadius: 6, padding: SPACING.md },
  panelHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: SPACING.xs },
  panelTitle: { ...TYPOGRAPHY.meta, textTransform: 'uppercase' },
  panelAction: { minHeight: 24, justifyContent: 'center', paddingHorizontal: SPACING.xs },
  link: { ...TYPOGRAPHY.meta },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, minHeight: SIZES.pointerTarget },
  rowTitle: { ...TYPOGRAPHY.bodySmall },
  grow: { flex: 1 },
  meta: { ...TYPOGRAPHY.metaSmall },
  empty: { ...TYPOGRAPHY.bodySmall, paddingVertical: SPACING.xs },
  smallButton: { alignSelf: 'flex-start', borderWidth: 1, borderRadius: 4, minHeight: SIZES.pointerTarget, justifyContent: 'center', paddingHorizontal: SPACING.sm, marginTop: SPACING.xs },
  smallButtonText: { ...TYPOGRAPHY.meta },
});

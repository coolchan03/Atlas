/**
 * The Windows app's Home: a compact bento dashboard instead of the phone launcher. A small title line, a slim row of
 * quick actions, a strip of counts, and plain panels (models, recent chats, projects, running work, recent files and
 * explore) that reflow into one, two or three columns from the window width. Density comes from smaller type, 8-point
 * spacing, smaller controls and subtle borders; the content is the same data the phone Home reads. The phone Home is
 * never replaced by this screen.
 */
import React, { useMemo } from 'react';
import {
  Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions, type PressableStateCallbackType,
} from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { FONT_SIZE, TYPOGRAPHY } from '../constants';
import { useAppStore, useChatStore, useRemoteServerStore, useProjectStore } from '../stores';
import { useActiveTextModel } from '../hooks/useActiveTextModel';
import { projectType } from '../projects/projectTypes';
import { useTasks, displayTitle } from '../tasks/taskRegistry';
import { useArtifacts } from '../artifacts/store';
import { recentArtifacts, recentProjects, unfinishedTasks } from '../screens/HomeScreen/homeSections';
import { isScreenShown } from '../platform/featureSupport';
import { A11Y, SIZES } from '../design/tokens';
import {
  DENSE_GAP, DENSE_ROW_MIN_HEIGHT, SPACE, TABULAR_NUMS, bentoCellBasis, desktopBentoColumns,
} from '../design/platformMetrics';

type Nav = { navigate: (screen: string, params?: object) => void };
type PressState = PressableStateCallbackType & { hovered?: boolean; focused?: boolean };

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
          <Pressable accessibilityRole="button" accessibilityLabel={action} onPress={onAction} focusable
            style={({ focused, hovered }: PressState) => [
              styles.panelAction,
              { borderColor: focused ? colors.borderFocus : 'transparent' },
              hovered && { backgroundColor: colors.surfaceHover },
            ]} testID={`${testID}-action`}>
            <Text style={[styles.link, { color: colors.primary }]}>{action}</Text>
          </Pressable>
        ) : null}
      </View>
      {children}
    </View>
  );
};

/** One dense desktop list row with hover and focus feedback (mouse, keyboard and touch all reach it). */
const RowButton: React.FC<{
  icon: string; label: string; meta?: string; onPress: () => void; testID: string; iconColor?: string; metaTabular?: boolean;
}> = ({ icon, label, meta, onPress, testID, iconColor, metaTabular = true }) => {
  const { colors } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} focusable
      style={({ pressed, hovered, focused }: PressState) => [
        styles.row,
        { borderColor: focused ? colors.borderFocus : 'transparent' },
        (pressed || hovered) && { backgroundColor: colors.surfaceHover },
      ]} testID={testID}>
      <Icon name={icon} size={SIZES.icon.sm - 3} color={iconColor ?? colors.textMuted} />
      <Text style={[styles.rowTitle, styles.grow, { color: colors.text }]} numberOfLines={1}>{label}</Text>
      {meta ? <Text style={[styles.meta, metaTabular && TABULAR_NUMS, { color: colors.textMuted }]} numberOfLines={1}>{meta}</Text> : null}
    </Pressable>
  );
};

const TASK_LABEL: Record<string, string> = { running: 'Running', queued: 'Waiting', failed: 'Failed', interrupted: 'Stopped' };

export const DesktopHomeScreen: React.FC<{ navigation: Nav }> = ({ navigation }) => {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const columns = desktopBentoColumns(width);
  const basis = bentoCellBasis(columns);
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

  const metrics = [
    { id: 'chats', label: 'Chats', value: conversations.length },
    { id: 'projects', label: 'Projects', value: projects.length },
    { id: 'work', label: 'Open work', value: openWork.length },
    { id: 'files', label: 'Files', value: artifacts.length },
  ];

  const quickActions: Array<{ id: string; label: string; icon: string; onPress: () => void }> = [
    { id: 'new-chat', label: 'New chat', icon: 'plus', onPress: () => navigation.navigate('Chat') },
    { id: 'new-project', label: 'New project', icon: 'folder', onPress: () => navigation.navigate('ProjectEdit', {}) },
    { id: 'models', label: 'Models', icon: 'cpu', onPress: () => navigation.navigate('ModelsTab') },
    { id: 'documents', label: 'Documents', icon: 'file-text', onPress: () => navigation.navigate('DocumentsWorkspace') },
    { id: 'tools', label: 'Tools', icon: 'grid', onPress: () => navigation.navigate('ToolsLibrary') },
    { id: 'settings', label: 'Settings', icon: 'settings', onPress: () => navigation.navigate('SettingsTab') },
  ];

  const panels: React.ReactNode[] = [
    <Panel key="models" title="Models" testID="desktop-home-models-panel">
      <Text style={[styles.rowTitle, { color: colors.text }]} numberOfLines={1}>
        {hasText ? `${modelName}${isRemote ? ' (remote)' : ''}` : 'No text model loaded'}
      </Text>
      <Text style={[styles.meta, TABULAR_NUMS, { color: colors.textMuted }]} numberOfLines={1}>
        {`${downloadedModels.length} text installed · Image: ${imageName ?? 'none'}`}
      </Text>
      <Pressable accessibilityRole="button" onPress={() => navigation.navigate('ModelsTab')} focusable
        style={({ pressed, focused, hovered }: PressState) => [
          styles.smallButton,
          { borderColor: focused ? colors.borderFocus : colors.border },
          (pressed || hovered) && { backgroundColor: colors.surfaceHover },
        ]} testID="desktop-home-choose-model">
        <Text style={[styles.smallButtonText, { color: colors.primary }]}>{hasText ? 'Change model' : 'Choose model'}</Text>
      </Pressable>
    </Panel>,

    <Panel key="chats" title="Recent chats" action="All chats" onAction={() => navigation.navigate('ChatsTab')} testID="desktop-home-chats-panel">
      {chats.length === 0 ? <Text style={[styles.empty, { color: colors.textMuted }]}>No chats yet.</Text> : chats.map((c) => (
        <RowButton key={c.id} icon="message-square" label={c.title || 'Untitled chat'} meta={new Date(c.updatedAt).toLocaleDateString()}
          onPress={() => navigation.navigate('Chat', { conversationId: c.id })} testID={`desktop-home-chat-${c.id}`} />
      ))}
    </Panel>,

    <Panel key="projects" title="Projects" action="All projects" onAction={() => navigation.navigate('ProjectsTab')} testID="desktop-home-projects-panel">
      {recentProjectList.length === 0 ? <Text style={[styles.empty, { color: colors.textMuted }]}>No projects yet.</Text> : recentProjectList.map((p) => (
        <RowButton key={p.id} icon={projectType(p.kind).icon} label={p.pinVerifier ? 'Protected project' : p.name} meta={projectType(p.kind).name}
          metaTabular={false} onPress={() => navigation.navigate('ProjectDetail', { projectId: p.id })} testID={`desktop-home-project-${p.id}`} />
      ))}
    </Panel>,

    <Panel key="work" title="Working on" action="Task center" onAction={() => navigation.navigate('TaskCenter')} testID="desktop-home-tasks-panel">
      {openWork.length === 0 ? <Text style={[styles.empty, { color: colors.textMuted }]}>Nothing is running.</Text> : openWork.map((t) => (
        <RowButton key={t.id} icon={t.status === 'failed' ? 'alert-circle' : t.status === 'running' ? 'loader' : 'clock'}
          iconColor={t.status === 'failed' ? colors.error : colors.textMuted} label={displayTitle(t)} meta={TASK_LABEL[t.status] ?? t.status}
          metaTabular={false} onPress={() => navigation.navigate('TaskCenter')} testID={`desktop-home-task-${t.id}`} />
      ))}
    </Panel>,

    <Panel key="files" title="Recent files" action="All files" onAction={() => navigation.navigate('Artifacts')} testID="desktop-home-files-panel">
      {files.length === 0 ? <Text style={[styles.empty, { color: colors.textMuted }]}>No documents or code yet.</Text> : files.map((a) => (
        <RowButton key={a.id} icon={a.format === 'code' ? 'code' : a.format === 'csv' ? 'grid' : 'file-text'} label={a.title}
          meta={a.format === 'code' ? 'Code' : a.format.toUpperCase()} metaTabular={false}
          onPress={() => navigation.navigate('Artifacts', { artifactId: a.id })} testID={`desktop-home-file-${a.id}`} />
      ))}
    </Panel>,

    <Panel key="explore" title="Explore" testID="desktop-home-explore-panel">
      {[
        { id: 'code', label: 'Code workspace', icon: 'code', screen: 'CodeWorkspace' },
        { id: 'widgets', label: 'Widgets', icon: 'layout', screen: 'WidgetStudio' },
        { id: 'library', label: 'Knowledge base', icon: 'book-open', screen: 'Knowledge' },
        { id: 'schedule', label: 'Scheduled and overnight', icon: 'clock', screen: 'Schedule' },
      ].filter((i) => isScreenShown(i.screen)).map((i) => (
        <RowButton key={i.id} icon={i.icon} label={i.label} metaTabular={false}
          onPress={() => navigation.navigate(i.screen)} testID={`desktop-home-explore-${i.id}`} />
      ))}
    </Panel>,
  ];

  return (
    <View style={[styles.fill, { backgroundColor: colors.background }]} testID="desktop-home">
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Text style={[styles.title, { color: colors.text }]}>Atlantis</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Search chats, projects and settings" onPress={() => navigation.navigate('Search')} focusable
            style={({ focused, hovered }: PressState) => [
              styles.iconButton,
              { borderColor: focused ? colors.borderFocus : colors.border },
              hovered && { backgroundColor: colors.surfaceHover },
            ]} testID="desktop-home-search">
            <Icon name="search" size={SIZES.icon.sm - 1} color={colors.textSecondary} />
          </Pressable>
        </View>

        <View style={styles.quickRow}>
          {quickActions.map((a) => (
            <Pressable key={a.id} accessibilityRole="button" accessibilityLabel={a.label} onPress={a.onPress} focusable
              style={({ pressed, focused, hovered }: PressState) => [
                styles.quick,
                { backgroundColor: colors.surface, borderColor: focused ? colors.borderFocus : colors.border },
                (pressed || hovered) && { backgroundColor: colors.surfaceHover },
              ]} testID={`desktop-home-${a.id}`}>
              <Icon name={a.icon} size={SIZES.icon.sm - 2} color={colors.primary} />
              <Text style={[styles.quickText, { color: colors.text }]}>{a.label}</Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.metrics} testID="desktop-home-metrics">
          {metrics.map((m) => (
            <View key={m.id} accessibilityLabel={`${m.label}: ${m.value}`} style={[styles.metric, { backgroundColor: colors.surface, borderColor: colors.border }]} testID={`desktop-home-metric-${m.id}`}>
              <Text style={[styles.metricValue, TABULAR_NUMS, { color: colors.text }]}>{m.value}</Text>
              <Text style={[styles.metricLabel, { color: colors.textMuted }]} numberOfLines={1}>{m.label}</Text>
            </View>
          ))}
        </View>

        <View style={[styles.grid, columns > 1 && styles.gridRow]} testID="desktop-home-grid">
          {panels.map((panel, index) => (
            <View key={index} style={[styles.cell, basis]} testID={`desktop-home-cell-${index}`}>
              {panel}
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
};

// 8-point rhythm: screen padding 24/32, section and panel gaps 16, panel padding 16, quick controls 8 px gap and 16 px
// side padding. Dense desktop list rows use the 32 px mouse pointer minimum height, a 4 px vertical rhythm inside the
// panel and a 2 px focus border that is transparent until focused (documented compact-row exception).
const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { padding: SPACE.x3, paddingBottom: SPACE.x4 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: SPACE.x2 },
  title: { ...TYPOGRAPHY.h3, fontSize: FONT_SIZE.heading, letterSpacing: -0.4 },
  iconButton: { width: SIZES.pointerTarget, height: SIZES.pointerTarget, borderWidth: 1, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  quickRow: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACE.x1, marginBottom: SPACE.x2 },
  quick: {
    flexDirection: 'row', alignItems: 'center', gap: SPACE.x1, minHeight: SIZES.pointerTarget,
    paddingHorizontal: SPACE.x2, borderWidth: 1, borderRadius: 6,
  },
  quickText: { ...TYPOGRAPHY.bodySmall },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACE.x2, marginBottom: SPACE.x2 },
  metric: { flexGrow: 1, flexBasis: '18%', minWidth: 112, borderWidth: 1, borderRadius: 8, padding: SPACE.x2, gap: DENSE_GAP },
  metricValue: { ...TYPOGRAPHY.h2, fontSize: FONT_SIZE.heading, letterSpacing: -0.3 },
  metricLabel: { ...TYPOGRAPHY.meta, letterSpacing: 0.2 },
  grid: { gap: SPACE.x2 },
  gridRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start' },
  cell: { minWidth: 0 },
  panel: { borderWidth: 1, borderRadius: 8, padding: SPACE.x2 },
  panelHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: SPACE.x1, minHeight: SIZES.pointerTarget },
  panelTitle: { ...TYPOGRAPHY.meta, textTransform: 'uppercase', letterSpacing: 0.4 },
  panelAction: {
    minHeight: SIZES.pointerTarget, justifyContent: 'center', paddingHorizontal: SPACE.x1, borderRadius: 4,
    borderWidth: A11Y.focusRingWidth,
  },
  link: { ...TYPOGRAPHY.meta },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: SPACE.x1, minHeight: DENSE_ROW_MIN_HEIGHT,
    paddingHorizontal: SPACE.x1, borderRadius: 4, borderWidth: A11Y.focusRingWidth,
  },
  rowTitle: { ...TYPOGRAPHY.bodySmall },
  grow: { flex: 1 },
  meta: { ...TYPOGRAPHY.metaSmall },
  empty: { ...TYPOGRAPHY.bodySmall, paddingVertical: SPACE.x1 },
  smallButton: {
    alignSelf: 'flex-start', borderWidth: 1, borderRadius: 4, minHeight: SIZES.pointerTarget,
    justifyContent: 'center', paddingHorizontal: SPACE.x2, marginTop: SPACE.x1,
  },
  smallButtonText: { ...TYPOGRAPHY.meta },
});

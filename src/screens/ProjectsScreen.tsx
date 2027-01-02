import React, { useState } from 'react';
import { useWideLayout } from '../hooks/useWideLayout';
import {
  View,
  Text,
  FlatList,
  TextInput,
  TouchableOpacity,
  Platform, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, CompositeNavigationProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import Icon from 'react-native-vector-icons/Feather';
import { AttachStep } from 'react-native-spotlight-tour';
import { AppTopHeader } from '../components/AppTopHeader';
import { FloatingAddButton } from '../components/FloatingAddButton';
import { useShellNav } from '../design/useShellNav';
import { CustomAlert, showAlert, hideAlert, AlertState, initialAlertState } from '../components/CustomAlert';
import { AppSheet } from '../components/AppSheet';
import { PhoneActionList, type PhoneAction } from '../phone/PhoneActionSheet';
import { useFocusTrigger } from '../hooks/useFocusTrigger';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors, ThemeShadows } from '../theme';
import { TYPOGRAPHY, SPACING } from '../constants';
import { SIZES } from '../design/tokens';
import { useProjectStore, useChatStore } from '../stores';
import { deleteProjectWithUndo } from '../projects/undoProjectDelete';
import { Project } from '../types';
import { listRows, searchProjects, type Row } from '../stores/projectTree';
import { projectPaneLayout } from '../projects/projectLayout';
import { RootStackParamList, MainTabParamList } from '../navigation/types';
import { ProjectPreviewPane } from '../projects/ProjectPreviewPane';
import { ProjectsEmptyState } from '../projects/ProjectsEmptyState';
import { ProjectRow } from '../projects/ProjectRow';
import { ConnectButton } from '../connect/ConnectButton';

type NavigationProp = CompositeNavigationProp<
  BottomTabNavigationProp<MainTabParamList, 'ProjectsTab'>,
  NativeStackNavigationProp<RootStackParamList>
>;

/** The folder path shown under a project row only when a search is active and the project sits inside a folder. */
const searchPathText = (pathText?: string): string | undefined => (pathText && pathText.includes(' / ') ? pathText : undefined);
const NON_DESKTOP_FAB_STYLE = { bottom: 88 };
const archivedToggleLabel = (showArchived: boolean, count: number): string => {
  if (showArchived) return 'Show current projects';
  return count ? `Archived projects (${count})` : 'Archived projects';
};

/** Pinned first, then by name or by the latest change. */
const projectOrder = (byName: boolean) => (a: Project, b: Project) =>
  Number(!!b.isPinned) - Number(!!a.isPinned) || (byName ? a.name.localeCompare(b.name) : b.updatedAt.localeCompare(a.updatedAt));

function SortToggle({ byName, onPress, style, color }: { byName: boolean; onPress: () => void; style: object; color: string }) {
  return (
    <TouchableOpacity onPress={onPress} accessibilityRole="button" accessibilityLabel={byName ? 'Sorted by name. Sort by latest' : 'Sorted by latest. Sort by name'} testID="projects-sort" style={style}>
      <Icon name={byName ? 'type' : 'clock'} size={16} color={color} />
    </TouchableOpacity>
  );
}

export const ProjectsScreen: React.FC<{ embedded?: boolean; /** A control after New (the phone's More actions). */ headerAccessory?: React.ReactNode }> = ({ embedded = false, headerAccessory }) => {
  const navigation = useNavigation<NavigationProp>();
  const focusTrigger = useFocusTrigger();
  const { colors } = useTheme();
  const wide = useWideLayout(1400);
  const shell = useShellNav();
  // The room this screen really has (a desktop split pane can be far narrower than the window). A list beside a preview
  // needs the list's width plus a readable preview; below that the preview would shrink to a sliver, so show the list alone.
  const [roomWidth, setRoomWidth] = useState(0);
  const split = projectPaneLayout(roomWidth).split;
  const styles = useThemedStyles(createStyles);
  const { projects: everyProject, updateProject } = useProjectStore();
  // Learn a language has its own tab and screen: its chats are reached from there.
  const projects = everyProject.filter((p) => p.course !== 'language');
  const { conversations } = useChatStore();
  const [showArchived, setShowArchived] = useState(false);
  const archivedCount = projects.filter((p) => !!p.isArchived).length;
  const visibleProjects = projects.filter((p) => !!p.isArchived === showArchived);
  const [alertState, setAlertState] = useState<AlertState>(initialAlertState);
  // Folders (projects with projects inside) open and close with a tap, and show what is inside them.
  const [openFolders, setOpenFolders] = useState<Set<string>>(new Set());
  const [menuProject, setMenuProject] = useState<Project | null>(null);
  const toggleFolder = (id: string) => setOpenFolders((s) => { const next = new Set(s); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  // Search looks inside every folder at any depth, even folders that are closed (audit E05).
  const [query, setQuery] = useState('');
  const searching = query.trim().length > 0;
  const [byName, setByName] = useState(false);
  const hits = searching ? searchProjects(visibleProjects, query) : [];
  const searchPaths = new Map<string, string>(hits.map((hit): [string, string] => [hit.project.id, hit.path.join(' / ')]));
  const rows: Row<Project>[] = searching
    ? hits.map((hit) => ({ project: hit.project, depth: 0, folder: false, open: false }))
    : listRows(visibleProjects, openFolders, projectOrder(byName));

  // Get chat count for a project
  const getChatCount = (projectId: string) => {
    return conversations.filter((c) => c.projectId === projectId).length;
  };

  // Wide windows (1000 or more across) show the clicked project in a pane beside the list; phones open it.
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const openProject = (project: Project) => navigation.navigate('ProjectDetail', { projectId: project.id });
  const handleProjectPress = (project: Project) => {
    if (split) setSelectedId(project.id);
    else openProject(project);
  };

  const handleDeleteProject = (project: Project) => {
    setAlertState(showAlert(
      'Delete Project',
      projects.some((p) => p.parentId === project.id)
        ? `Delete "${project.name}"? It has projects inside it: they move up one level and keep their own documents, but the documents kept in "${project.name}" itself (which they use too) are deleted. Chats are not deleted.`
        : `Delete "${project.name}"? This will not delete the chats associated with this project.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            setAlertState(hideAlert());
            deleteProjectWithUndo(project.id);
          },
        },
      ]
    ));
  };

  const toggleArchive = (project: Project) => {
    try { updateProject(project.id, { isArchived: !project.isArchived }); }
    catch (error: any) { setAlertState(showAlert('Cannot archive project', String(error?.message || error))); }
  };

  const handleNewProject = () => {
    navigation.navigate('ProjectEdit', {});
  };

  const togglePin = (project: Project) => {
    try { updateProject(project.id, { isPinned: !project.isPinned }); }
    catch (error: any) { setAlertState(showAlert('Cannot pin project', String(error?.message || error))); }
  };

  /** Long-press actions for a project row. */
  const projectActions = (project: Project): PhoneAction[] => [
    { id: 'open', label: 'Open', icon: 'folder', onPress: () => handleProjectPress(project) },
    { id: 'edit', label: 'Edit', icon: 'edit-2', onPress: () => navigation.navigate('ProjectEdit', { projectId: project.id }) },
    { id: 'pin', label: project.isPinned ? 'Unpin' : 'Pin', icon: 'star', onPress: () => togglePin(project) },
    { id: 'archive', label: project.isArchived ? 'Unarchive' : 'Archive', icon: 'archive', onPress: () => toggleArchive(project) },
    { id: 'delete', label: 'Delete', icon: 'trash-2', onPress: () => handleDeleteProject(project) },
  ];

  const renderProject = ({ item: row, index }: { item: Row<Project>; index: number }) => {
    const item = row.project;
    return (
      <ProjectRow row={row} index={index} chatCount={getChatCount(item.id)}
        inside={projects.filter((p) => p.parentId === item.id).length}
        pathText={searchPathText(searching ? searchPaths.get(item.id) : undefined)}
        selected={split && item.id === selectedId} focusTrigger={focusTrigger} colors={colors} styles={styles}
        onPress={handleProjectPress} onLongPress={setMenuProject} onPin={togglePin}
        onArchive={toggleArchive} onDelete={handleDeleteProject} onToggleFolder={toggleFolder} />
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={embedded ? [] : ['top']}>
      {shell.kind === 'phone' ? (
        <AppTopHeader title="Projects" testID="projects-top-header" actions={headerAccessory} />
      ) : (
        <View style={styles.header}>
          <Text accessibilityRole="header" style={[styles.title, staticStyles.fill]}>Projects</Text>
          {headerAccessory}
          <ConnectButton />
        </View>
      )}

      <Text style={styles.subtitle}>
        Projects group related chats with shared context and instructions.
      </Text>

      <TouchableOpacity style={styles.archivedToggle} onPress={() => setShowArchived((v) => !v)} accessibilityRole="button"
        accessibilityLabel={showArchived ? 'Show current projects' : 'Show archived projects'} testID="projects-archived-toggle">
        <Icon name={showArchived ? 'inbox' : 'archive'} size={15} color={colors.primary} />
        <Text style={[styles.archivedToggleText, { color: colors.primary }]}>
          {archivedToggleLabel(showArchived, archivedCount)}
        </Text>
      </TouchableOpacity>

      {visibleProjects.length > 0 && (
        <View style={[styles.searchBar, { borderColor: colors.border, backgroundColor: colors.surface }]}>
          <Icon name="search" size={16} color={colors.textMuted} />
          <TextInput
            testID="projects-search"
            value={query}
            onChangeText={setQuery}
            placeholder="Search projects and folders"
            placeholderTextColor={colors.textMuted}
            style={[styles.searchInput, { color: colors.text }]}
            accessibilityLabel="Search projects and folders"
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
          />
          {query.length > 0 && (
            <TouchableOpacity onPress={() => setQuery('')} accessibilityRole="button" accessibilityLabel="Clear project search" testID="projects-search-clear" style={styles.searchClear}>
              <Icon name="x" size={16} color={colors.textMuted} />
            </TouchableOpacity>
          )}
          <SortToggle byName={byName} onPress={() => setByName(!byName)} style={styles.searchClear} color={colors.textMuted} />
        </View>
      )}

      {visibleProjects.length === 0 ? (
        <ProjectsEmptyState showArchived={showArchived} focusTrigger={focusTrigger} onCreate={handleNewProject} />
      ) : (
        <View testID="projects-body" onLayout={(e) => setRoomWidth(Math.round(e.nativeEvent.layout.width))} style={split ? [staticStyles.split, wide.column] : [staticStyles.fill, wide.column]}>
          {searching && rows.length === 0 ? (
            <View style={styles.searchEmpty} testID="projects-search-empty">
              <Text style={styles.searchEmptyText}>No projects match &quot;{query.trim()}&quot;. Check the spelling, or clear the search to see every folder.</Text>
            </View>
          ) : (
            <FlatList
              style={split ? staticStyles.listPane : undefined}
              data={rows}
              renderItem={renderProject}
              keyExtractor={(row) => row.project.id}
              extraData={[openFolders, selectedId, searching, query, byName]}
              contentContainerStyle={styles.list}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              removeClippedSubviews={Platform.OS !== 'android'}
            />
          )}
          {split && !(searching && rows.length === 0) && (
            <ProjectPreviewPane project={projects.find((p) => p.id === selectedId) ?? null} conversations={conversations}
              onOpenProject={openProject} onOpenChat={(conversationId) => navigation.navigate('Chat', { conversationId })} />
          )}
        </View>
      )}
      <AttachStep index={7}>
        <FloatingAddButton onPress={handleNewProject} label="New project" testID="new-project-fab"
          style={shell.kind === 'desktop' ? undefined : NON_DESKTOP_FAB_STYLE} />
      </AttachStep>
      <AppSheet visible={!!menuProject} onClose={() => setMenuProject(null)} enableDynamicSizing title={menuProject?.name}>
        <PhoneActionList actions={menuProject ? projectActions(menuProject) : []} onDone={() => setMenuProject(null)} />
      </AppSheet>
      <CustomAlert {...alertState} onClose={() => setAlertState(hideAlert())} />
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors, shadows: ThemeShadows) => ({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  swipeableContainer: {
    overflow: 'visible' as const,
  },
  pinButton: {
    minWidth: 36,
    minHeight: SIZES.touchTarget,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  header: {
    flexDirection: 'row' as const,
    justifyContent: 'space-between' as const,
    alignItems: 'center' as const,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
    ...shadows.small,
    zIndex: 1,
  },
  title: {
    ...TYPOGRAPHY.h2,
    color: colors.text,
  },
  subtitle: {
    ...TYPOGRAPHY.bodySmall,
    color: colors.textSecondary,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.sm,
  },
  searchBar: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: SPACING.sm,
    minHeight: SIZES.touchTarget,
    marginHorizontal: SPACING.lg,
    marginBottom: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    borderWidth: 1,
    borderRadius: 10,
  },
  searchInput: {
    flex: 1,
    ...TYPOGRAPHY.bodySmall,
    paddingVertical: SPACING.xs,
  },
  searchClear: {
    minWidth: SIZES.touchTarget,
    minHeight: SIZES.touchTarget,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  searchEmpty: {
    flex: 1,
    padding: SPACING.lg,
  },
  searchEmptyText: {
    ...TYPOGRAPHY.bodySmall,
    color: colors.textSecondary,
  },
  projectPath: {
    ...TYPOGRAPHY.meta,
    color: colors.textMuted,
    marginTop: 1,
  },
  archivedToggle: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    alignSelf: 'flex-start' as const,
    gap: SPACING.xs,
    marginHorizontal: SPACING.lg,
    marginBottom: SPACING.sm,
    minHeight: SIZES.touchTarget,
    paddingVertical: SPACING.xs,
  },
  archivedToggleText: {
    ...TYPOGRAPHY.bodySmall,
  },
  list: {
    padding: SPACING.lg,
    paddingTop: SPACING.lg,
    paddingBottom: 96,
  },
  projectItemSelected: { borderWidth: 1, borderColor: colors.primary },
  projectItem: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    minHeight: SIZES.touchTarget + 8,
    backgroundColor: colors.surface,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 2,
    borderRadius: 10,
    marginBottom: SPACING.md,
    ...shadows.small,
  },
  folderToggle: {
    minWidth: 32,
    minHeight: SIZES.touchTarget,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  projectIcon: {
    width: 24,
    height: 24,
    borderRadius: 4,
    backgroundColor: colors.surfaceLight,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    marginRight: SPACING.sm,
  },
  projectIconText: {
    ...TYPOGRAPHY.meta,
    color: colors.textMuted,
  },
  projectContent: {
    flex: 1,
    minWidth: 0,
  },
  projectNameRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
  },
  projectName: {
    ...TYPOGRAPHY.bodySmall,
    color: colors.text,
    fontWeight: '400' as const,
    flexShrink: 1,
  },
  projectDescription: {
    ...TYPOGRAPHY.meta,
    color: colors.textSecondary,
    marginTop: 1,
  },
  chatCountTag: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 3,
    backgroundColor: colors.surfaceLight,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    marginLeft: SPACING.sm,
    flexShrink: 0,
  },
  chatCountText: {
    ...TYPOGRAPHY.metaSmall,
    color: colors.textMuted,
  },
});

/** The list pane (420) plus a preview wide enough to read (about 320) and the screen's side padding. */

const staticStyles = StyleSheet.create({
  fill: { flex: 1 },
  split: { flex: 1, flexDirection: 'row', paddingHorizontal: SPACING.md },
  listPane: { flexGrow: 0, flexBasis: 420, flexShrink: 0 },
});

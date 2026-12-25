/**
 * The Projects list in the Windows sidebar: shown under the destination tabs while the person is in Projects or on a
 * project page. New project, every project (folders first, children keep their parent's look), and All projects.
 */
import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useProjectStore } from '../stores/projectStore';
import { projectType } from '../projects/projectTypes';
import { navigationRef } from '../utils/navigationRef';

const open = (screen: string, params?: object): void => {
  if (navigationRef.isReady()) navigationRef.navigate(screen, params);
};

export const ProjectsSidebar: React.FC = () => {
  const { colors } = useTheme();
  const projects = useProjectStore((s) => s.projects);
  const folders = useMemo(() => new Set(projects.map((p) => p.parentId).filter((id): id is string => !!id)), [projects]);
  const sorted = useMemo(() => [...projects].sort((a, b) => {
    const af = folders.has(a.id) ? 0 : 1;
    const bf = folders.has(b.id) ? 0 : 1;
    return af - bf || a.name.localeCompare(b.name);
  }), [projects, folders]);

  return (
    <View style={styles.fill} testID="sidebar-projects">
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="New project" onPress={() => open('ProjectEdit', {})} style={styles.item} testID="sidebar-projects-new">
        <Icon name="plus" size={16} color={colors.primary} />
        <Text style={[styles.itemText, { color: colors.text }]}>New project</Text>
      </TouchableOpacity>
      <Text style={[styles.label, { color: colors.textMuted }]}>Projects</Text>
      <ScrollView style={styles.list}>
        {sorted.length === 0 && <Text style={[styles.empty, { color: colors.textMuted }]}>No projects yet. Create one to keep chats and files together.</Text>}
        {sorted.map((p) => (
          <TouchableOpacity key={p.id} accessibilityRole="button" accessibilityLabel={p.pinVerifier ? 'Locked project' : p.name}
            onPress={() => open('ProjectDetail', { projectId: p.id })} style={[styles.item, p.parentId ? styles.child : null]} testID={`sidebar-project-${p.id}`}>
            <Icon name={folders.has(p.id) ? 'folder' : projectType(p.kind).icon} size={15} color={colors.textSecondary} />
            <Text style={[styles.itemText, { color: colors.text }]} numberOfLines={1}>{p.pinVerifier ? 'Locked project' : p.name}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="All projects" onPress={() => open('Main', { screen: 'ProjectsTab' })} style={styles.item} testID="sidebar-projects-all">
        <Icon name="grid" size={15} color={colors.textSecondary} />
        <Text style={[styles.itemText, { color: colors.textSecondary }]}>All projects</Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  list: { flex: 1 },
  item: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, paddingHorizontal: SPACING.md, minHeight: 30, paddingVertical: SPACING.xs },
  child: { paddingLeft: SPACING.md + SPACING.lg },
  itemText: { ...TYPOGRAPHY.body, flexShrink: 1 },
  label: { ...TYPOGRAPHY.meta, paddingHorizontal: SPACING.md, paddingTop: SPACING.sm, paddingBottom: SPACING.xs },
  empty: { ...TYPOGRAPHY.bodySmall, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm },
});

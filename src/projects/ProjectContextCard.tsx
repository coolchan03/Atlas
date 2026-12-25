/**
 * Project context card (audit H11): shows where this project's work lives and where to find its history. The working
 * location is always stated (linked GitHub repo or the app workspace), beside links to chats, tasks and documents.
 */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';
import { useProjectStore } from '../stores/projectStore';
import { useAgentStore } from '../stores/agentStore';
import { go } from '../shell/destinations';
import { projectIconName } from './projectIcons';

export interface ProjectContextCardProps {
  projectId: string;
}

export const ProjectContextCard: React.FC<ProjectContextCardProps> = ({ projectId }) => {
  const { colors } = useTheme();
  const project = useProjectStore((s) => s.getProject(projectId));
  const agent = useAgentStore((s) => (project?.defaultAgentId ? s.agents.find((a) => a.id === project.defaultAgentId) : undefined));
  const parent = project?.parentId ? useProjectStore.getState().getProject(project.parentId) : undefined;
  if (!project) return null;
  const location = project.githubRepo
    ? `Linked GitHub repository: ${project.githubRepo}`
    : 'App workspace (no GitHub repository linked)';
  const links: Array<{ id: string; icon: string; label: string; onPress: () => void }> = [
    { id: 'chats', icon: 'message-circle', label: 'Project chats', onPress: () => go('ProjectChats', { projectId }) },
    { id: 'tasks', icon: 'activity', label: 'Task history', onPress: () => go('TaskCenter', { projectId }) },
    { id: 'knowledge', icon: 'book-open', label: 'Knowledge and sources', onPress: () => go('KnowledgeBase', { projectId }) },
  ];
  const parentName = parent ? parent.name : '';
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]} testID="project-context">
      <View style={styles.row}>
        <Icon name={projectIconName(project, !!project.githubFolder) ?? 'folder'} size={SIZES.icon.sm} color={colors.primary} />
        <Text style={[styles.title, { color: colors.text }]}>Working location</Text>
      </View>
      <Text style={[styles.line, { color: colors.textSecondary }]} testID="project-working-location">{location}</Text>
      {!!parentName && <Text style={[styles.meta, { color: colors.textMuted }]} testID="project-parent">{`Inside folder: ${parentName}`}</Text>}
      <Text style={[styles.meta, { color: colors.textMuted }]}>{`Default agent: ${agent ? agent.name : 'None chosen (uses the active agent)'}`}</Text>
      {!!project.toolPreset && <Text style={[styles.meta, { color: colors.textMuted }]}>{`Tool preset: ${project.toolPreset}`}</Text>}
      <View style={styles.links}>
        {links.map((link) => (
          <TouchableOpacity key={link.id} testID={`project-context-${link.id}`} accessibilityRole="button" accessibilityLabel={link.label} onPress={link.onPress} style={[styles.link, { borderColor: colors.border }]}>
            <Icon name={link.icon} size={SIZES.icon.sm} color={colors.textSecondary} />
            <Text style={[styles.linkText, { color: colors.text }]}>{link.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: { marginHorizontal: SPACING.lg, marginTop: SPACING.md, borderWidth: 1, borderRadius: 10, padding: SPACING.md, gap: SPACING.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  title: { ...TYPOGRAPHY.body },
  line: { ...TYPOGRAPHY.bodySmall },
  meta: { ...TYPOGRAPHY.meta },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm, marginTop: SPACING.sm },
  link: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, borderWidth: 1, borderRadius: 8, paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs, minHeight: SIZES.touchTarget },
  linkText: { ...TYPOGRAPHY.meta },
});

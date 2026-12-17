/**
 * The two pieces of a project page that change with its kind: the workspace tools row
 * (Business workspace, Code workspace...) and the "More for this project" fold that keeps
 * the less-used panels one tap away instead of removing them.
 */
import React from 'react';
import { Text, TouchableOpacity, View, StyleSheet } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY, SIZES, radius } from '../design/tokens';
import type { ProjectTool } from './projectWorkspace';
import { WidgetFrame } from '../widgets/host/WidgetFrame';
import { pinnedIn, useWidgetInstances } from '../widgets/host/instances';
import { go } from '../shell/destinations';
import { useChatStore } from '../stores/chatStore';
import { useArtifacts } from '../artifacts/store';
import { useTasks } from '../tasks/taskRegistry';
import { projectOverview } from './projectWorkspace';

interface RowProps { icon: string; label: string; sub: string; testID: string; onPress: () => void; trailing?: string; expanded?: boolean }

function Row({ icon, label, sub, testID, onPress, trailing = 'chevron-right', expanded }: RowProps) {
  const { colors, shape } = useTheme();
  return (
    <TouchableOpacity testID={testID} accessibilityRole="button" accessibilityLabel={label} accessibilityHint={sub}
      accessibilityState={expanded === undefined ? undefined : { expanded }} onPress={onPress}
      style={[styles.row, { borderColor: colors.border, borderRadius: radius('md', shape.radius) }]}>
      <Icon name={icon} size={SIZES.icon.md} color={colors.primary} />
      <View style={styles.text}>
        <Text style={[styles.label, { color: colors.text }]}>{label}</Text>
        <Text style={[styles.sub, { color: colors.textSecondary }]}>{sub}</Text>
      </View>
      <Icon name={trailing} size={SIZES.icon.sm} color={colors.textMuted} />
    </TouchableOpacity>
  );
}

export function ProjectToolsPanel({ title, tools, onOpen }: { title: string; tools: ProjectTool[]; onOpen: (t: ProjectTool) => void }) {
  const { colors } = useTheme();
  if (!tools.length) return null;
  return (
    <View style={styles.wrap} testID="project-tools">
      <Text style={[styles.heading, { color: colors.textMuted }]}>{title}</Text>
      {tools.map((t) => (
        <Row key={t.id} icon={t.icon} label={t.label} sub={t.sub} testID={t.testID ?? `project-tool-${t.id}`} onPress={() => onOpen(t)} />
      ))}
    </View>
  );
}

/** Tools pinned to this project, working inline, and a way to pin more from the Tools library. */
export function ProjectPinnedTools({ projectId, projectName }: { projectId: string; projectName: string }) {
  const { colors } = useTheme();
  const place = `project:${projectId}`;
  const instances = useWidgetInstances((s) => s.instances);
  const pinned = pinnedIn(instances, place);
  return (
    <View style={styles.wrap} testID="project-pinned-tools">
      {pinned.length ? <Text style={[styles.heading, { color: colors.textMuted }]}>Pinned tools</Text> : null}
      {pinned.map((i) => <View key={i.id} style={styles.pin}><WidgetFrame instanceId={i.id} presentation="inline" pinPlace={place} /></View>)}
      <Row icon="plus" label={pinned.length ? 'Pin another tool' : 'Pin a tool to this project'} sub="Calculator, documents, files and more, ready on this page"
        testID="project-pin-tool" onPress={() => go('ToolsLibrary', { pinTo: place, projectName })} />
    </View>
  );
}

/** The project at a glance: its chats, artifacts, tasks and knowledge, each one tap from here. */
export function ProjectOverview({ projectId }: { projectId: string }) {
  const { colors, shape } = useTheme();
  const conversations = useChatStore((s) => s.conversations);
  const artifacts = useArtifacts((s) => s.artifacts);
  const tasks = useTasks((s) => s.tasks);
  const tiles = projectOverview(projectId, { conversations, artifacts, tasks });
  const open: Record<string, () => void> = {
    chats: () => go('ProjectChats', { projectId }),
    artifacts: () => go('Artifacts', { projectId }),
    tasks: () => go('TaskCenter', { projectId }),
    knowledge: () => go('KnowledgeBase', { projectId }),
  };
  return (
    <View style={[styles.wrap, styles.tiles]} testID="project-overview">
      {tiles.map((t) => (
        <TouchableOpacity key={t.id} testID={`project-overview-${t.id}`} accessibilityRole="button" accessibilityLabel={`${t.label}: ${t.value}`} onPress={open[t.id]}
          style={[styles.tile, { borderColor: colors.border, backgroundColor: colors.surface, borderRadius: radius('md', shape.radius) }]}>
          <Icon name={t.icon} size={SIZES.icon.sm} color={colors.primary} />
          <Text style={[styles.label, { color: colors.text }]}>{t.value}</Text>
          <Text style={[styles.sub, { color: colors.textSecondary }]}>{t.label}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

export function ProjectMoreToggle({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <View style={styles.wrap}>
      <Row icon={open ? 'chevron-up' : 'chevron-down'} trailing={open ? 'minus' : 'plus'} label="More for this project"
        sub={open ? 'Hide the other parts of this project' : 'Study, notebooks, snapshots and the other parts'}
        testID="project-more-toggle" onPress={onToggle} expanded={open} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: SPACING.md, gap: SPACING.xs },
  heading: { ...TYPOGRAPHY.meta, marginHorizontal: SPACING.lg },
  row: { flexDirection: 'row', alignItems: 'center', marginHorizontal: SPACING.lg, padding: SPACING.md, borderWidth: 1, minHeight: SIZES.touchTarget },
  text: { marginLeft: SPACING.md, flex: 1 },
  label: { ...TYPOGRAPHY.body },
  sub: { ...TYPOGRAPHY.meta },
  pin: { marginHorizontal: SPACING.lg },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: SPACING.lg },
  tile: { flexGrow: 1, flexBasis: 120, borderWidth: StyleSheet.hairlineWidth, padding: SPACING.sm, gap: 2, minHeight: SIZES.touchTarget },
});

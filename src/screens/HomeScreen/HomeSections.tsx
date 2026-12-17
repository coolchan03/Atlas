/**
 * The new Home blocks: recent projects, agents, unfinished tasks, the folded tools list and the Customize panel.
 * Each block draws nothing when it has nothing to show, so an empty Home stays short.
 */
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../../theme';
import { SIZES, SPACING, TYPOGRAPHY, radius } from '../../design/tokens';
import { useProjectStore } from '../../stores/projectStore';
import { useChatStore } from '../../stores/chatStore';
import { isHiddenAgent, isPal, useAgentStore } from '../../stores/agentStore';
import { displayTitle, progressPercent, useTasks } from '../../tasks/taskRegistry';
import { projectType } from '../../projects/projectTypes';
import {
  HOME_SECTIONS, arrangeHomeSections, homeAgents, moveHomeSection, recentProjects, setHomeSectionShown, unfinishedTasks,
  useHomeLayout, type HomeSectionId,
} from './homeSections';

type Nav = { navigate: (screen: string, params?: object) => void };

export const Header: React.FC<{ title: string; action?: string; onAction?: () => void; testID?: string }> = ({ title, action, onAction, testID }) => {
  const { colors } = useTheme();
  return (
    <View style={styles.header}>
      <Text accessibilityRole="header" style={[styles.headerTitle, { color: colors.text }]}>{title}</Text>
      {action && onAction ? (
        <Pressable testID={testID} onPress={onAction} accessibilityRole="button" accessibilityLabel={action} style={styles.headerAction}>
          <Text style={[styles.link, { color: colors.primary }]}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
};

export const Item: React.FC<{ icon: string; title: string; sub?: string; onPress: () => void; testID: string; tone?: 'error' }> = ({ icon, title, sub, onPress, testID, tone }) => {
  const { colors } = useTheme();
  return (
    <Pressable testID={testID} onPress={onPress} accessibilityRole="button" accessibilityLabel={title} accessibilityHint={sub}
      style={({ pressed, focused }: any) => [styles.item, (pressed || focused) && { backgroundColor: colors.surfaceHover }]}>
      <Icon name={icon} size={SIZES.icon.md} color={tone === 'error' ? colors.error : colors.primary} />
      <View style={styles.flex}>
        <Text style={[styles.itemTitle, { color: colors.text }]} numberOfLines={1}>{title}</Text>
        {sub ? <Text style={[styles.itemSub, { color: colors.textSecondary }]} numberOfLines={1}>{sub}</Text> : null}
      </View>
      <Icon name="chevron-right" size={SIZES.icon.sm} color={colors.textMuted} />
    </Pressable>
  );
};

export const Card: React.FC<{ children: React.ReactNode; testID: string }> = ({ children, testID }) => {
  const { colors, shape } = useTheme();
  return <View testID={testID} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius('lg', shape.radius) }]}>{children}</View>;
};

export const HomeProjectsSection: React.FC<{ navigation: Nav }> = ({ navigation }) => {
  const projects = useProjectStore((s) => s.projects);
  const conversations = useChatStore((s) => s.conversations);
  const recent = recentProjects(projects, conversations);
  if (!recent.length) return null;
  return (
    <Card testID="home-projects">
      <Header title="Recent projects" action="All projects" onAction={() => navigation.navigate('ProjectsTab')} testID="home-projects-all" />
      {recent.map((p) => (
        <Item key={p.id} testID={`home-project-${p.id}`} icon={projectType(p.kind).icon} title={p.pinVerifier ? 'Protected project' : p.name}
          sub={projectType(p.kind).name} onPress={() => navigation.navigate('ProjectDetail', { projectId: p.id })} />
      ))}
    </Card>
  );
};

export const HomeAgentsSection: React.FC<{ navigation: Nav }> = ({ navigation }) => {
  const { colors, shape } = useTheme();
  const agents = useAgentStore((s) => s.agents);
  const activeId = useAgentStore((s) => s.activeAgentId);
  const setActive = useAgentStore((s) => s.setActiveAgent);
  const list = homeAgents(agents, { activeId, isListed: (a) => !isPal(a) && !isHiddenAgent(a) });
  if (!list.length) return null;
  return (
    <Card testID="home-agents">
      <Header title="Agents" action="Directory" onAction={() => navigation.navigate('AgentsTab')} testID="home-agents-all" />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {list.map((a) => {
          const on = a.id === activeId;
          return (
            <Pressable key={a.id} testID={`home-agent-${a.id}`} onPress={() => setActive(on ? null : a.id)} accessibilityRole="button"
              accessibilityState={{ selected: on }} accessibilityLabel={on ? `${a.name}, answering now. Tap to stop using it` : `Use ${a.name}`}
              style={[styles.chip, { borderColor: on ? colors.primary : colors.border, borderRadius: radius('pill', shape.radius) }, on && { backgroundColor: colors.surfaceHover }]}>
              <Icon name={a.id === 'atlas' ? 'life-buoy' : on ? 'check-circle' : 'user'} size={SIZES.icon.sm} color={on ? colors.primary : colors.textSecondary} />
              <Text style={[styles.chipText, { color: on ? colors.primary : colors.text }]}>{a.name}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </Card>
  );
};

export const HomeTasksSection: React.FC<{ navigation: Nav }> = ({ navigation }) => {
  const tasks = useTasks((s) => s.tasks);
  const open = unfinishedTasks(tasks);
  if (!open.length) return null;
  const label = (t: (typeof open)[number]) => {
    if (t.status === 'failed') return `Failed${t.error ? `: ${t.error}` : ''}`;
    if (t.status === 'interrupted') return 'Stopped when the app closed. Open to retry';
    const pct = progressPercent(t);
    return `${t.status === 'queued' ? 'Waiting' : 'Running'}${pct !== null ? `, ${pct}%` : t.stage ? `: ${t.stage}` : ''}`;
  };
  return (
    <Card testID="home-tasks">
      <Header title="Unfinished tasks" action="Task center" onAction={() => navigation.navigate('TaskCenter')} testID="home-tasks-all" />
      {open.map((t) => (
        <Item key={t.id} testID={`home-task-${t.id}`} icon={t.status === 'failed' ? 'alert-circle' : t.status === 'interrupted' ? 'pause-circle' : 'loader'}
          tone={t.status === 'failed' ? 'error' : undefined} title={displayTitle(t)} sub={label(t)} onPress={() => navigation.navigate('TaskCenter')} />
      ))}
    </Card>
  );
};

/** The long list of tools, folded: one row until the person opens it. Remembers whether it was open. */
export const HomeToolsSection: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { colors } = useTheme();
  const layout = useHomeLayout((s) => s.layout);
  const setLayout = useHomeLayout((s) => s.setLayout);
  const open = !!layout.toolsOpen;
  return (
    <View testID="home-tools">
      <Pressable testID="home-tools-toggle" onPress={() => setLayout({ ...layout, toolsOpen: !open })} accessibilityRole="button"
        accessibilityState={{ expanded: open }} accessibilityLabel={open ? 'Hide tools' : 'Show all tools'} style={styles.toolsToggle}>
        <Icon name="grid" size={SIZES.icon.md} color={colors.primary} />
        <Text style={[styles.flex, styles.itemTitle, { color: colors.text }]}>{open ? 'Tools' : 'All tools'}</Text>
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={SIZES.icon.sm} color={colors.textMuted} />
      </Pressable>
      {open ? children : null}
    </View>
  );
};

/** Customize Home: show or hide each section and move it up or down. */
export const HomeCustomizePanel: React.FC<{ onDone: () => void }> = ({ onDone }) => {
  const { colors } = useTheme();
  const layout = useHomeLayout((s) => s.layout);
  const setLayout = useHomeLayout((s) => s.setLayout);
  const reset = useHomeLayout((s) => s.reset);
  const shown = new Set(arrangeHomeSections(layout));
  const order = arrangeHomeSections({ order: layout.order });
  const def = (id: HomeSectionId) => HOME_SECTIONS.find((s) => s.id === id)!;
  return (
    <Card testID="home-customize">
      <Header title="Customize Home" action="Done" onAction={onDone} testID="home-customize-done" />
      {order.map((id, i) => (
        <View key={id} style={styles.customRow} testID={`home-customize-${id}`}>
          <View style={styles.flex}>
            <Text style={[styles.itemTitle, { color: colors.text }]}>{def(id).title}</Text>
            <Text style={[styles.itemSub, { color: colors.textSecondary }]}>{def(id).hint}</Text>
          </View>
          <Pressable testID={`home-up-${id}`} disabled={i === 0} onPress={() => setLayout(moveHomeSection(layout, id, -1))} accessibilityRole="button" accessibilityLabel={`Move ${def(id).title} up`} style={styles.iconBtn}>
            <Icon name="arrow-up" size={SIZES.icon.sm} color={i === 0 ? colors.textDisabled : colors.textSecondary} />
          </Pressable>
          <Pressable testID={`home-down-${id}`} disabled={i === order.length - 1} onPress={() => setLayout(moveHomeSection(layout, id, 1))} accessibilityRole="button" accessibilityLabel={`Move ${def(id).title} down`} style={styles.iconBtn}>
            <Icon name="arrow-down" size={SIZES.icon.sm} color={i === order.length - 1 ? colors.textDisabled : colors.textSecondary} />
          </Pressable>
          <Switch testID={`home-show-${id}`} value={shown.has(id)} onValueChange={(v) => setLayout(setHomeSectionShown(layout, id, v))}
            accessibilityLabel={`Show ${def(id).title}`} />
        </View>
      ))}
      <Pressable testID="home-customize-reset" onPress={reset} accessibilityRole="button" style={styles.headerAction}>
        <Text style={[styles.link, { color: colors.primary }]}>Back to the default Home</Text>
      </Pressable>
    </Card>
  );
};

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { borderWidth: StyleSheet.hairlineWidth, paddingVertical: SPACING.sm, marginBottom: SPACING.md, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: SPACING.md },
  headerTitle: { ...TYPOGRAPHY.label, textTransform: 'uppercase' },
  headerAction: { minHeight: SIZES.touchTarget, justifyContent: 'center', paddingHorizontal: SPACING.md },
  link: { ...TYPOGRAPHY.label },
  item: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, paddingHorizontal: SPACING.md, minHeight: SIZES.touchTarget, paddingVertical: SPACING.sm },
  itemTitle: { ...TYPOGRAPHY.body },
  itemSub: { ...TYPOGRAPHY.bodySmall },
  chips: { gap: SPACING.sm, paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs },
  chip: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, borderWidth: 1, paddingHorizontal: SPACING.md, minHeight: SIZES.touchTarget },
  chipText: { ...TYPOGRAPHY.bodySmall },
  toolsToggle: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, minHeight: SIZES.touchTarget, paddingHorizontal: SPACING.xs, marginBottom: SPACING.sm },
  customRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, paddingHorizontal: SPACING.md, minHeight: SIZES.touchTarget },
  iconBtn: { minWidth: SIZES.pointerTarget, minHeight: SIZES.pointerTarget, alignItems: 'center', justifyContent: 'center' },
});

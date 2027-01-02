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
  HOME_SECTIONS, arrangeAllHomeSections, arrangeHomeSections, hiddenHomeSections, homeAgents, moveHomeSection, moveHomeSectionTo,
  recentProjects, setHomeSectionShown, unfinishedTasks, useHomeLayout, type HomeSectionId,
} from './homeSections';
import { useNudges } from '../../atlasTools/nudges';
import { useHomeHidden } from './homeHidden';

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
    if (t.status === 'failed') return t.error ? `Failed: ${t.error}` : 'Failed';
    if (t.status === 'interrupted') return 'Stopped when the app closed. Open to retry';
    const pct = progressPercent(t);
    const state = t.status === 'queued' ? 'Waiting' : 'Running';
    if (pct !== null) return `${state}, ${pct}%`;
    return t.stage ? `${state}: ${t.stage}` : state;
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

/** A one-time Home banner after an older saved layout was migrated, so the person can review the changed order. */
export const HomeReviewNotice: React.FC<{ onReview: () => void }> = ({ onReview }) => {
  const { colors } = useTheme();
  const notice = useHomeLayout((s) => !!s.layout.reviewNotice);
  const dismiss = useHomeLayout((s) => s.dismissReviewNotice);
  if (!notice) return null;
  return (
    <Card testID="home-review-banner">
      <Text accessibilityRole="header" style={[styles.itemTitle, { color: colors.text }]}>Home layout was updated</Text>
      <Text style={[styles.itemSub, { color: colors.textSecondary }]}>Check the section order and what is shown. You can change it in Customize.</Text>
      <View style={styles.linkRow}>
        <Pressable testID="home-review-open" onPress={onReview} accessibilityRole="button" accessibilityLabel="Review Home sections" style={styles.linkBtn}><Text style={[styles.link, { color: colors.primary }]}>Review sections</Text></Pressable>
        <Pressable testID="home-review-dismiss-banner" onPress={dismiss} accessibilityRole="button" accessibilityLabel="Dismiss Home layout update" style={styles.linkBtn}><Text style={[styles.link, { color: colors.textSecondary }]}>Dismiss</Text></Pressable>
      </View>
    </Card>
  );
};

/** Customize Home: reorder visible sections, restore hidden ones, and undo or reset changes. */
export const HomeCustomizePanel: React.FC<{ onDone: () => void }> = ({ onDone }) => {
  const { colors } = useTheme();
  const layout = useHomeLayout((s) => s.layout);
  const previous = useHomeLayout((s) => s.previous);
  const setLayout = useHomeLayout((s) => s.setLayout);
  const reset = useHomeLayout((s) => s.reset);
  const undo = useHomeLayout((s) => s.undo);
  const dismissReview = useHomeLayout((s) => s.dismissReviewNotice);
  const studyOn = useNudges((s) => s.homeStudy);
  const setNudge = useNudges((s) => s.setNudge);
  const continueHidden = useHomeHidden((s) => s.hidden.includes('continue-learning'));
  const cardUndo = useHomeHidden((s) => s.previous);
  const visible = arrangeHomeSections(layout);
  const hidden = hiddenHomeSections(layout);
  const all = arrangeAllHomeSections(layout);
  const def = (id: HomeSectionId) => HOME_SECTIONS.find((s) => s.id === id)!;
  const hiddenCards: Array<{ id: string; title: string; restore: () => void }> = [];
  if (!studyOn) hiddenCards.push({ id: 'study-card', title: 'Study and reminders card', restore: () => setNudge('homeStudy', true) });
  if (continueHidden) hiddenCards.push({ id: 'continue-learning', title: 'Continue learning', restore: () => useHomeHidden.getState().show('continue-learning') });
  return (
    <Card testID="home-customize">
      <Header title="Customize Home" action="Done" onAction={onDone} testID="home-customize-done" />
      {!!layout.reviewNotice && (
        <View style={[styles.notice, { borderColor: colors.border, backgroundColor: colors.surfaceHover }]} testID="home-review-notice">
          <Text style={[styles.itemSub, styles.flex, { color: colors.text }]}>Saved layout reviewed? Hidden sections now sit in their own tray, and arrows move visible sections only.</Text>
          <Pressable testID="home-review-dismiss" onPress={dismissReview} accessibilityRole="button" accessibilityLabel="Dismiss Home layout notice" style={styles.linkBtn}><Text style={[styles.link, { color: colors.primary }]}>Dismiss</Text></Pressable>
        </View>
      )}
      <View style={styles.panelActions}>
        <Pressable testID="home-undo" disabled={!previous} onPress={undo} accessibilityRole="button" accessibilityLabel="Undo Home layout change" accessibilityState={{ disabled: !previous }} style={styles.linkBtn}>
          <Text style={[styles.link, { color: previous ? colors.primary : colors.textDisabled }]}>Undo</Text>
        </Pressable>
        <Pressable testID="home-customize-reset" onPress={reset} accessibilityRole="button" accessibilityLabel="Back to the default Home" style={styles.linkBtn}>
          <Text style={[styles.link, { color: colors.primary }]}>Back to the default Home</Text>
        </Pressable>
      </View>
      {visible.map((id, i) => (
        <View key={id} style={styles.customRow} testID={`home-customize-${id}`}>
          <View style={styles.rowInfo}>
            <Text style={[styles.itemTitle, styles.flex, { color: colors.text }]}>{def(id).title}</Text>
            <Switch testID={`home-show-${id}`} value onValueChange={(v) => setLayout(setHomeSectionShown(layout, id, v))}
              accessibilityLabel={`Show ${def(id).title}`} />
          </View>
          <Text style={[styles.itemSub, { color: colors.textSecondary }]}>{def(id).hint}</Text>
          <View style={styles.rowActions}>
            <Pressable testID={`home-top-${id}`} disabled={i === 0} onPress={() => setLayout(moveHomeSectionTo(layout, id, 'top'))} accessibilityRole="button" accessibilityLabel={`Move ${def(id).title} to the top`} accessibilityState={{ disabled: i === 0 }} style={styles.iconBtn}>
              <Icon name="chevrons-up" size={SIZES.icon.sm} color={i === 0 ? colors.textDisabled : colors.textSecondary} />
            </Pressable>
            <Pressable testID={`home-up-${id}`} disabled={i === 0} onPress={() => setLayout(moveHomeSection(layout, id, -1))} accessibilityRole="button" accessibilityLabel={`Move ${def(id).title} up`} accessibilityState={{ disabled: i === 0 }} style={styles.iconBtn}>
              <Icon name="arrow-up" size={SIZES.icon.sm} color={i === 0 ? colors.textDisabled : colors.textSecondary} />
            </Pressable>
            <Pressable testID={`home-down-${id}`} disabled={i === visible.length - 1} onPress={() => setLayout(moveHomeSection(layout, id, 1))} accessibilityRole="button" accessibilityLabel={`Move ${def(id).title} down`} accessibilityState={{ disabled: i === visible.length - 1 }} style={styles.iconBtn}>
              <Icon name="arrow-down" size={SIZES.icon.sm} color={i === visible.length - 1 ? colors.textDisabled : colors.textSecondary} />
            </Pressable>
            <Pressable testID={`home-bottom-${id}`} disabled={i === visible.length - 1} onPress={() => setLayout(moveHomeSectionTo(layout, id, 'bottom'))} accessibilityRole="button" accessibilityLabel={`Move ${def(id).title} to the bottom`} accessibilityState={{ disabled: i === visible.length - 1 }} style={styles.iconBtn}>
              <Icon name="chevrons-down" size={SIZES.icon.sm} color={i === visible.length - 1 ? colors.textDisabled : colors.textSecondary} />
            </Pressable>
          </View>
        </View>
      ))}
      {hidden.length > 0 && (
        <View style={[styles.tray, { borderColor: colors.border }]} testID="home-hidden-sections">
          <Text accessibilityRole="header" style={[styles.trayTitle, { color: colors.textSecondary }]}>Hidden sections</Text>
          {hidden.map((id) => (
            <View key={id} style={styles.hiddenRow} testID={`home-hidden-${id}`}>
              <Text style={[styles.itemTitle, styles.flex, { color: colors.textSecondary }]}>{def(id).title}</Text>
              <Pressable testID={`home-restore-${id}`} onPress={() => setLayout(setHomeSectionShown(layout, id, true))} accessibilityRole="button" accessibilityLabel={`Restore ${def(id).title}`} style={styles.linkBtn}>
                <Text style={[styles.link, { color: colors.primary }]}>Restore</Text>
              </Pressable>
            </View>
          ))}
        </View>
      )}
      {(hiddenCards.length > 0 || !!cardUndo) && (
        <View style={[styles.tray, { borderColor: colors.border }]} testID="home-hidden-cards">
          <Text accessibilityRole="header" style={[styles.trayTitle, { color: colors.textSecondary }]}>Hidden cards</Text>
          {hiddenCards.map((card) => (
            <View key={card.id} style={styles.hiddenRow} testID={`home-hidden-card-${card.id}`}>
              <Text style={[styles.itemTitle, styles.flex, { color: colors.textSecondary }]}>{card.title}</Text>
              <Pressable testID={`home-restore-card-${card.id}`} onPress={card.restore} accessibilityRole="button" accessibilityLabel={`Restore ${card.title}`} style={styles.linkBtn}>
                <Text style={[styles.link, { color: colors.primary }]}>Restore</Text>
              </Pressable>
            </View>
          ))}
          {!!cardUndo && (
            <Pressable testID="home-cards-undo" onPress={() => useHomeHidden.getState().undo()} accessibilityRole="button" accessibilityLabel="Undo last card change" style={styles.linkBtn}>
              <Text style={[styles.link, { color: colors.primary }]}>Undo last card change</Text>
            </Pressable>
          )}
        </View>
      )}
      <Text style={[styles.itemSub, { color: colors.textMuted }]} testID="home-sections-total">{`${visible.length} of ${all.length} sections shown`}</Text>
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
  customRow: { paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs, gap: SPACING.xs },
  rowInfo: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, minHeight: SIZES.touchTarget },
  rowActions: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  iconBtn: { minWidth: SIZES.touchTarget, minHeight: SIZES.touchTarget, alignItems: 'center', justifyContent: 'center' },
  linkBtn: { minHeight: SIZES.touchTarget, justifyContent: 'center', paddingHorizontal: SPACING.xs },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, marginTop: SPACING.xs },
  panelActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: SPACING.md },
  notice: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, borderWidth: StyleSheet.hairlineWidth, marginHorizontal: SPACING.md, marginBottom: SPACING.xs, padding: SPACING.sm },
  tray: { borderTopWidth: StyleSheet.hairlineWidth, marginTop: SPACING.sm, paddingTop: SPACING.xs },
  trayTitle: { ...TYPOGRAPHY.label, textTransform: 'uppercase', paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs },
  hiddenRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, paddingHorizontal: SPACING.md, minHeight: SIZES.touchTarget },
});

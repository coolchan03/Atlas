import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING , FONT_SIZE } from '../constants';
import { ScreenHeader } from '../components/ScreenHeader';
import { SplitView } from '../components/SplitView';
import { displayTitle, isActive, progressPercent, useTasks, type Task, isFinished } from './taskRegistry';
import { readAiStatus } from './aiStatus';
import { useAiActivity } from '../services/aiActivity';
import { LongRunTasks } from './LongRunTasks';
import { backgroundQueue } from '../services/llmJobQueue';
import { LiveChatCard } from './LiveChatCard';
import { ScheduleScreen } from '../schedule/ScheduleScreen';
import { EmptyState } from '../components/EmptyState';
import { go } from '../shell/destinations';
import { useApprovalQueue } from '../services/approvals/approvalQueue';
import { TASK_FILTERS, filterTasks, taskCounts, tasksForProject, type TaskFilter } from './taskFilters';
import { formatDuration, formatTime } from '../components/ChatMessage/utils';

type Tab = 'running' | 'scheduled';

const LABEL: Record<Task['status'], string> = { queued: 'Waiting', running: 'Running', done: 'Done', failed: 'Failed', cancelled: 'Cancelled', interrupted: 'Interrupted' };

/** Which model is loaded, how it is running, and what the AI is doing right now (a background job, a chat reply, or nothing). Refreshed every couple of seconds while the screen is open. */
function AiNowCard() {
  const { colors } = useTheme();
  useAiActivity(); // a job starting or ending shows at once; the timer below catches a chat reply, which the queue does not report
  const [, tick] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => { const id = setInterval(tick, 2000); return () => clearInterval(id); }, []);
  const status = readAiStatus();
  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="ai-now">
      <View style={styles.row}>
        <Icon name="cpu" size={18} color={colors.primary} />
        <Text style={[styles.title, { color: colors.text }]}>AI right now</Text>
      </View>
      <Text style={{ color: colors.textSecondary }} testID="ai-now-model">Model: {status.model}</Text>
      {!!status.runningOn && <Text style={{ color: colors.textSecondary }} testID="ai-now-running-on">Running on: {status.runningOn}</Text>}
      <Text style={{ color: colors.textSecondary }} testID="ai-now-doing">Doing: {status.now}</Text>
    </View>
  );
}

/** The clock time for today's jobs; an older one also says which day. */
const startedAtText = (at: number): string =>
  (new Date(at).toDateString() === new Date().toDateString() ? formatTime(at) : `${new Date(at).toLocaleDateString()} ${formatTime(at)}`);

/** Running, waiting, finished and failed work in one place, with Cancel, Retry and Dismiss. Failed jobs stay until dismissed. */
export const TaskCenterScreen: React.FC<{ initialTab?: Tab; route?: { params?: { projectId?: string } } }> = ({ initialTab = 'running', route }) => {
  const { colors } = useTheme();
  const [tab, setTab] = useState<Tab>(initialTab);
  const allTasks = useTasks((s) => s.tasks);
  const [projectId, setProjectId] = useState(route?.params?.projectId);
  const tasks = projectId ? tasksForProject(allTasks, projectId) : allTasks;
  const [filter, setFilter] = useState<TaskFilter>('all');
  const counts = taskCounts(tasks);
  const shown = filterTasks(tasks, filter);
  const { cancel, retry, dismiss, clearFinished } = useTasks.getState();
  const action = (label: string, onPress: () => void, testID: string) => (
    <TouchableOpacity key={testID} onPress={onPress} accessibilityRole="button" accessibilityLabel={label} testID={testID} style={[styles.action, { borderColor: colors.border }]}>
      <Text style={{ color: colors.primary }}>{label}</Text>
    </TouchableOpacity>
  );
  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']}>
      <ScreenHeader title="Tasks" />
      <View style={styles.tabs}>
        {([['running', 'Running and history'], ['scheduled', 'Scheduled']] as const).map(([id, label]) => (
          <TouchableOpacity key={id} onPress={() => setTab(id)} accessibilityRole="tab" accessibilityState={{ selected: tab === id }}
            testID={`task-tab-${id}`} style={[styles.tab, { borderColor: tab === id ? colors.primary : colors.border }]}>
            <Text style={{ color: tab === id ? colors.primary : colors.textSecondary }}>{label}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {tab === 'scheduled' ? <ScheduleScreen embedded /> : (
      <SplitView testID="task-panes" side={<>
        {projectId ? (
          <View style={[styles.row, styles.scope]} testID="tasks-project-scope">
            <Text style={[styles.scopeText, { color: colors.textSecondary }]}>Showing this project's tasks</Text>
            {action('Show all tasks', () => setProjectId(undefined), 'tasks-show-all')}
          </View>
        ) : null}
        <AiNowCard />
        <LiveChatCard />
        <BackgroundQueueControl />
        <LongRunTasks />
        <ApprovalsCard />
      </>}>
        {tasks.length > 0 && (
          <View style={styles.row} testID="task-filters">
            {TASK_FILTERS.map((f) => (
              <TouchableOpacity key={f.id} onPress={() => setFilter(f.id)} accessibilityRole="button" accessibilityState={{ selected: filter === f.id }}
                testID={`task-filter-${f.id}`} style={[styles.action, { borderColor: filter === f.id ? colors.primary : colors.border }]}>
                <Text style={{ color: filter === f.id ? colors.primary : colors.textSecondary }}>{f.label} {counts[f.id]}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
        {tasks.filter(isFinished).length > 1 && !projectId && action('Clear finished', clearFinished, 'tasks-clear-finished')}
        {tasks.length > 0 && shown.length === 0 && <Text style={{ color: colors.textMuted }} testID="tasks-filter-empty">None here right now.</Text>}
        {tasks.length === 0 && <EmptyState icon="activity" title="Nothing is running" body="Imports, downloads and other long jobs appear here while they work, and stay here if they fail." testID="tasks-empty" />}
        <View style={styles.grid}>
        {shown.map((t) => {
          const pct = progressPercent(t);
          return (
            <View key={t.id} style={[styles.card, styles.tile, { borderColor: colors.border, backgroundColor: colors.surface }]} testID={`task-${t.id}`}>
              <View style={styles.row}>
                <Icon name={t.status === 'failed' || t.status === 'interrupted' ? 'alert-circle' : t.status === 'done' ? 'check-circle' : 'loader'} size={18} color={colors.primary} />
                <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>{displayTitle(t)}</Text>
              </View>
              <Text style={{ color: colors.textSecondary }} testID={`task-status-${t.id}`}>
                {LABEL[t.status]}{t.stage ? `: ${t.stage}` : ''}{pct !== null ? ` (${pct}%)` : ''}
              </Text>
              <Text style={{ color: colors.textMuted }} testID={`task-time-${t.id}`}>{t.status === 'done' ? `Took ${formatDuration(t.updatedAt - t.startedAt)}` : `Started ${startedAtText(t.startedAt)}`}</Text>
              {!!t.model && <Text style={{ color: colors.textMuted }} testID={`task-model-${t.id}`}>Model: {t.model}</Text>}
              {!!t.error && <Text style={{ color: colors.textSecondary }}>{t.error}</Text>}
              <View style={styles.row}>
                {isActive(t) && !t.cancelRequested && action('Cancel', () => cancel(t.id), `task-cancel-${t.id}`)}
                {t.cancelRequested && isActive(t) && <Text style={{ color: colors.textMuted }}>Stopping at a safe point...</Text>}
                {!!t.retryable && ['failed', 'cancelled', 'interrupted'].includes(t.status) && action('Retry', () => retry(t.id), `task-retry-${t.id}`)}
                {!!t.link && action(t.link.label, () => go(t.link!.route, t.link!.params), `task-open-${t.id}`)}
                {!isActive(t) && action('Dismiss', () => dismiss(t.id), `task-dismiss-${t.id}`)}
              </View>
            </View>
          );
        })}
        </View>
      </SplitView>
      )}
    </SafeAreaView>
  );
};

/** Drafts an agent left for the person to approve, waiting in Approvals. Shown only when there are some. */
const ApprovalsCard: React.FC = () => {
  const { colors } = useTheme();
  const items = useApprovalQueue((st) => st.items);
  if (!items.length) return null;
  return (
    <TouchableOpacity onPress={() => go('Approvals')} accessibilityRole="button" testID="task-approvals"
      accessibilityLabel={`${items.length} waiting for your approval`} style={[styles.card, { borderColor: colors.primary, backgroundColor: colors.surface }]}>
      <View style={styles.row}>
        <Icon name="check-square" size={18} color={colors.primary} />
        <Text style={[styles.title, { color: colors.text }]}>{items.length} waiting for your approval</Text>
      </View>
      <Text style={{ color: colors.textSecondary }} numberOfLines={1}>{items[0].title}{items.length > 1 ? ` and ${items.length - 1} more` : ''}</Text>
    </TouchableOpacity>
  );
};

/** Pause and resume the background AI queue: a paused queue starts no new job until it is resumed. */
const BackgroundQueueControl: React.FC = () => {
  const { colors } = useTheme();
  const [paused, setPaused] = useState(() => backgroundQueue.isPaused());
  const toggle = () => {
    if (paused) backgroundQueue.resume(); else backgroundQueue.pause();
    setPaused(backgroundQueue.isPaused());
  };
  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="background-queue">
      <View style={styles.row}>
        <Text style={[styles.title, { color: colors.text }]}>{paused ? 'Background AI is paused' : 'Background AI is running'}</Text>
        <TouchableOpacity onPress={toggle} accessibilityRole="button" accessibilityLabel={paused ? 'Resume background AI' : 'Pause background AI'} testID="background-queue-toggle" style={[styles.action, { borderColor: colors.border }]}>
          <Text style={{ color: colors.primary }}>{paused ? 'Resume' : 'Pause'}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  scope: { justifyContent: 'space-between' },
  scopeText: { flex: 1 },
  tabs: { flexDirection: 'row', gap: SPACING.sm, paddingHorizontal: SPACING.lg, paddingBottom: SPACING.sm },
  tab: { borderWidth: 1, borderRadius: 8, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm },
  fill: { flex: 1 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.md, alignItems: 'flex-start' },
  tile: { flexGrow: 1, flexBasis: 300 },
  card: { borderWidth: 1, borderRadius: 12, padding: 14, gap: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  title: { fontSize: FONT_SIZE.bodyLarge, flexShrink: 1 },
  action: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, minHeight: 44, justifyContent: 'center' },
});

/** The Schedule route (used by deep links and search) opens Tasks on its Scheduled tab. */
export const ScheduledTasksRoute: React.FC = () => <TaskCenterScreen initialTab="scheduled" />;

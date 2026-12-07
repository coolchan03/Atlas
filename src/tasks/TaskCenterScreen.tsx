import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import type { RootStackParamList } from '../navigation/types';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { ScreenHeader } from '../components/ScreenHeader';
import { displayTitle, isActive, progressPercent, useTasks, type Task } from './taskRegistry';
import { readAiStatus } from './aiStatus';
import { useAiActivity } from '../services/aiActivity';
import { LongRunTasks } from './LongRunTasks';
import { backgroundQueue } from '../services/llmJobQueue';
import { LiveChatCard } from './LiveChatCard';
import { OvernightCard } from '../overnight/OvernightCard';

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

/** Running, waiting, finished and failed work in one place, with Cancel, Retry and Dismiss. Failed jobs stay until dismissed. */
export const TaskCenterScreen: React.FC = () => {
  const { colors } = useTheme();
  const navigation = useNavigation<NavigationProp<RootStackParamList>>();
  const tasks = useTasks((s) => s.tasks);
  const { cancel, retry, dismiss } = useTasks.getState();
  const action = (label: string, onPress: () => void, testID: string) => (
    <TouchableOpacity key={testID} onPress={onPress} accessibilityRole="button" accessibilityLabel={label} testID={testID} style={[styles.action, { borderColor: colors.border }]}>
      <Text style={{ color: colors.primary }}>{label}</Text>
    </TouchableOpacity>
  );
  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']}>
      <ScreenHeader title="Task center" />
      <ScrollView contentContainerStyle={styles.body}>
        <AiNowCard />
        <LiveChatCard />
        <BackgroundQueueControl />
        <OvernightCard onPlayVacation={(language, mode) => navigation.navigate('VacationGame', { language, mode })} />
        <LongRunTasks />
        {tasks.length === 0 && <Text style={{ color: colors.textSecondary }} testID="tasks-empty">Nothing is running. Imports, downloads and other long jobs appear here while they work, and stay here if they fail.</Text>}
        {tasks.map((t) => {
          const pct = progressPercent(t);
          return (
            <View key={t.id} style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID={`task-${t.id}`}>
              <View style={styles.row}>
                <Icon name={t.status === 'failed' || t.status === 'interrupted' ? 'alert-circle' : t.status === 'done' ? 'check-circle' : 'loader'} size={18} color={colors.primary} />
                <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>{displayTitle(t)}</Text>
              </View>
              <Text style={{ color: colors.textSecondary }} testID={`task-status-${t.id}`}>
                {LABEL[t.status]}{t.stage ? `: ${t.stage}` : ''}{pct !== null ? ` (${pct}%)` : ''}
              </Text>
              {!!t.model && <Text style={{ color: colors.textMuted }} testID={`task-model-${t.id}`}>Model: {t.model}</Text>}
              {!!t.error && <Text style={{ color: colors.textSecondary }}>{t.error}</Text>}
              <View style={styles.row}>
                {isActive(t) && !t.cancelRequested && action('Cancel', () => cancel(t.id), `task-cancel-${t.id}`)}
                {t.cancelRequested && isActive(t) && <Text style={{ color: colors.textMuted }}>Stopping at a safe point...</Text>}
                {!!t.retryable && ['failed', 'cancelled', 'interrupted'].includes(t.status) && action('Retry', () => retry(t.id), `task-retry-${t.id}`)}
                {!isActive(t) && action('Dismiss', () => dismiss(t.id), `task-dismiss-${t.id}`)}
              </View>
            </View>
          );
        })}
      </ScrollView>
    </SafeAreaView>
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
  fill: { flex: 1 },
  body: { padding: 16, gap: 12 },
  card: { borderWidth: 1, borderRadius: 12, padding: 14, gap: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  title: { fontSize: 15, flexShrink: 1 },
  action: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, minHeight: 44, justifyContent: 'center' },
});

import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useNavigation } from '@react-navigation/native';
import { useTheme, useThemedStyles } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useBookRuns, pauseBook, runBook, isBookDriving } from '../book/bookRun';
import { bookProgress } from '../book/BookCard';
import { useLongRuns } from '../longrun/store';
import { pauseLongRun, resumeLongRun } from '../longrun/service';

/** The last thing the person asked in this chat, used to prefill a long run started from the chat. */
export function lastUserMessageText(conversation?: { messages?: Array<{ role: string; content: string }> } | null): string {
  const last = [...(conversation?.messages ?? [])].reverse().find((m) => m.role === 'user' && m.content.trim());
  return (last?.content ?? '').trim().slice(0, 300);
}

const BOOK_STATUS: Record<string, string> = { ready: 'Ready', running: 'Writing', paused: 'Paused', done: 'Done', failed: 'Stopped with an error' };
const LONG_STATUS: Record<string, string> = { running: 'Running', paused: 'Paused', done: 'Done', cancelled: 'Cancelled' };

/**
 * Long-running work in one place: write a book, start a Long run, open overnight plans and tasks. Shown inline in Agent
 * mode and opened from the header in every mode, so the same jobs are one tap away whatever mode the chat is in.
 */
export const LongTasksPanel: React.FC<{ starter?: string; compact?: boolean; onNavigate?: () => void }> = ({ starter = '', compact = false, onNavigate }) => {
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const books = useBookRuns((s) => s.runs);
  const longJobs = useLongRuns((s) => s.jobs);
  const go = (screen: string, params?: object) => {
    if (onNavigate) onNavigate();
    navigation.navigate(screen, params);
  };
  const actions = [
    { id: 'book', icon: 'book-open', label: 'Write a book', hint: 'Shelly plans, drafts and edits a whole book in a project', onPress: () => go('Schedule') },
    { id: 'long-run', icon: 'layers', label: 'Long run', hint: 'One job over many documents, with a report at the end', onPress: () => go('LongRun', starter ? { starter } : undefined) },
    { id: 'overnight', icon: 'moon', label: 'Overnight plan', hint: 'Line up jobs to run while you are away', onPress: () => go('Schedule') },
    { id: 'tasks', icon: 'clock', label: 'All tasks', hint: 'Running work, history and scheduled jobs', onPress: () => go('TaskCenter') },
  ];
  const activeBooks = books.filter((r) => r.status !== 'done').slice(0, 3);
  const activeRuns = longJobs.filter((j) => j.status === 'running' || j.status === 'paused').slice(0, 3);
  return (
    <View style={[styles.wrap, compact && styles.wrapCompact]} testID="long-tasks-panel">
      {!compact && (
        <View style={styles.head}>
          <Icon name="briefcase" size={16} color={colors.primary} />
          <Text style={[styles.title, { color: colors.text }]}>Long tasks</Text>
        </View>
      )}
      <Text style={[styles.note, { color: colors.textSecondary }]}>
        Books, long runs and overnight jobs work in every mode. In Agent mode they are shown here.
      </Text>
      <View style={styles.grid}>
        {actions.map((a) => (
          <TouchableOpacity key={a.id} accessibilityRole="button" accessibilityLabel={a.label} accessibilityHint={a.hint}
            onPress={a.onPress} style={[styles.action, { borderColor: colors.border, backgroundColor: colors.surface }]}
            testID={`long-task-${a.id}`}>
            <Icon name={a.icon} size={16} color={colors.primary} />
            <Text style={[styles.actionLabel, { color: colors.text }]}>{a.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {activeBooks.map((r) => (
        <View key={r.id} style={[styles.run, { borderColor: colors.border }]} testID={`long-task-book-${r.id}`}>
          <Text style={[styles.runTitle, { color: colors.text }]} numberOfLines={1}>{r.title}: {BOOK_STATUS[r.status] ?? r.status}</Text>
          <Text style={[styles.runMeta, { color: colors.textMuted }]} numberOfLines={2}>{bookProgress(r)}</Text>
          {r.status === 'running'
            ? <TouchableOpacity onPress={() => pauseBook(r.id)} testID={`long-task-book-pause-${r.id}`}><Text style={{ color: colors.primary }}>Pause</Text></TouchableOpacity>
            : <TouchableOpacity onPress={() => { if (!isBookDriving(r.id)) void runBook(r.id); }} testID={`long-task-book-run-${r.id}`}><Text style={{ color: colors.primary }}>{r.status === 'ready' ? 'Start writing' : 'Carry on'}</Text></TouchableOpacity>}
        </View>
      ))}
      {activeRuns.map((j) => {
        const done = j.units.filter((u) => !!j.results[u.id]).length;
        return (
          <View key={j.id} style={[styles.run, { borderColor: colors.border }]} testID={`long-task-longrun-${j.id}`}>
            <Text style={[styles.runTitle, { color: colors.text }]} numberOfLines={1}>{j.privateRun ? 'Private long run' : j.instruction || 'Untitled long run'}</Text>
            <Text style={[styles.runMeta, { color: colors.textMuted }]} numberOfLines={2}>{LONG_STATUS[j.status] ?? j.status}: {done} of {j.units.length} documents</Text>
            {j.status === 'running'
              ? <TouchableOpacity onPress={() => pauseLongRun(j.id)} testID={`long-task-longrun-pause-${j.id}`}><Text style={{ color: colors.primary }}>Pause</Text></TouchableOpacity>
              : <TouchableOpacity onPress={() => resumeLongRun(j.id)} testID={`long-task-longrun-resume-${j.id}`}><Text style={{ color: colors.primary }}>{j.savedDraft ? 'Start' : 'Resume'}</Text></TouchableOpacity>}
          </View>
        );
      })}
    </View>
  );
};

const createStyles = (colors: ReturnType<typeof useTheme>['colors']) => ({
  wrap: { marginHorizontal: SPACING.md, marginTop: SPACING.xs, padding: SPACING.sm, borderRadius: SPACING.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, gap: SPACING.xs },
  wrapCompact: { marginHorizontal: 0, marginTop: 0, borderWidth: 0, padding: 0 },
  head: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.xs },
  title: { ...TYPOGRAPHY.h3 },
  note: { ...TYPOGRAPHY.meta },
  grid: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.xs },
  action: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.xs, borderWidth: 1, borderRadius: SPACING.sm, paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs, minHeight: 36 },
  actionLabel: { ...TYPOGRAPHY.bodySmall },
  run: { gap: 2, paddingTop: SPACING.xs, borderTopWidth: 1 },
  runTitle: { ...TYPOGRAPHY.bodySmall },
  runMeta: { ...TYPOGRAPHY.metaSmall },
});

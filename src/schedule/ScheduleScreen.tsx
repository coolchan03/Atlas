import React, { useState } from 'react';
import { stepsFrom } from './createFromTool';
import { useLayoutClass } from '../hooks/useLayoutClass';
import { normalizeBrowseUrl } from '../services/browser/browserService';
import { Alert, ScrollView, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { Button } from '../components/Button';
import { describeTiming, nextOccurrence, nextTimeOfDay, type Repeat } from './due';
import { useSchedule, type ScheduledTask, type TaskKind } from './store';
import { runTask } from './runner';
import { QuickReminderBox } from './QuickReminderBox';
import { ScheduledSmsSection } from './ScheduledSmsSection';
import { BackgroundScheduleSection } from './BackgroundScheduleSection';
import { QuietHoursSection } from './QuietHoursSection';
import { VacationPauseSection } from './VacationPauseSection';
import { OvernightCard } from '../overnight/OvernightCard';
import { BookCard } from '../book/BookCard';
import { askForNotifications, alarmsAvailable } from './alarms';
import { ScheduleConditionPicker, ScheduleConditionStatus } from './ScheduleConditionControls';
import type { RunCondition } from './conditions';
import { ScheduleDependencyPicker, ScheduleDependencyStatus } from './ScheduleDependencyControls';
import { dependencyChoice } from './dependencies';
import { FONT_SIZE } from '../constants';
import { ICON_BUTTON } from '../constants/touch';

const REPEATS: { id: Repeat; label: string }[] = [
  { id: 'once', label: 'Once' }, { id: 'daily', label: 'Every day' }, { id: 'weekdays', label: 'Weekdays' }, { id: 'weekly', label: 'Weekly' },
];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Starting points: tap one, adjust, save. */
const IDEAS: { name: string; kind: TaskKind; prompt: string; repeat: Repeat; hour: number; minute: number; weekday?: number }[] = [
  { name: 'Morning briefing', kind: 'briefing', prompt: '', repeat: 'weekdays', hour: 7, minute: 30 },
  { name: 'Plan my day', kind: 'prompt', prompt: '/daily-planner Make a simple plan for my day. Ask nothing; assume a normal working day and leave room for breaks.', repeat: 'weekdays', hour: 8, minute: 0 },
  { name: 'Weekly review', kind: 'prompt', prompt: 'Give me a short weekly review template: what went well, what did not, and three goals for next week, with a question under each.', repeat: 'weekly', weekday: 0, hour: 18, minute: 0 },
  { name: 'Word of the day', kind: 'prompt', prompt: 'Give me one interesting English word with its meaning, an example sentence and where it comes from.', repeat: 'daily', hour: 9, minute: 0 },
  { name: 'Earnings page', kind: 'watch', prompt: 'Say what changed on this earnings page. List each changed figure as "was X, now Y": revenue, profit, guidance, the next report date. Say nothing about parts that did not change. If nothing about the results changed, say so in one line.', repeat: 'daily', hour: 8, minute: 0 },
  { name: 'Competitor pricing', kind: 'watch', prompt: 'Say what changed on this pricing page. List each plan whose price, limits or features changed as "was X, now Y", and any plan added or removed. Ignore wording changes that do not change what a customer pays or gets. If nothing that matters changed, say so in one line.', repeat: 'daily', hour: 8, minute: 0 },
];

const pad = (n: number) => String(n).padStart(2, '0');

type Draft = { id?: string; name: string; kind: TaskKind; prompt: string; url?: string; repeat: Repeat; hour: number; minute: number; weekday: number; saveAudio?: boolean; condition?: RunCondition; afterTaskId?: string; lead?: ScheduledTask['lead'] };
/** What the text box asks for, by kind. A routine's steps are one per line; a watch's text says what to tell the person. */
const PROMPT_HINT: Partial<Record<TaskKind, string>> = {
  prompt: 'What should the AI do? Start with /skill-name to use a skill, e.g. "/summarize the top tech news"',
  routine: 'The steps, one per line. Each step gets the answer of the step before.',
  watch: 'What to tell you when the page changes, e.g. "the new price" (optional)',
  leads: 'Who to look for, e.g. "bookkeeping for trades in Leeds" or "remote customer support"',
};
/** Whether the text is a web address the browser may open (https, not a private network). */
const webAddressOk = (raw: string | undefined): boolean => {
  if (!raw?.trim()) return false;
  try { normalizeBrowseUrl(raw); return true; } catch { return false; }
};
const blank = (): Draft => ({ name: '', kind: 'prompt', prompt: '', repeat: 'daily', hour: 8, minute: 0, weekday: 1 });

function Chip({ label, on, onPress, testID }: { label: string; on: boolean; onPress: () => void; testID?: string }) {
  const { colors } = useTheme();
  return (
    <TouchableOpacity onPress={onPress} testID={testID} accessibilityRole="button" accessibilityState={{ selected: on }}
      style={[styles.chip, on ? { borderColor: colors.primary, backgroundColor: colors.surface } : { borderColor: colors.border }]}>
      <Text style={{ color: on ? colors.primary : colors.textSecondary }}>{label}</Text>
    </TouchableOpacity>
  );
}

function Stepper({ label, value, onChange, testID }: { label: string; value: number; onChange: (v: number) => void; testID: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.stepper}>
      <TouchableOpacity style={ICON_BUTTON} onPress={() => onChange(-1)} testID={`${testID}-down`} accessibilityLabel={`${label} down`}><Icon name="minus-circle" size={24} color={colors.primary} /></TouchableOpacity>
      <Text style={[styles.big, { color: colors.text }]} testID={testID}>{pad(value)}</Text>
      <TouchableOpacity style={ICON_BUTTON} onPress={() => onChange(1)} testID={`${testID}-up`} accessibilityLabel={`${label} up`}><Icon name="plus-circle" size={24} color={colors.primary} /></TouchableOpacity>
    </View>
  );
}

/** Tasks the AI runs for you at a time you choose, while Atlas is open: a daily briefing, a plan, anything you can ask. */
/** Overnight plans are made on the Task center screen (their steps are chosen there), so they are shown but not edited here. */
const taskLabel = (t: ScheduledTask) => (t.kind === 'briefing' ? 'Daily briefing' : t.kind === 'overnight' ? 'Overnight plan' : t.kind === 'routine' ? 'Routine' : t.kind === 'watch' ? 'Watching a page' : t.kind === 'github' ? 'GitHub pull requests and checks' : t.kind === 'coding' ? 'Coding task' : t.kind === 'leads' ? 'Lead search' : 'Ask the AI');

/**
 * One scroll view on a phone (intro, settings, tasks, editor, in that order). On expanded layouts the tasks sit on the
 * left and the editor plus the plan and quiet-hour settings on the right, so neither column is left empty.
 */
const SchedulePanes: React.FC<{ twoPane: boolean; intro: React.ReactNode; settings: React.ReactNode; list: React.ReactNode; form: React.ReactNode }> = ({ twoPane, intro, settings, list, form }) => {
  if (!twoPane) return <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">{intro}{settings}{list}{form}</ScrollView>;
  return (
    <View style={styles.twoPane}>
      <ScrollView style={styles.paneHalf} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled" testID="schedule-list-pane">{intro}{list}</ScrollView>
      <ScrollView style={styles.paneHalf} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled" testID="schedule-form-pane">{form}{settings}</ScrollView>
    </View>
  );
};

export const ScheduleScreen: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => {
  const { twoPane } = useLayoutClass();
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const { tasks, add, update, remove } = useSchedule();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const save = () => {
    if (!draft) return;
    const fields = {
      name: draft.name.trim() || (draft.kind === 'briefing' ? 'Daily briefing' : 'Scheduled task'),
      kind: draft.kind, prompt: draft.kind === 'briefing' ? '' : draft.prompt.trim(),
      steps: draft.kind === 'routine' ? stepsFrom(draft.prompt) : undefined,
      url: draft.kind === 'watch' ? normalizeBrowseUrl(draft.url ?? '') : undefined,
      condition: draft.condition, afterTaskId: draft.afterTaskId,
      repeat: draft.repeat, hour: draft.hour, minute: draft.minute,
      weekday: draft.repeat === 'weekly' ? draft.weekday : undefined,
      saveAudio: draft.kind === 'briefing' ? !!draft.saveAudio : undefined,
      lead: draft.kind === 'leads' ? draft.lead : undefined,
      onceAt: draft.repeat === 'once' ? nextTimeOfDay(draft.hour, draft.minute, Date.now()) : undefined,
    };
    if (draft.id) update(draft.id, { ...fields, enabled: true, lastError: undefined });
    else add(fields);
    setDraft(null);
    if (alarmsAvailable()) void askForNotifications();
  };
  const canSave = !!draft && (draft.kind === 'briefing' || (draft.kind === 'watch' ? webAddressOk(draft.url) : !!draft.prompt.trim())) &&
    (draft.afterTaskId === undefined || dependencyChoice(draft.id, draft.afterTaskId, tasks));
  const runNow = async (t: ScheduledTask) => {
    setBusy(t.id);
    const error = await runTask(t.id);
    setBusy(null);
    if (error) Alert.alert('Could not run it', error);
  };
  const open = (t: ScheduledTask) => {
    if (t.kind === 'briefing') { navigation.navigate('DailyBrief'); return; }
    if (!t.lastChatId) return;
    update(t.id, { resultSeen: true });
    navigation.navigate('Chat', { conversationId: t.lastChatId });
  };
  const confirmDelete = (t: ScheduledTask) => Alert.alert('Delete this task?', t.name, [
    { text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => remove(t.id) },
  ]);
  const edit = (t: ScheduledTask) => setDraft({ id: t.id, name: t.name, kind: t.kind, prompt: t.prompt, url: t.url, repeat: t.repeat, hour: t.hour, minute: t.minute, weekday: t.weekday ?? 1, saveAudio: t.saveAudio, condition: t.condition, afterTaskId: t.afterTaskId, lead: t.lead });
  const bump = (field: 'hour' | 'minute', by: number) => setDraft((d) => {
    if (!d) return d;
    return field === 'hour' ? { ...d, hour: (d.hour + by + 24) % 24 } : { ...d, minute: (d.minute + by * 5 + 60) % 60 };
  });

  const panes = (
      <SchedulePanes twoPane={twoPane} intro={(
        <Text style={[styles.meta, { color: colors.textMuted }]}>
          At the time you set, Atlas shows a notification. Tasks run when Atlas is open and, if enabled below, can also run while it is closed. Missed tasks catch up when you return. Each answer is kept as a chat, and a row on Home tells you it is ready.
        </Text>
      )} settings={(
        <>
        <OvernightCard onPlayVacation={(language, mode) => navigation.navigate('VacationGame', { language, mode })} />
        <BookCard />
        <QuietHoursSection />
        <VacationPauseSection />
        <BackgroundScheduleSection />
        <QuickReminderBox />
        <ScheduledSmsSection />
        </>
      )} list={(
        <>
        {tasks.map((t) => {
          const next = t.enabled ? nextOccurrence(t, Date.now()) : null;
          return (
            <View key={t.id} style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID={`task-${t.id}`}>
              <View style={styles.row}>
                <View style={styles.flex}>
                  <Text style={[styles.name, { color: colors.text }]}>{t.name}</Text>
                  <Text style={[styles.meta, { color: colors.textSecondary }]}>{taskLabel(t)} · {describeTiming(t)}</Text>
                </View>
                <Switch accessibilityLabel={`Run ${t.name}`} value={t.enabled} onValueChange={(on) => update(t.id, { enabled: on })} testID={`task-switch-${t.id}`} />
              </View>
              <ScheduleConditionStatus task={t} />
              <ScheduleDependencyStatus task={t} tasks={tasks} />
              {!!next && <Text style={[styles.meta, { color: colors.textMuted }]}>Next: {new Date(next).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })}</Text>}
              {!!t.lastRunAt && <Text style={[styles.meta, { color: colors.textMuted }]}>Last ran {new Date(t.lastRunAt).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })}</Text>}
              {!!t.lastError && <Text style={[styles.meta, { color: colors.error }]} testID={`task-error-${t.id}`}>Last try failed: {t.lastError}</Text>}
              <View style={styles.actions}>
                <TouchableOpacity onPress={() => runNow(t)} disabled={busy !== null} testID={`task-run-${t.id}`}><Text style={{ color: colors.primary }}>{busy === t.id ? 'Running…' : 'Run now'}</Text></TouchableOpacity>
                {(!!t.lastChatId || t.kind === 'briefing') && <TouchableOpacity onPress={() => open(t)} testID={`task-open-${t.id}`}><Text style={{ color: colors.primary }}>{t.kind === 'briefing' ? 'Open briefing' : 'Open the last answer'}</Text></TouchableOpacity>}
                {t.kind !== 'overnight' && <TouchableOpacity onPress={() => edit(t)} testID={`task-edit-${t.id}`}><Text style={{ color: colors.primary }}>Edit</Text></TouchableOpacity>}
                <TouchableOpacity onPress={() => confirmDelete(t)} testID={`task-delete-${t.id}`}><Text style={{ color: colors.error }}>Delete</Text></TouchableOpacity>
              </View>
            </View>
          );
        })}
        {!tasks.length && !draft && <Text style={[styles.meta, { color: colors.textMuted }]} testID="schedule-empty">Nothing scheduled yet.</Text>}

        {!draft && (
          <>
            <Button title="New task" onPress={() => setDraft(blank())} testID="task-new" />
            <Text style={[styles.meta, { color: colors.textMuted }]}>Or start from an idea:</Text>
            <View style={styles.chips}>
              {IDEAS.map((i) => <Chip key={i.name} label={i.name} on={false} testID={`idea-${i.name.toLowerCase().replace(/\s+/g, '-')}`}
                onPress={() => setDraft({ name: i.name, kind: i.kind, prompt: i.prompt, repeat: i.repeat, hour: i.hour, minute: i.minute, weekday: i.weekday ?? 1 })} />)}
            </View>
          </>
        )}

        </>
      )} form={(
        <>
        {!!draft && (
          <View style={[styles.card, { borderColor: colors.primary, backgroundColor: colors.surface }]} testID="task-form">
            <Text style={[styles.name, { color: colors.text }]}>{draft.id ? 'Edit task' : 'New task'}</Text>
            <TextInput value={draft.name} onChangeText={(name) => setDraft({ ...draft, name })} placeholder="Name" placeholderTextColor={colors.textMuted}
              style={[styles.input, { color: colors.text, borderColor: colors.border }]} testID="task-name" />
            <View style={styles.chips}>
              <Chip label="Ask the AI" on={draft.kind === 'prompt'} onPress={() => setDraft({ ...draft, kind: 'prompt' })} testID="task-kind-prompt" />
              <Chip label="Daily briefing" on={draft.kind === 'briefing'} onPress={() => setDraft({ ...draft, kind: 'briefing' })} testID="task-kind-briefing" />
              <Chip label="Routine of steps" on={draft.kind === 'routine'} onPress={() => setDraft({ ...draft, kind: 'routine' })} testID="task-kind-routine" />
              <Chip label="Watch a page" on={draft.kind === 'watch'} onPress={() => setDraft({ ...draft, kind: 'watch' })} testID="task-kind-watch" />
              <Chip label="GitHub pull requests and checks" on={draft.kind === 'github'} onPress={() => setDraft({ ...draft, kind: 'github' })} testID="task-kind-github" />
              <Chip label="Coding task" on={draft.kind === 'coding'} onPress={() => setDraft({ ...draft, kind: 'coding' })} testID="task-kind-coding" />
            </View>
            {draft.kind === 'watch' && (
              <TextInput value={draft.url ?? ''} onChangeText={(url) => setDraft({ ...draft, url })} placeholder="The web address to watch" placeholderTextColor={colors.textMuted}
                autoCapitalize="none" autoCorrect={false} keyboardType="url" style={[styles.input, { color: colors.text, borderColor: colors.border }]} testID="task-url" />
            )}
            {draft.kind === 'briefing' && (
              <View style={styles.chips}>
                <Chip label="Also save it as an audio file" on={!!draft.saveAudio} onPress={() => setDraft({ ...draft, saveAudio: !draft.saveAudio })} testID="task-save-audio" />
              </View>
            )}
            {(draft.kind === 'prompt' || draft.kind === 'routine' || draft.kind === 'watch' || draft.kind === 'leads') && (
              <TextInput value={draft.prompt} onChangeText={(prompt) => setDraft({ ...draft, prompt })} multiline testID="task-prompt"
                placeholder={PROMPT_HINT[draft.kind]} placeholderTextColor={colors.textMuted}
                style={[styles.input, styles.multi, { color: colors.text, borderColor: colors.border }]} />
            )}
            <View style={styles.chips}>
              {REPEATS.map((r) => <Chip key={r.id} label={r.label} on={draft.repeat === r.id} onPress={() => setDraft({ ...draft, repeat: r.id })} testID={`task-repeat-${r.id}`} />)}
            </View>
            {draft.repeat === 'weekly' && (
              <View style={styles.chips}>
                {DAYS.map((d, i) => <Chip key={d} label={d} on={draft.weekday === i} onPress={() => setDraft({ ...draft, weekday: i })} testID={`task-day-${i}`} />)}
              </View>
            )}
            <View style={styles.row}>
              <Stepper label="Hour" value={draft.hour} onChange={(by) => bump('hour', by)} testID="task-hour" />
              <Text style={[styles.big, { color: colors.text }]}>:</Text>
              <Stepper label="Minute" value={draft.minute} onChange={(by) => bump('minute', by)} testID="task-minute" />
            </View>
            <ScheduleConditionPicker value={draft.condition} onChange={condition => setDraft({ ...draft, condition })} />
            <ScheduleDependencyPicker id={draft.id} value={draft.afterTaskId} tasks={tasks} onChange={afterTaskId => setDraft({ ...draft, afterTaskId })} />
            <View style={styles.actions}>
              <Button title="Save" onPress={save} disabled={!canSave} testID="task-save" />
              <Button title="Cancel" variant="ghost" onPress={() => setDraft(null)} testID="task-cancel" />
            </View>
          </View>
        )}
        </>
      )} />
  );
  // Inside Tasks the schedule list is one tab, so it has no header or safe area of its own.
  if (embedded) return panes;
  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity style={ICON_BUTTON} onPress={() => navigation.goBack()} accessibilityLabel="Back"><Icon name="arrow-left" size={20} color={colors.text} /></TouchableOpacity>
        <Text style={[styles.title, { color: colors.text }]}>Scheduled tasks</Text>
      </View>
      {panes}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 },
  title: { fontSize: FONT_SIZE.display, fontWeight: '400' },
  body: { padding: 16, gap: 12, paddingBottom: 60 },
  meta: { fontSize: FONT_SIZE.compact },
  card: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, justifyContent: 'space-between' },
  flex: { flex: 1 },
  name: { fontSize: FONT_SIZE.subtitle, fontWeight: '400' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, alignItems: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8 },
  input: { borderWidth: 1, borderRadius: 8, padding: 10 },
  multi: { minHeight: 90, textAlignVertical: 'top' },
  big: { fontSize: FONT_SIZE.display, minWidth: 36, textAlign: 'center' },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  twoPane: { flex: 1, flexDirection: 'row' as const, gap: 16 },
  paneHalf: { flex: 1 },
});

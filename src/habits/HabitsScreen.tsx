import React, { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { ScreenHeader } from '../components/ScreenHeader';
import { saveReminder } from '../schedule/reminders';
import { shareItem } from '../utils/shareItem';
import { dateKey, isDone, PRESETS, streak, summaryLines, week, type Habit } from './habits';
import { useHabits } from './store';

const fail = (e: { error: string } | null): void => { if (e) Alert.alert('Cannot save', e.error); };

function Bars({ habit, days }: { habit: Habit; days: ReturnType<typeof week>['days'] }): React.ReactElement {
  const { colors } = useTheme();
  const top = Math.max(1, ...days.map((d) => d.value ?? 0), habit.goal ?? 0);
  return (
    <View style={styles.bars} testID={`habit-bars-${habit.id}`}>
      {days.map((d) => <View key={d.date} style={[styles.bar, { height: 4 + Math.round(((d.value ?? 0) / top) * 24), backgroundColor: d.done ? colors.primary : colors.border }]} />)}
    </View>
  );
}

/** Habits and numbers for each day (water, sleep, steps, mood, medication), with streaks and a weekly summary counted from what you logged. */
export const HabitsScreen: React.FC = () => {
  const { colors } = useTheme();
  const { habits, log } = useHabits();
  const [custom, setCustom] = useState('');
  const [note, setNote] = useState('');
  const today = dateKey(Date.now());
  const text = { color: colors.text, ...TYPOGRAPHY.body };
  const meta = { color: colors.textMuted, ...TYPOGRAPHY.meta };
  const free = PRESETS.filter((p) => !habits.some((h) => h.name === p.name));
  const set = (id: string, value: number | null): void => fail(useHabits.getState().set(id, today, value));
  const addPreset = (p: Omit<Habit, 'id'>): void => { const r = useHabits.getState().add(p); if ('error' in r) Alert.alert('Cannot add', r.error); };

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']}>
      <ScreenHeader title="Habits and health log" />
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <Text style={meta}>Write down what you did today. Streaks and weekly summaries are counted from what you logged. This is a log, not medical advice. It stays on this phone and is part of Atlas backups.</Text>
        {habits.length === 0 && <Text style={text} testID="habit-none">Add a habit below to start.</Text>}
        {habits.map((h) => {
          const value = log[h.id]?.[today];
          const w = week(h, log, today);
          const s = streak(h, log, today);
          return (
            <Card key={h.id} title={h.name} testID={`habit-${h.id}`}>
              <Text style={meta} testID={`habit-streak-${h.id}`}>Streak: {s} day{s === 1 ? '' : 's'} · this week {w.doneDays} of 7{w.average !== null && h.kind === 'number' ? ` · average ${w.average}${h.unit ? ` ${h.unit}` : ''}${w.trend === 'up' ? ', higher than last week' : w.trend === 'down' ? ', lower than last week' : ''}` : ''}</Text>
              <Bars habit={h} days={w.days} />
              {h.kind === 'check'
                ? <Button title={isDone(h, value) ? 'Done today (tap to undo)' : 'Mark done today'} size="small" variant={isDone(h, value) ? 'primary' : 'outline'} onPress={() => set(h.id, isDone(h, value) ? null : 1)} testID={`habit-toggle-${h.id}`} />
                : (
                  <View style={styles.row}>
                    <TextInput style={[styles.input, { color: colors.text, borderColor: colors.border }]} value={value === undefined ? '' : String(value)} onChangeText={(v) => { const n = Number(v.replace(',', '.')); if (v === '') set(h.id, null); else if (Number.isFinite(n)) set(h.id, n); }} keyboardType="decimal-pad" placeholder={h.goal ? `goal ${h.atMost ? 'at most ' : ''}${h.goal}` : h.unit ?? 'amount'} placeholderTextColor={colors.textMuted} testID={`habit-value-${h.id}`} />
                    <Text style={meta}>{h.unit}</Text>
                    <Button title="+1" size="small" variant="outline" onPress={() => set(h.id, (value ?? 0) + 1)} testID={`habit-plus-${h.id}`} />
                  </View>
                )}
              <View style={styles.row}>
                <Button title="Remind me daily at 20:00" size="small" variant="ghost" onPress={() => { saveReminder({ text: `Log ${h.name}`, repeat: 'daily', hour: 20, minute: 0 }); setNote(`A daily reminder for ${h.name} is set. See it under Scheduled tasks.`); }} testID={`habit-remind-${h.id}`} />
                <Button title="Remove" size="small" variant="ghost" onPress={() => Alert.alert(`Remove ${h.name}?`, 'Its log is removed too.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: () => useHabits.getState().remove(h.id) }])} testID={`habit-remove-${h.id}`} />
              </View>
            </Card>
          );
        })}
        {!!note && <Text style={meta} testID="habit-note">{note}</Text>}
        <Card title="Add a habit">
          <View style={styles.row}>{free.map((p) => <Button key={p.name} title={p.name} size="small" variant="outline" onPress={() => addPreset(p)} testID={`habit-preset-${p.name}`} />)}</View>
          <TextInput style={[styles.input, styles.wide, { color: colors.text, borderColor: colors.border }]} value={custom} onChangeText={setCustom} placeholder="Or your own (a yes or no habit)" placeholderTextColor={colors.textMuted} testID="habit-custom" />
          <Button title="Add it" size="small" disabled={!custom.trim()} onPress={() => { addPreset({ name: custom, kind: 'check' }); setCustom(''); }} testID="habit-add-custom" />
        </Card>
        {habits.length > 0 && <Button title="Share this week's summary" variant="outline" onPress={() => { void shareItem({ title: 'Habit summary', text: summaryLines(habits, log, today).join('\n') }); }} testID="habit-share" />}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  body: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 60 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm, alignItems: 'center' },
  input: { borderWidth: 1, borderRadius: 8, padding: SPACING.sm, minWidth: 90, ...TYPOGRAPHY.body },
  wide: { alignSelf: 'stretch' },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: SPACING.xs, height: 30 },
  bar: { flex: 1, borderRadius: 2 },
});

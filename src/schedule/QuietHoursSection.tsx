import React, { useState } from 'react';
import { StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { parseClock } from './due';
import { useQuietHours } from './quietHours';
import { useResultAlerts } from './resultAlerts';

const minutesToText = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

interface TimeField { value: string; onChange: (t: string) => void; stored: number; label: string; testID: string; commit: (m: number) => void }

/** Quiet hours on the scheduled-task screen: scheduled tasks wait while the window is on. Times are typed as 22:00 or 10pm. */
export function QuietHoursSection() {
  const { colors } = useTheme();
  const quiet = useQuietHours((s) => s.quiet);
  const setQuiet = useQuietHours((s) => s.setQuiet);
  const resultAlerts = useResultAlerts((s) => s.enabled);
  const [start, setStart] = useState(minutesToText(quiet.startMinute));
  const [end, setEnd] = useState(minutesToText(quiet.endMinute));
  const field = ({ value, onChange, stored, label, testID, commit }: TimeField) => (
    <TextInput
      value={value} onChangeText={onChange} accessibilityLabel={label} testID={testID} keyboardType="numbers-and-punctuation"
      onEndEditing={() => {
        const c = parseClock(value);
        const minute = c ? c.hour * 60 + c.minute : stored; // a time that does not parse goes back to the saved one
        commit(minute);
        onChange(minutesToText(minute));
      }}
      style={[styles.input, { borderColor: colors.border, color: colors.text, backgroundColor: colors.surface }]}
    />
  );
  return (
    <View style={styles.section} testID="quiet-hours">
      <View style={styles.row}>
        <Text style={[styles.label, { color: colors.text }]}>Quiet hours</Text>
        <Switch accessibilityLabel="Quiet hours" value={quiet.enabled} onValueChange={(v) => setQuiet({ enabled: v })} testID="quiet-hours-switch" />
      </View>
      {quiet.enabled && (
        <View style={styles.row}>
          {field({ value: start, onChange: setStart, stored: quiet.startMinute, label: 'Quiet from (start)', testID: 'quiet-start', commit: (m) => setQuiet({ startMinute: m }) })}
          <Text style={{ color: colors.textMuted }}>to</Text>
          {field({ value: end, onChange: setEnd, stored: quiet.endMinute, label: 'Quiet until (end)', testID: 'quiet-end', commit: (m) => setQuiet({ endMinute: m }) })}
        </View>
      )}
      <Text style={[styles.note, { color: colors.textSecondary }]}>Scheduled tasks wait during these hours and run when they end.</Text>
      <View style={styles.row}>
        <Text style={[styles.label, { color: colors.text }]}>Tell me what a task found</Text>
        <Switch accessibilityLabel="Tell me what a task found" value={resultAlerts} onValueChange={(v) => useResultAlerts.getState().setEnabled(v)} testID="result-alerts-switch" />
      </View>
      <Text style={[styles.note, { color: colors.textSecondary }]}>When a task Atlantis ran finds something, a notification shows the start of it. Not during quiet hours.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: SPACING.sm, paddingVertical: SPACING.md },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SPACING.sm },
  label: { flex: 1, ...TYPOGRAPHY.body },
  input: { borderWidth: 1, borderRadius: 8, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, minWidth: 90, ...TYPOGRAPHY.body },
  note: { ...TYPOGRAPHY.bodySmall },
});

import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useTheme } from '../theme';
import { Button } from '../components/Button';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useVacationPauses } from './vacationStore';

/** Vacation pauses on the scheduled-task screen: scheduled tasks do not run on the days typed here, and run after they end. */
export function VacationPauseSection() {
  const { colors } = useTheme();
  const pauses = useVacationPauses((s) => s.pauses);
  const addPause = useVacationPauses((s) => s.addPause);
  const removePause = useVacationPauses((s) => s.removePause);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [error, setError] = useState('');

  const add = () => {
    try {
      addPause(from, to);
      setFrom('');
      setTo('');
      setError('');
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const input = ({ value, onChange, label, testID }: { value: string; onChange: (t: string) => void; label: string; testID: string }) => (
    <TextInput
      value={value} onChangeText={onChange} accessibilityLabel={label} testID={testID} placeholder="YYYY-MM-DD"
      placeholderTextColor={colors.textMuted} autoCapitalize="none"
      style={[styles.input, { borderColor: colors.border, color: colors.text, backgroundColor: colors.surface }]}
    />
  );

  return (
    <View style={styles.section} testID="vacation-pauses">
      <Text style={[styles.label, { color: colors.text }]}>Vacation pause</Text>
      <View style={styles.row}>
        {input({ value: from, onChange: setFrom, label: 'Vacation starts', testID: 'vacation-from' })}
        <Text style={{ color: colors.textMuted }}>to</Text>
        {input({ value: to, onChange: setTo, label: 'Vacation ends', testID: 'vacation-to' })}
      </View>
      <Button title="Pause learning" variant="outline" size="small" onPress={add} disabled={!from.trim() || !to.trim()} testID="vacation-add" />
      {!!error && <Text style={[styles.note, { color: colors.error }]} testID="vacation-error">{error}</Text>}
      {pauses.map((p) => (
        <View key={p.id} style={styles.row} testID={`vacation-${p.id}`}>
          <Text style={[styles.label, { color: colors.text }]}>{`${p.from} to ${p.to}`}</Text>
          <Button title="Remove" variant="ghost" size="small" onPress={() => removePause(p.id)} testID={`vacation-remove-${p.id}`} />
        </View>
      ))}
      <Text style={[styles.note, { color: colors.textSecondary }]}>Scheduled tasks wait during these days and run when they end.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: SPACING.sm, paddingVertical: SPACING.md },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SPACING.sm },
  label: { flex: 1, ...TYPOGRAPHY.body },
  input: { flex: 1, borderWidth: 1, borderRadius: 8, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, ...TYPOGRAPHY.body },
  note: { ...TYPOGRAPHY.bodySmall },
});

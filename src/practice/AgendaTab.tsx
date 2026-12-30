/** The business calendar: deadlines, planned posts and dated records, kept in the app. The phone calendar is not touched. */
import React, { useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { Button } from '../components/Button';
import { useThemedStyles } from '../theme/useThemedStyles';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { saveText } from '../study/exportFiles';
import { dayText } from './clients';
import { calendarFile } from './calendarFile';
import { agendaOf } from './agenda';
import { usePractice } from './practiceStore';

const FILTERS = [['all', 'Everything'], ['deadline', 'Deadlines'], ['post', 'Content'], ['work', 'Work and admin']] as const;

export const AgendaTab: React.FC<{ projectId?: string }> = ({ projectId }) => {
  const styles = useThemedStyles(createStyles);
  const clients = usePractice((s) => s.getWorkspace(projectId).clients);
  const records = usePractice((s) => s.getWorkspace(projectId).records) ?? [];
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>('all');
  const [said, setSaid] = useState('');
  const today = dayText(Date.now());
  const days = agendaOf(clients, records).filter((e) => filter === 'all' || e.type === filter);
  const exportFile = () => {
    const file = calendarFile(clients, records);
    if (!file.count) { setSaid('No open dates to export.'); return; }
    saveText(`business-calendar-${today}.ics`, file.text)
      .then((where) => setSaid(where ? `Saved ${file.count} dates to ${where}.` : 'Not saved.'))
      .catch((e: Error) => setSaid(`Could not save the file: ${e.message}`));
  };
  return (
    <View style={styles.box} testID="agenda-tab">
      <Text style={styles.meta}>This calendar stays in Atlantis. Nothing goes to your phone or online calendar unless you export a file and import it there.</Text>
      <View style={styles.row}>
        {FILTERS.map(([id, label]) => (
          <TouchableOpacity key={id} onPress={() => setFilter(id)} accessibilityRole="tab" accessibilityState={{ selected: filter === id }} style={[styles.chip, filter === id && styles.chipOn]} testID={`agenda-filter-${id}`}>
            <Text style={filter === id ? styles.chipTextOn : styles.chipText}>{label}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {days.length ? days.map((e) => (
        <View key={e.id} style={styles.card}>
          <Text style={e.day < today ? styles.late : styles.meta}>{e.day}</Text>
          <Text style={styles.name}>{e.title}</Text>
        </View>
      )) : <Text style={styles.meta}>Nothing dated yet.</Text>}
      <Button title="Export a calendar file" size="small" variant="outline" onPress={exportFile} testID="agenda-export" />
      {said ? <Text style={styles.meta}>{said}</Text> : null}
    </View>
  );
};

const createStyles = (colors: ThemeColors) => ({
  box: { gap: SPACING.sm },
  row: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.xs },
  card: { padding: SPACING.sm, borderWidth: 1, borderColor: colors.border, borderRadius: 8, backgroundColor: colors.surface },
  chip: { paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs, borderRadius: 16, borderWidth: 1, borderColor: colors.border },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { ...TYPOGRAPHY.bodySmall, color: colors.text },
  chipTextOn: { ...TYPOGRAPHY.bodySmall, color: colors.background },
  name: { ...TYPOGRAPHY.body, color: colors.text },
  meta: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
  late: { ...TYPOGRAPHY.meta, color: colors.error },
});

import React, { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { Button } from '../components/Button';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useTheme } from '../theme';
import type { LongJob } from './types';
import { unitMessage } from './format';
import { removePendingLongRunUnit, movePendingLongRunUnit, retryFailedLongRun } from './service';
import { whatToTry } from '../utils/whatToTry';

export function LongRunPlan({ job }: { job: LongJob }) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const [limit, setLimit] = useState(12);
  const pending = job.units.filter((u) => !job.results[u.id]);
  const remove = (id: string) => {
    Alert.alert('Remove pending document?', 'This removes the document from this run only. The original file is unchanged.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => { void removePendingLongRunUnit(job.id, id).catch(e => Alert.alert('Could not edit run', whatToTry(e))); } },
    ]);
  };
  return (
    <View style={styles.list}>
      <Button title={open ? 'Hide task plan' : 'View task plan'} size="small" variant="outline" onPress={() => setOpen(!open)} testID={`longrun-plan-${job.id}`} />
      {open && <>
        <Text style={{ ...TYPOGRAPHY.bodySmall, color: colors.textSecondary }}>Pause to remove or reorder remaining documents. Completed results are kept, even if you change the task.</Text>
        {job.units.slice(0, limit).map((unit, i) => {
          const result = job.results[unit.id];
          const p = pending.findIndex((u) => u.id === unit.id);
          const duplicate = unit.duplicateOf ? job.units.find((u) => u.id === unit.duplicateOf)?.name : undefined;
          return (
            <View key={unit.id} style={[styles.item, { borderColor: colors.border }]}>
              <Text style={{ ...TYPOGRAPHY.bodySmall, color: colors.text }}>{`${i + 1}. ${unit.name}`}</Text>
              <Text style={{ ...TYPOGRAPHY.bodySmall, color: result?.error ? colors.error : colors.textMuted }}>{result?.error ? `Failed: ${result.error}` : result ? 'Processed' : 'Pending'}{duplicate ? ` · Same picked input as ${duplicate}` : ''}</Text>
              {!!result && <Text selectable style={{ ...TYPOGRAPHY.bodySmall, color: colors.text }}>{unitMessage(job, unit.id)}</Text>}
              {job.status === 'paused' && p >= 0 && <View style={styles.row}>
                <Button title="Move up" size="small" variant="ghost" disabled={p === 0} onPress={() => movePendingLongRunUnit(job.id, unit.id, -1)} />
                <Button title="Move down" size="small" variant="ghost" disabled={p === pending.length - 1} onPress={() => movePendingLongRunUnit(job.id, unit.id, 1)} />
                <Button title="Remove pending" size="small" variant="ghost" onPress={() => remove(unit.id)} testID={`longrun-remove-unit-${unit.id}`} />
              </View>}
              {job.status === 'done' && !job.activity && !!result?.error && <Button title="Retry this document" size="small" variant="outline" onPress={() => retryFailedLongRun(job.id, unit.id)} />}
            </View>
          );
        })}
        {[job.overview, job.conflicts, job.glossary].filter(Boolean).map((text, i) => <Text key={i} selectable style={{ ...TYPOGRAPHY.bodySmall, color: colors.text }}>{text}</Text>)}
        {limit < job.units.length && <Button title="Show more documents" size="small" variant="ghost" onPress={() => setLimit((n) => n + 24)} />}
      </>}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: SPACING.xs },
  item: { borderBottomWidth: 1, paddingVertical: SPACING.xs, gap: SPACING.xs },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
});

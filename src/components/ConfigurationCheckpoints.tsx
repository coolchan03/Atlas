import React from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { Button } from './Button';
import { useTheme } from '../theme';
import { generateId } from '../utils/generateId';
import { keepCheckpoint, type Checkpoint } from '../configuration/checkpoints';
import { FONT_SIZE } from '../constants';

export function ConfigurationCheckpoints<T>({ history, readSaved, save, restore }: {
  history?: Checkpoint<T>[];
  readSaved: () => T;
  save: (history: Checkpoint<T>[]) => void;
  restore: (settings: T) => void;
}) {
  const { colors } = useTheme();
  const perform = (fn: () => void) => {
    try { fn(); } catch (e) { Alert.alert('Checkpoint', String((e as Error)?.message ?? e)); }
  };
  return <View style={styles.panel} testID="configuration-checkpoints">
    <Text style={[styles.title, { color: colors.text }]}>Configuration checkpoints</Text>
    <Text style={{ color: colors.textSecondary }}>Save the last saved settings, not unsaved edits. Restoring changes settings only; chats, documents, memories and test results stay intact. Up to 10 checkpoints.</Text>
    <Button title="Save checkpoint" variant="outline" disabled={(history?.length ?? 0) >= 10} onPress={() => perform(() => save(keepCheckpoint(history, { id: generateId(), at: Date.now(), settings: readSaved() })))} testID="save-config-checkpoint" />
    {(history ?? []).map(item => <View key={item.id} style={styles.panel}>
      <Text style={{ color: colors.text }}>{new Date(item.at).toLocaleString()}</Text>
      <View style={styles.row}>
        <Button title="Restore" variant="outline" onPress={() => Alert.alert('Restore saved settings?', 'This replaces the current configuration, including unsaved edits. Save a new checkpoint first if needed.', [
          { text: 'Cancel', style: 'cancel' }, { text: 'Restore', onPress: () => perform(() => restore(item.settings)) },
        ])} />
        <Button title="Delete" variant="outline" onPress={() => Alert.alert('Delete checkpoint?', 'The current configuration will not change.', [
          { text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => perform(() => save((history ?? []).filter(x => x.id !== item.id))) },
        ])} />
      </View>
    </View>)}
  </View>;
}
const styles = StyleSheet.create({
  panel: { gap: 8, paddingVertical: 8 },
  title: { fontSize: FONT_SIZE.subtitle, fontWeight: '400' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});

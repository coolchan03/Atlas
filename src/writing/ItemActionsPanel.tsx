/** Summarise, elaborate or start a book from the document that is open. The result is saved as a new document. */
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '../components/Button';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useTheme } from '../theme';
import { elaborateItem, startBookFromItem, summarizeItem, type WorkItem } from './itemActions';

type Action = 'summary' | 'elaborate' | 'book';

export function ItemActionsPanel({ item }: { item: WorkItem }) {
  const { colors } = useTheme();
  const [busy, setBusy] = useState<Action | null>(null);
  const [result, setResult] = useState('');
  const run = async (action: Action): Promise<void> => {
    if (busy) return;
    setBusy(action); setResult('');
    try {
      if (action === 'summary') setResult(await summarizeItem(item));
      else if (action === 'elaborate') setResult(await elaborateItem(item));
      else setResult(startBookFromItem(item));
    } catch (e) {
      setResult(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setBusy(null);
    }
  };
  return (
    <View style={styles.box} testID="item-actions">
      <View style={styles.row}>
        <Button title={busy === 'summary' ? 'Summarising' : 'Summarise'} variant="outline" size="small" disabled={!!busy || !item.text.trim()} onPress={() => run('summary')} testID="item-action-summary" />
        <Button title={busy === 'elaborate' ? 'Writing' : 'Elaborate'} variant="outline" size="small" disabled={!!busy || !item.text.trim()} onPress={() => run('elaborate')} testID="item-action-elaborate" />
        <Button title="Write a book from this" variant="outline" size="small" disabled={!!busy || !item.text.trim()} onPress={() => run('book')} testID="item-action-book" />
      </View>
      {!!result && <Text style={[styles.meta, { color: colors.text }]} testID="item-action-result">{result}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: SPACING.sm, paddingVertical: SPACING.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  meta: { ...TYPOGRAPHY.bodySmall },
});

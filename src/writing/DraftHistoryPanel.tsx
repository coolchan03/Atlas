import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { Button } from '../components/Button';
import { SPACING, TYPOGRAPHY } from '../constants';
import { DraftHistory } from './draftHistory';
import { useDraftHistory } from './draftHistoryStore';

const NO_VERSIONS: never[] = [];
const MARK = { added: '+ ', removed: '- ', same: '  ' } as const;

/** Saved versions of a document, newest last. Pick two to see what changed between them, line by line. */
export function DraftHistoryPanel({ historyKey }: { historyKey: string }) {
  const { colors } = useTheme();
  const versions = useDraftHistory((s) => s.versions[historyKey] ?? NO_VERSIONS);
  const [picked, setPicked] = useState<number[]>([]);

  if (!versions.length) return <Text style={[styles.note, { color: colors.textSecondary }]} testID="draft-history-empty">No saved versions yet. Save the document to keep one.</Text>;

  const toggle = (n: number) => setPicked((p) => (p.includes(n) ? p.filter((x) => x !== n) : [...p, n].slice(-2)));
  // With nothing picked, the last two versions are compared.
  const [a, b] = picked.length === 2 ? [Math.min(...picked), Math.max(...picked)] : [Math.max(1, versions.length - 1), versions.length];

  // The history class numbers versions 1..n in the order saved, so the stored list is replayed into it to diff.
  const history = new DraftHistory();
  versions.forEach((v) => history.save(v.text));
  const diff = a !== b ? history.diff(a, b) : [];

  return (
    <View style={styles.section} testID="draft-history">
      {versions.map((v) => (
        <View key={v.n} style={styles.row}>
          <Button title={`v${v.n}`} variant={v.n === a || v.n === b ? 'primary' : 'outline'} size="small" onPress={() => toggle(v.n)} testID={`version-${v.n}`} />
          <Text style={[styles.note, { color: colors.textSecondary }]}>{new Date(v.savedAt).toLocaleString()}</Text>
        </View>
      ))}
      {diff.map((line, i) => (
        <Text key={i} style={[styles.diff, { color: line.kind === 'same' ? colors.textSecondary : colors.text }]} testID={`diff-line-${i}`}>
          {`${MARK[line.kind]}${line.text}`}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: SPACING.sm, paddingVertical: SPACING.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  note: { ...TYPOGRAPHY.bodySmall, flex: 1 },
  diff: { ...TYPOGRAPHY.bodySmall },
});

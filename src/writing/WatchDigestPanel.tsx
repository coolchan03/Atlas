import React, { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { Button } from '../components/Button';
import { SPACING, TYPOGRAPHY } from '../constants';
import { checkProjectWatch } from './projectWatch';
import type { WatchDigest } from '../watch/watchDigest';

/** Compares the project's documents with the last check: what is new, what changed, what went. Each press reads the documents again. */
export function WatchDigestPanel({ projectId }: { projectId: string }) {
  const { colors } = useTheme();
  const [digest, setDigest] = useState<WatchDigest | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = async () => {
    setBusy(true);
    setError('');
    try {
      setDigest(await checkProjectWatch(projectId));
    } catch (e) {
      setError((e as Error).message || 'The documents could not be checked.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.section} testID="watch-digest">
      <Button title="Check for changes" variant="outline" size="small" onPress={run} loading={busy} disabled={busy} testID="watch-digest-run" />
      {busy && <ActivityIndicator color={colors.primary} />}
      {!!error && <Text style={[styles.note, { color: colors.error }]} testID="watch-digest-error">{error}</Text>}
      {digest && (
        <>
          <Text style={[styles.note, { color: colors.text }]} testID="watch-digest-summary">
            {`${digest.added.length} new, ${digest.changed.length} changed, ${digest.removed.length} removed, ${digest.unchanged} unchanged.`}
          </Text>
          {digest.added.map((item) => (
            <Text key={`added-${item.id}`} style={[styles.note, { color: colors.textSecondary }]} testID={`watch-added-${item.id}`}>{`New: ${item.title}`}</Text>
          ))}
          {digest.changed.map((item) => (
            <Text key={`changed-${item.id}`} style={[styles.note, { color: colors.textSecondary }]} testID={`watch-changed-${item.id}`}>{`Changed: ${item.title}`}</Text>
          ))}
          {digest.removed.map((id) => (
            <Text key={`removed-${id}`} style={[styles.note, { color: colors.textSecondary }]} testID={`watch-removed-${id}`}>{`Gone since last check: document ${id}`}</Text>
          ))}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: SPACING.xs, paddingVertical: SPACING.sm },
  note: { ...TYPOGRAPHY.bodySmall },
});

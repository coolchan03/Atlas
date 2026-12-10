import React, { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { Button } from '../components/Button';
import { SPACING, TYPOGRAPHY } from '../constants';
import { checkDraftLinks, linksIn, type LinkRow } from './linkCheck';

const WHAT: Record<LinkRow['verdict'], string> = {
  ok: 'Still there',
  moved: 'Moved: update the link to its new address',
  gone: 'Gone: look for an archived copy',
  unknown: 'Could not tell: try again later',
};

/** Source decay on a draft. Nothing is requested until the button is pressed; each press contacts the sites in the draft. */
export function LinkCheckPanel({ text }: { text: string }) {
  const { colors } = useTheme();
  const [rows, setRows] = useState<LinkRow[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const links = linksIn(text).length;

  const run = async () => {
    setBusy(true);
    setError('');
    try {
      setRows(await checkDraftLinks(text));
    } catch (e) {
      setError((e as Error).message || 'The links could not be checked.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.section} testID="link-check">
      <Text style={[styles.note, { color: colors.textSecondary }]}>
        {links === 0
          ? 'This draft has no web links to check.'
          : `Requests the ${links} web ${links === 1 ? 'link' : 'links'} in this draft to see whether each still works. Your device contacts those sites when you press the button.`}
      </Text>
      <Button title="Check links" variant="outline" size="small" onPress={run} loading={busy} disabled={busy || links === 0} testID="link-check-run" />
      {busy && <ActivityIndicator color={colors.primary} />}
      {!!error && <Text style={[styles.note, { color: colors.error }]} testID="link-check-error">{error}</Text>}
      {rows?.map((row, i) => (
        <View key={row.url} style={styles.row} testID={`link-row-${i}`}>
          <Text style={[styles.note, { color: colors.text }]}>{`${WHAT[row.verdict]}: ${row.url}`}</Text>
          {row.note && <Text style={[styles.note, { color: colors.textSecondary }]}>{row.note}</Text>}
          {row.archive && <Text style={[styles.note, { color: colors.textSecondary }]} testID={`link-archive-${i}`}>{`Archived copy: ${row.archive}`}</Text>}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: SPACING.sm, paddingVertical: SPACING.sm },
  row: { gap: SPACING.xs },
  note: { ...TYPOGRAPHY.bodySmall },
});

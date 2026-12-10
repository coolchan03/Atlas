import React, { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { Button } from '../components/Button';
import { SPACING, TYPOGRAPHY } from '../constants';
import { checkDraftClaims, type DraftClaim } from './claimCheck';
import { BRAND_RULES, lintStyle, type StyleFinding } from './styleLint';
import { sourcesForDraft } from './draftSources';

interface Result { claims: DraftClaim[]; style: StyleFinding[] }

const flagLine = (c: DraftClaim): string => {
  const label = c.status === 'unsupported' ? 'Unsupported' : 'Unclear';
  return c.source ? `${label}: ${c.claim} (${c.source})` : `${label}: ${c.claim}`;
};

/** Claim check and style lint on a draft. Claims are checked against the project's documents; style against the brand ban list. */
export function DraftChecks({ projectId, text }: { projectId: string | undefined; text: string }) {
  const { colors } = useTheme();
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = async () => {
    setBusy(true);
    setError('');
    try {
      const sources = await sourcesForDraft(text, projectId);
      setResult({ claims: checkDraftClaims(text, sources), style: lintStyle(text, BRAND_RULES) });
    } catch (e) {
      setError((e as Error).message || 'The draft could not be checked.');
    } finally {
      setBusy(false);
    }
  };

  const flagged = result?.claims.filter((c) => c.status !== 'supported') ?? [];
  const counts = (status: DraftClaim['status']) => result?.claims.filter((c) => c.status === status).length ?? 0;

  return (
    <View style={styles.section} testID="draft-checks">
      <Button title="Run check" variant="outline" size="small" onPress={run} loading={busy} disabled={busy || !text.trim()} testID="draft-check-run" />
      {!!error && <Text style={[styles.note, { color: colors.error }]} testID="draft-check-error">{error}</Text>}
      {busy && <ActivityIndicator color={colors.primary} />}
      {result && (
        <>
          <Text style={[styles.note, { color: colors.text }]} testID="draft-check-summary">
            {`${result.claims.length} claims: ${counts('supported')} supported, ${counts('unsupported')} unsupported, ${counts('unclear')} unclear. ${result.style.length} style issues.`}
          </Text>
          {flagged.map((c, i) => (
            <Text key={`claim-${i}`} style={[styles.note, { color: colors.textSecondary }]} testID={`claim-flag-${i}`}>
              {flagLine(c)}
            </Text>
          ))}
          {result.style.map((f, i) => (
            <Text key={`style-${i}`} style={[styles.note, { color: colors.textSecondary }]} testID={`style-finding-${i}`}>
              {`Line ${f.line}: "${f.term}"`}
            </Text>
          ))}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: SPACING.sm, paddingVertical: SPACING.sm },
  note: { ...TYPOGRAPHY.bodySmall },
});

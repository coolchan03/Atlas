import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { useThemedStyles } from '../theme/useThemedStyles';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import type { ResumeFile } from './resumeStore';
import { applyResumeChanges, reviewResumeFile } from './resumeReview';

/**
 * What should change in the resume the tools use, read when it was added. The person can have the changes made, which saves
 * a new file beside the original. The text itself is never shown in a box.
 */
export const ResumeChangesCard: React.FC<{ file: ResumeFile | undefined }> = ({ file }) => {
  const styles = useThemedStyles(createStyles);
  const [busy, setBusy] = useState<'review' | 'apply' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  if (!file) return null;

  const read = async () => {
    setBusy('review'); setError(null); setDone(null);
    try { await reviewResumeFile(file); }
    catch { setError('Atlantis could not read the file. Try again.'); }
    finally { setBusy(null); }
  };
  const apply = async () => {
    setBusy('apply'); setError(null); setDone(null);
    try { setDone(`Saved as a new file: ${await applyResumeChanges(file)}`); }
    catch (e) { setError(e instanceof Error ? e.message : 'The changes could not be made. Try again.'); }
    finally { setBusy(null); }
  };

  const changes = file.changes;
  return (
    <View style={styles.card} testID="resume-changes">
      <Text style={styles.title}>What should change in {file.name}</Text>
      {busy === 'review' ? <Text style={styles.text} testID="resume-reading">Reading the file.</Text> : null}
      {changes && changes.length === 0 ? <Text style={styles.text} testID="resume-no-changes">Nothing needs to change.</Text> : null}
      {changes?.map((c, i) => <Text key={`${i}-${c}`} style={styles.text} testID={`resume-change-${i}`}>{`- ${c}`}</Text>)}
      {changes && changes.length > 0 ? (
        <Button title={busy === 'apply' ? 'Making the changes' : 'Make these changes'} onPress={apply} disabled={!!busy} testID="resume-apply" />
      ) : null}
      <Button title={busy === 'review' ? 'Reading' : 'Read this file again'} variant="outline" onPress={read} disabled={!!busy} testID="resume-review" />
      {done ? <Text style={styles.text} testID="resume-applied">{done}</Text> : null}
      {error ? <Text style={styles.error} testID="resume-apply-error">{error}</Text> : null}
    </View>
  );
};

const createStyles = (colors: ThemeColors) => ({
  card: { gap: SPACING.xs, padding: SPACING.md, borderWidth: 1, borderColor: colors.border, borderRadius: 8 },
  title: { ...TYPOGRAPHY.h3, color: colors.text },
  text: { ...TYPOGRAPHY.body, color: colors.textSecondary },
  error: { ...TYPOGRAPHY.bodySmall, color: colors.error },
});

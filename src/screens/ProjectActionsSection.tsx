import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { elaborateProject, startBookFromProject, summarizeProject } from '../writing/projectActions';

interface Props { projectId: string }

type Action = 'summary' | 'book' | 'elaborate';

/** Things to do with what is in this project or folder: summarise it, start a book from it, or write a fuller version. */
export const ProjectActionsSection: React.FC<Props> = ({ projectId }) => {
  const { colors } = useTheme();
  const [busy, setBusy] = useState<Action | null>(null);
  const [result, setResult] = useState('');

  const run = async (action: Action) => {
    if (busy) return;
    setBusy(action); setResult('');
    try {
      if (action === 'summary') setResult(await summarizeProject(projectId));
      else if (action === 'elaborate') setResult(await elaborateProject(projectId));
      else setResult((await startBookFromProject(projectId)).message);
    } catch (e) {
      setResult(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={styles.box} testID="project-actions">
      <Text style={[styles.title, { color: colors.text }]}>Work on this project</Text>
      <Text style={[styles.meta, { color: colors.textMuted }]}>
        A folder is read as all the documents in it and in the projects inside it. Results are saved as new documents. Your own documents are not changed.
      </Text>
      <View style={styles.row}>
        <Button title={busy === 'summary' ? 'Summarising' : 'Summarise'} variant="outline" size="small" disabled={!!busy} onPress={() => run('summary')} testID="project-action-summary" />
        <Button title={busy === 'elaborate' ? 'Writing' : 'Elaborate'} variant="outline" size="small" disabled={!!busy} onPress={() => run('elaborate')} testID="project-action-elaborate" />
        <Button title="Write a book from this" variant="outline" size="small" disabled={!!busy} onPress={() => run('book')} testID="project-action-book" />
      </View>
      {!!result && <Text style={[styles.meta, { color: colors.text }]} testID="project-action-result">{result}</Text>}
    </View>
  );
};

const styles = StyleSheet.create({
  box: { gap: SPACING.sm, paddingVertical: SPACING.md },
  title: { ...TYPOGRAPHY.h3 },
  meta: { ...TYPOGRAPHY.meta },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
});

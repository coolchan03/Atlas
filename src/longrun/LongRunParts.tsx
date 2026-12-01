import React from 'react';
import { StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { askLongRun, reviewLongRun, steerLongRun } from './service';
import type { LongJob } from './types';

/** A finished run's own box: ask a question of its summaries. The answer is written into the run's chat. */
export const AskBox: React.FC<{ job: LongJob; onError: (m: string) => void }> = ({ job, onError }) => {
  const { colors } = useTheme();
  const [question, setQuestion] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [answer, setAnswer] = React.useState('');
  const ask = async () => {
    setBusy(true);
    try { setAnswer(await askLongRun(job.id, question)); setQuestion(''); } catch (e: any) { onError(String(e?.message || e)); }
    setBusy(false);
  };
  return (
    <View style={styles.gap}>
      <TextInput value={question} onChangeText={setQuestion} testID="longrun-ask-input" placeholder="Ask about these results" placeholderTextColor={colors.textMuted}
        style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.background }]} />
      <Button title={busy ? 'Looking...' : 'Ask'} size="small" variant="outline" onPress={() => { void ask(); }} disabled={busy || !question.trim()} testID="longrun-ask" />
      {!!answer && <Text selectable style={{ color: colors.text, ...TYPOGRAPHY.bodySmall }} testID="longrun-answer">{answer}</Text>}
    </View>
  );
};

/**
 * Change course while a run goes, or after it: a new instruction (for what is left, or for everything), skip the document it is on, and have
 * the AI check its own summaries against the documents. The work is done in service.ts; this only asks.
 */
export const SteerPanel: React.FC<{ job: LongJob }> = ({ job }) => {
  const { colors } = useTheme();
  const [instruction, setInstruction] = React.useState(job.instruction);
  const [redo, setRedo] = React.useState(false);
  const changed = instruction.trim() !== job.instruction && !!instruction.trim();
  const active = job.status === 'running' || job.status === 'paused';
  const canReview = (job.status === 'done' || job.status === 'paused') && job.units.some((u) => job.results[u.id]?.summary) && !job.note;
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]} testID="longrun-steer">
      <Text style={{ color: colors.text, ...TYPOGRAPHY.h3 }}>Change course</Text>
      <Text style={{ color: colors.textSecondary, ...TYPOGRAPHY.bodySmall }}>
        {active ? 'Tell it to do the rest differently. It finishes the step it is on, then carries on with the new instruction.' : 'Change what is done with the documents and run it again.'}
      </Text>
      <TextInput value={instruction} onChangeText={setInstruction} multiline testID="longrun-steer-input" placeholder="What should be done with each document?" placeholderTextColor={colors.textMuted}
        style={[styles.input, styles.tall, { color: colors.text, borderColor: colors.border, backgroundColor: colors.background }]} />
      <View style={styles.switchRow}>
        <Text style={[styles.flex, { color: colors.text, ...TYPOGRAPHY.bodySmall }]}>Also do the finished documents again with it</Text>
        <Switch value={redo} onValueChange={setRedo} testID="longrun-steer-redo" />
      </View>
      <View style={styles.row}>
        <Button title="Apply and carry on" size="small" onPress={() => steerLongRun(job.id, { instruction, redoDone: redo })} disabled={!changed} testID="longrun-steer-apply" />
        {job.status === 'running' && <Button title="Skip this document" size="small" variant="outline" onPress={() => steerLongRun(job.id, { skipCurrent: true })} testID="longrun-skip" />}
      </View>
      {canReview && (
        <View style={styles.gap}>
          <Text style={{ color: colors.textSecondary, ...TYPOGRAPHY.bodySmall }}>Or have the AI check its own work: it re-reads each document and lists anything in the summary the document does not support.</Text>
          <View style={styles.row}>
            <Button title="Check the last 5" size="small" variant="outline" onPress={() => reviewLongRun(job.id, 'last5')} testID="longrun-review-5" />
            <Button title="Check all" size="small" variant="outline" onPress={() => reviewLongRun(job.id, 'all')} testID="longrun-review-all" />
          </View>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  gap: { gap: SPACING.sm },
  flex: { flex: 1 },
  card: { borderWidth: 1, borderRadius: SPACING.md, padding: SPACING.md, gap: SPACING.sm },
  input: { ...TYPOGRAPHY.bodySmall, borderWidth: 1, borderRadius: SPACING.sm, padding: SPACING.sm },
  tall: { minHeight: 72, textAlignVertical: 'top' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
});

/**
 * Apply to one job: prepare the tailored resume (answering any questions first), review it, and approve before the posting
 * opens and the empty fields are filled. Nothing is submitted from here.
 */
import React, { useState } from 'react';
import { Alert, Text, TextInput, View } from 'react-native';
import { useThemedStyles } from '../theme/useThemedStyles';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { useResumeFiles } from '../resume/resumeStore';
import type { Job } from './jobs';
import { openAndFill, prepareApplication, recordPreparation } from './applyFlow';

export const APPROVE_TEXT = 'Atlantis opens the posting and fills its empty fields from your autofill profile. It asks before each field. It never presses Submit: pressing Submit on the page asks you again.';

export const JobApplyPanel: React.FC<{ job: Job }> = ({ job }) => {
  const styles = useThemedStyles(createStyles);
  const resumes = useResumeFiles((s) => s.files);
  const packet = job.packet;
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<'prepare' | 'open' | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const tailored = resumes.find((f) => f.id === job.resumeId);

  const prepare = async () => {
    setBusy('prepare'); setNote(null);
    try {
      const result = await prepareApplication(job, answers);
      recordPreparation(job, { answers, result });
      setNote(result.status === 'ready' ? 'The tailored resume is saved in Resume tools. Read it before you approve.' : 'Answer the questions, then prepare again.');
    } catch (e) { setNote(e instanceof Error ? e.message : 'That did not work. Try again.'); }
    finally { setBusy(null); }
  };

  const open = async () => {
    setBusy('open'); setNote(null);
    try { setNote(await openAndFill(job)); }
    catch (e) { setNote(e instanceof Error ? e.message : 'The posting could not be opened.'); }
    finally { setBusy(null); }
  };

  const approve = () => Alert.alert('Open the posting?', `${APPROVE_TEXT}\n\n${job.link ?? ''}`, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Open and fill', onPress: open },
  ]);

  return (
    <View style={styles.box} testID={`job-apply-${job.id}`}>
      <Text style={styles.label}>Apply</Text>
      {packet?.status === 'questions' ? (
        <>
          <Text style={styles.text}>A few questions before the resume can be tailored:</Text>
          {packet.questions.map((q, i) => (
            <View key={q} style={styles.box}>
              <Text style={styles.text} testID={`job-question-${i}`}>{q}</Text>
              <TextInput value={answers[q] ?? ''} onChangeText={(t) => setAnswers({ ...answers, [q]: t })} style={styles.input} accessibilityLabel={q} testID={`job-answer-${i}`} />
            </View>
          ))}
        </>
      ) : null}
      {packet?.status === 'ready' && tailored ? <Text style={styles.text} testID="job-ready">{`Tailored resume ready: ${tailored.name}`}</Text> : null}
      <Button title={busy === 'prepare' ? 'Preparing' : packet?.status === 'questions' ? 'Prepare again with these answers' : 'Prepare application'} onPress={prepare} disabled={!!busy || resumes.length === 0} testID="job-prepare" />
      {packet?.status === 'ready' ? (
        <Button title={busy === 'open' ? 'Opening' : 'Review and open the posting'} variant="outline" onPress={approve} disabled={!!busy || !job.link} testID="job-apply" />
      ) : null}
      {!job.link && packet?.status === 'ready' ? <Text style={styles.meta} testID="job-no-link">Paste the posting link to open it.</Text> : null}
      {note ? <Text style={styles.meta} testID="job-apply-note">{note}</Text> : null}
    </View>
  );
};

const createStyles = (colors: ThemeColors) => ({
  box: { gap: SPACING.xs },
  label: { ...TYPOGRAPHY.label, color: colors.textMuted, marginTop: SPACING.sm },
  text: { ...TYPOGRAPHY.body, color: colors.textSecondary },
  meta: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
  input: { ...TYPOGRAPHY.body, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: SPACING.sm },
});

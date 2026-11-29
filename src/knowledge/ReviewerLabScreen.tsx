import React, { useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { ScreenHeader } from '../components/ScreenHeader';
import { keepReviewerPrompts, pauseStudy, resetReviewerPrompts, tryReviewerChange, useKnowledgeStatus } from './controller';
import { REVIEWERS, type ReviewerId } from './panel';
import { activeSystems, hasFormat, useReviewerPrompts } from './reviewerPrompts';

const TITLES: Record<ReviewerId, { name: string; job: string }> = {
  claims: { name: 'Claims reviewer', job: 'Is every claim, name and number in the original?' },
  scope: { name: 'Scope reviewer', job: 'Does it keep the conditions, exceptions, year and who the rule applies to?' },
  skeptic: { name: 'Skeptic', job: 'Is there a reading of the original under which the finding is wrong?' },
};

/**
 * The reviewer lab: change what the three reviewers are told, score the change against the current instructions on ten cases whose right
 * answers are known, and keep it only if it is really better (more right, and no more wrong approvals) than the noise between runs.
 */
export const ReviewerLabScreen: React.FC = () => {
  const { colors } = useTheme();
  const status = useKnowledgeStatus();
  const custom = useReviewerPrompts((s) => s.custom);
  const [drafts, setDrafts] = useState<Record<ReviewerId, string>>(() => activeSystems());
  const [twice, setTwice] = useState(true);
  const text = { color: colors.text, ...TYPOGRAPHY.body };
  const meta = { color: colors.textMuted, ...TYPOGRAPHY.meta };
  const current = activeSystems();
  const changed = REVIEWERS.some((r) => drafts[r.id] !== current[r.id]);
  const broken = REVIEWERS.filter((r) => !hasFormat(drafts[r.id]));
  const result = status.lastChange;
  const busy = status.testingReviewer || !!status.auditing || !!status.running;

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']}>
      <ScreenHeader title="Reviewer lab" />
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <Text style={meta}>Change what each reviewer is told, then score the change against the current instructions on ten cases with known answers. Keep it only if it really is better. It asks the model about {twice ? 100 : 50} questions or more, so it takes a while.</Text>
        {REVIEWERS.map((r) => (
          <Card key={r.id} style={styles.card} testID={`lab-${r.id}`}>
            <Text style={text}>{TITLES[r.id].name}</Text>
            <Text style={meta}>{TITLES[r.id].job}</Text>
            <TextInput value={drafts[r.id]} onChangeText={(v) => setDrafts({ ...drafts, [r.id]: v })} multiline editable={!busy} style={[styles.input, { color: colors.text, borderColor: colors.border }]} testID={`lab-input-${r.id}`} />
          </Card>
        ))}
        {broken.length > 0 && <Text style={[meta, { color: colors.error }]} testID="lab-format-warning">{broken.map((r) => TITLES[r.id].name).join(', ')} must keep the reply lines (VERDICT, REASON, MISSING, CONFIDENCE), or its answers cannot be read.</Text>}
        <View style={styles.row}>
          <Switch value={twice} onValueChange={setTwice} testID="lab-twice" />
          <Text style={meta}>Score each twice, for a fairer comparison</Text>
        </View>
        <Button title={status.testingReviewer ? 'Scoring...' : 'Try this change'} disabled={busy || !changed || broken.length > 0} onPress={() => tryReviewerChange(drafts, twice ? 2 : 1)} testID="lab-try" />
        {status.work && <Text style={meta} testID="lab-progress">Scoring case {status.work.done} of {status.work.total}</Text>}
        {status.testingReviewer && <Button title="Stop" variant="outline" onPress={pauseStudy} testID="lab-stop" />}
        {result && (
          <Card style={styles.card} testID="lab-result">
            <Text style={text}>{result.accept ? 'Better: keep it?' : 'Not better, so not kept.'}</Text>
            <Text style={meta}>{result.reason}</Text>
            <Text style={meta}>Wrongly approved: {Math.round(result.falseApproveBefore * 10)} before, {Math.round(result.falseApproveAfter * 10)} after, out of 10 cases.</Text>
            {result.accept && <Button title="Use these instructions" onPress={() => keepReviewerPrompts(result.systems)} testID="lab-keep" />}
          </Card>
        )}
        {Object.keys(custom).length > 0 && (
          <Card style={styles.card} testID="lab-custom">
            <Text style={text}>Your instructions are in use.</Text>
            <Button title="Go back to the built-in instructions" variant="outline" onPress={() => { resetReviewerPrompts(); setDrafts(activeSystems()); }} testID="lab-reset" />
          </Card>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  body: { padding: SPACING.lg, gap: SPACING.md },
  card: { gap: SPACING.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  input: { borderWidth: 1, padding: SPACING.sm, minHeight: 120, textAlignVertical: 'top' },
});

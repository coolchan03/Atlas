import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { loadReviewerRuns, pauseStudy, testReviewer, useKnowledgeStatus } from './controller';
import type { HistoryRecord } from './goldSet';

const MAX_SHOWN = 6;
/** One past scoring in a line: the date, what was scored, how right it was, and (for a changed prompt) whether it was kept. */
function runLine(r: HistoryRecord): string {
  const base = `${r.at.slice(0, 10)} · ${r.label} · right on ${Math.round(r.accuracy * 10)} of 10 · ${Math.round(r.falseApprove * 10)} wrongly approved`;
  return r.verdict ? `${base} · ${r.verdict.accept ? 'kept' : 'not kept'}: ${r.verdict.reason}` : base;
}

/** Scores the judge and manager on cases with known answers, so a change to how they review can be compared with before. */
export function ReviewerTestCard() {
  const { colors } = useTheme();
  const status = useKnowledgeStatus();
  const navigation = useNavigation<any>();
  const last = status.lastReviewerTest;
  useEffect(() => { loadReviewerRuns().catch(() => undefined); }, []);
  const text = { color: colors.text, ...TYPOGRAPHY.body };
  const meta = { color: colors.textMuted, ...TYPOGRAPHY.meta };
  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="reviewer-test">
      <Text style={text}>How good is the reviewer?</Text>
      <Text style={meta}>Scores the judge and manager on ten cases whose right answers are known, such as a changed number or a dropped exception. It asks the model about 24 questions, so it takes a few minutes. Run it again after changing a model to compare.</Text>
      <Button title={status.testingReviewer ? 'Scoring...' : 'Test the reviewer'} variant="outline" disabled={!!status.testingReviewer || !!status.auditing || !!status.running} onPress={() => testReviewer()} testID="review-test" />
      {status.work && <Text style={meta} testID="reviewers-progress">{status.auditing ? 'Re-reading finding' : 'Scoring case'} {status.work.done} of {status.work.total}</Text>}
      {(status.testingReviewer || !!status.auditing) && <Button title="Stop" variant="outline" onPress={pauseStudy} testID="reviewers-stop" />}
      <Button title="Try changed instructions" variant="outline" onPress={() => navigation.navigate('ReviewerLab')} testID="open-reviewer-lab" />
      {!!last && (
        <Text style={meta} testID="reviewer-test-result">Right on {Math.round(last.accuracy * 10)} of 10 cases. Approved {Math.round(last.falseApprove * 10)} that it should not have, and turned down {Math.round(last.falseReject * 10)} that it should have approved. {Math.round(last.asks)} questions to the model.</Text>
      )}
      {status.reviewerRuns.length > 0 && (
        <View testID="reviewer-runs">
          <Text style={meta}>Past scorings, newest first</Text>
          {status.reviewerRuns.slice(-MAX_SHOWN).reverse().map((r, i) => <Text key={`${r.at}-${i}`} style={meta}>{runLine(r)}</Text>)}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({ card: { borderWidth: 1, padding: SPACING.md, marginBottom: SPACING.sm } });

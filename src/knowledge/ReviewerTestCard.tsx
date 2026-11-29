import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { testReviewer, useKnowledgeStatus } from './controller';

/** Scores the judge and manager on cases with known answers, so a change to how they review can be compared with before. */
export function ReviewerTestCard() {
  const { colors } = useTheme();
  const status = useKnowledgeStatus();
  const last = status.lastReviewerTest;
  const text = { color: colors.text, ...TYPOGRAPHY.body };
  const meta = { color: colors.textMuted, ...TYPOGRAPHY.meta };
  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="reviewer-test">
      <Text style={text}>How good is the reviewer?</Text>
      <Text style={meta}>Scores the judge and manager on ten cases whose right answers are known, such as a changed number or a dropped exception. It asks the model about 24 questions, so it takes a few minutes. Run it again after changing a model to compare.</Text>
      <Button title={status.testingReviewer ? 'Scoring...' : 'Test the reviewer'} variant="outline" disabled={!!status.testingReviewer || !!status.auditing || !!status.running} onPress={() => testReviewer()} testID="review-test" />
      {!!last && (
        <Text style={meta} testID="reviewer-test-result">Right on {Math.round(last.accuracy * 10)} of 10 cases. Approved {Math.round(last.falseApprove * 10)} that it should not have, and turned down {Math.round(last.falseReject * 10)} that it should have approved. {Math.round(last.asks)} questions to the model.</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({ card: { borderWidth: 1, padding: SPACING.md, marginBottom: SPACING.sm } });

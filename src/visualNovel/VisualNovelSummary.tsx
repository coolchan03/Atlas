/** End-of-session results for a story lesson. A failed answer is a valid outcome with a review scheduled. */
import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { actionById, lessonById } from './catalog';
import { useVisualNovelStore } from './store';

const timeLabel = (at: number): string => new Date(at).toLocaleString();

export const VisualNovelSummary: React.FC = () => {
  const { colors } = useTheme();
  const summary = useVisualNovelStore((s) => s.lastSummary);
  const restart = useVisualNovelStore((s) => s.restart);
  const dismissSummary = useVisualNovelStore((s) => s.dismissSummary);
  const customLessons = useVisualNovelStore((s) => s.customLessons);
  if (!summary) return null;
  const lesson = lessonById(summary.lessonId, customLessons);
  const sourceText = lesson.source.license === 'original'
    ? 'Facts in this lesson come from original Atlas notes. No model was needed and nothing was downloaded.'
    : `Facts in this lesson come from your material “${lesson.source.title}”. No model was needed and nothing was downloaded.`;
  const missed = summary.total - summary.correct;
  const actionText = summary.action ? actionById(summary.action).label : 'Story skipped';

  return (
    <ScrollView contentContainerStyle={styles.content} testID="vn-summary">
      <Text style={[styles.title, { color: colors.text }]}>{summary.lessonTitle}</Text>
      <Text style={[styles.help, { color: colors.textMuted }]}>{`${summary.subject} with ${summary.characterName}`}</Text>
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Text style={[styles.score, { color: colors.text }]} testID="vn-summary-score">
          {`You answered ${summary.correct} of ${summary.total} correctly.`}
        </Text>
        <Text style={[styles.body, { color: colors.textSecondary }]} testID="vn-summary-mastery">
          {`${summary.earnedMastery} mastery earned. Working difficulty: ${summary.effectiveDifficulty}. Story choice: ${actionText}.`}
        </Text>
        {missed > 0 ? (
          <Text style={[styles.body, { color: colors.textSecondary }]} testID="vn-summary-retry-note">
            {`${missed} ${missed === 1 ? 'idea is' : 'ideas are'} not mastered yet. That is a valid result: each one returns for review below.`}
          </Text>
        ) : (
          <Text style={[styles.body, { color: colors.textSecondary }]} testID="vn-summary-perfect">Every answer was correct. The ideas still return later to keep them fresh.</Text>
        )}
      </View>

      <Text style={[styles.sectionTitle, { color: colors.text }]}>Review schedule</Text>
      {summary.reviews.map((review, index) => (
        <View
          key={`${review.question}-${index}`}
          style={[styles.reviewRow, { borderColor: colors.border, backgroundColor: colors.surface }]}
          testID={`vn-summary-review-${index}`}
        >
          <Text style={[styles.body, { color: colors.text }]}>{`${review.concept} · ${review.outcome === 'correct' ? 'Correct' : 'Needs review'}`}</Text>
          <Text style={[styles.help, { color: colors.textSecondary }]}>{review.question}</Text>
          <Text style={[styles.help, { color: colors.textMuted }]}>{`Review due ${timeLabel(review.nextReviewAt)}`}</Text>
        </View>
      ))}

      <Text style={[styles.help, { color: colors.textMuted }]} testID="vn-summary-source">
        {sourceText}
      </Text>
      <Button title="Try this lesson again" onPress={() => restart()} testID="vn-restart" style={styles.btn} />
      <Button title="Choose another lesson or guide" variant="outline" onPress={() => dismissSummary()} testID="vn-home" style={styles.btn} />
      <Text style={[styles.help, { color: colors.textMuted }]}>For plain questions without the story, use the Tutor and practice tab in Learn.</Text>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  content: { padding: SPACING.lg, paddingBottom: SPACING.xxl, gap: SPACING.sm },
  title: { ...TYPOGRAPHY.h1 },
  sectionTitle: { ...TYPOGRAPHY.h2, marginTop: SPACING.sm },
  card: { borderWidth: 1, borderRadius: 14, padding: SPACING.md, gap: SPACING.sm },
  score: { ...TYPOGRAPHY.h2 },
  body: { ...TYPOGRAPHY.body },
  help: { ...TYPOGRAPHY.bodySmall },
  reviewRow: { borderWidth: 1, borderRadius: 10, padding: SPACING.sm, gap: 2 },
  btn: { minHeight: 48, marginTop: SPACING.xs },
});

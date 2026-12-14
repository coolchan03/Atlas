/** One language lesson's card deck: each word or phrase it drilled, shown English first, graded so spacing brings it back. */
import React from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRoute } from '@react-navigation/native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ScreenHeader } from '../components/ScreenHeader';
import { useWideLayout } from '../hooks/useWideLayout';
import { ReviewCardsPanel } from '../learning/ReviewCardsPanel';
import { lessonCardsSubject } from './lessonDeckInput';

export const LessonCardsScreen: React.FC = () => {
  const { colors } = useTheme();
  const wide = useWideLayout();
  const { title } = (useRoute<any>().params ?? {}) as { title?: string };
  const name = title ?? 'Lesson';
  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']}>
      <ScreenHeader title={`${name} cards`} />
      <ScrollView contentContainerStyle={[styles.body, wide.column]} testID="lesson-cards-screen">
        <Text style={[styles.meta, { color: colors.textMuted }]}>Say the answer out loud, then show it and grade yourself. Missed cards come back sooner.</Text>
        <ReviewCardsPanel subjectId={lessonCardsSubject(name)} text="" topic={name} canMake={false} />
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  body: { padding: SPACING.lg, gap: SPACING.sm },
  meta: { ...TYPOGRAPHY.meta },
});

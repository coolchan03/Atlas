import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { useTheme } from '../theme';
import { TYPOGRAPHY } from '../constants';
import { friendlyTitle } from './chapters';
import { usePrepare } from './prepare';
import type { Course } from './store';

/**
 * What the lessons-ahead writer is doing for this course, in words: which lesson it is on, how many of the window are ready, and when it
 * is paused for the lesson you are opening. Shown whether or not it is writing, so a finished window and a waiting writer are both visible.
 */
export function AheadStatus({ course }: { course: Course }) {
  const { colors } = useTheme();
  const prep = usePrepare();
  if (prep.courseId !== course.id || prep.total === 0) return null;
  const line = aheadLine(course, prep);
  return <Text style={[styles.meta, { color: prep.error ? colors.error : colors.textMuted }]} testID="course-ahead-status">{line}</Text>;
}

/** The sentence for a writer state. Exported so the wording is one place. */
export function aheadLine(course: Course, prep: { working: string; ready: number; total: number; paused: boolean; error: string }): string {
  if (prep.error) return `Could not write ahead (${prep.error}). Each lesson is written when you open it.`;
  if (prep.working) {
    const name = friendlyTitle(course.squares.find((q) => q.key === prep.working)?.title ?? 'the next lesson');
    return `Writing "${name}". ${prep.ready} of ${prep.total} lessons ahead are ready.`;
  }
  if (prep.ready >= prep.total) return `All ${prep.total} lessons ahead are ready.`;
  if (prep.paused) return `Paused while you open a lesson. ${prep.ready} of ${prep.total} lessons ahead are ready.`;
  return `${prep.ready} of ${prep.total} lessons ahead are ready.`;
}

const styles = StyleSheet.create({ meta: { ...TYPOGRAPHY.metaSmall } });

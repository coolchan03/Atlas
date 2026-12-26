/**
 * Story lessons screen (S3-01). Standalone or embedded in the Learn hub. It shows setup, the active lesson, or the
 * summary from saved state, so a crash or a closed screen returns to the same question.
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { ScreenHeader } from '../components/ScreenHeader';
import { VisualNovelPlay } from './VisualNovelPlay';
import { VisualNovelSetup } from './VisualNovelSetup';
import { VisualNovelSummary } from './VisualNovelSummary';
import { useVisualNovelStore } from './store';

export interface VisualNovelScreenProps {
  embedded?: boolean;
  /** Optional shortcut to normal tutor mode, supplied by the host screen if it has one. */
  onOpenTutor?: () => void;
}

export const VisualNovelScreen: React.FC<VisualNovelScreenProps> = ({ embedded = false, onOpenTutor }) => {
  const { colors } = useTheme();
  const activeSession = useVisualNovelStore((s) => s.activeSession);
  const paused = useVisualNovelStore((s) => s.paused);
  const lastSummary = useVisualNovelStore((s) => s.lastSummary);
  const playing = !!activeSession && !paused;
  const body = playing
    ? <VisualNovelPlay />
    : lastSummary
      ? <VisualNovelSummary />
      : <VisualNovelSetup onOpenTutor={onOpenTutor} />;

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={embedded ? [] : ['top']} testID="visual-novel-screen">
      {!embedded && <ScreenHeader title="Story lessons" />}
      {body}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
});

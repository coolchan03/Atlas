import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../../../theme';
import { AnimatedPressable } from '../../../components/AnimatedPressable';
import { useLanguage } from '../../../language/store';
import { continueInfo } from '../../../language/continueInfo';
import { BRIEF_PROJECT, todayKey } from '../../../atlasTools/dailyBrief';
import { useStudyStore } from '../../../study/engine';
import { useSchedule } from '../../../schedule/store';
import { Alert, TouchableOpacity } from 'react-native';
import { swipeHandlers } from '../../../utils/swipe';
import { useHomeHidden } from '../homeHidden';
import { FONT_SIZE, SPACING } from '../../../constants';

/**
 * "Pick up where you left off" for the two things Home does not already resume: your next Learn square and today's
 * briefing (always shown: listen to it, or make it). Recent chats above already have their own continue button.
 */
export const ContinueCard: React.FC<{ navigation: any }> = ({ navigation }) => {
  const { colors } = useTheme();
  useLanguage((s) => s.progress);
  useLanguage((s) => s.level);
  const next = continueInfo();
  const tasks = useSchedule((st) => st.tasks);
  const ready = React.useMemo(() => tasks.filter((t) => !!t.lastChatId && t.resultSeen === false), [tasks]);
  const briefing = useStudyStore((s) => (s.saved[BRIEF_PROJECT] ?? []).find((r) => todayKey(new Date(r.createdAt)) === todayKey()));
  const hidden = useHomeHidden((st) => st.hidden.includes('continue-learning'));
  const hideLearning = () => useHomeHidden.getState().hide('continue-learning');
  const swipeAway = React.useMemo(() => swipeHandlers(() => hideLearning()), []);
  const askHide = () => Alert.alert('Hide “Continue learning”?', 'It goes away from Home. A small link where it was brings it back.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Hide', onPress: hideLearning }]);
  const row = ({ icon, title, meta, onPress, testID, dismissible }: { icon: string; title: string; meta: string; onPress: () => void; testID: string; dismissible?: boolean }) => (
    <View key={testID} {...(dismissible ? swipeAway : {})}>
    <AnimatedPressable style={[styles.row, { borderColor: colors.border, backgroundColor: colors.surface }]} onPress={onPress} hapticType="selection" testID={testID}
      accessibilityRole="button" accessibilityHint={dismissible ? 'Press and hold, or swipe sideways, to hide' : undefined}
      onLongPress={dismissible ? askHide : undefined}>
      <Icon name={icon} size={18} color={colors.primary} />
      <View style={styles.text}>
        <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>{title}</Text>
        <Text style={[styles.meta, { color: colors.textMuted }]} numberOfLines={1}>{meta}</Text>
      </View>
      <Icon name="chevron-right" size={16} color={colors.textMuted} />
    </AnimatedPressable>
    </View>
  );
  return (
    <View style={styles.wrap} testID="home-continue">
      {!!next && !hidden && row({ icon: 'book', title: `Continue ${next.language}: ${next.title}`, meta: 'Next square on your board. Press and hold, or swipe, to hide', onPress: () => navigation.navigate('Language'), testID: 'home-continue-learn', dismissible: true })}
      {!!next && hidden && (
        <TouchableOpacity onPress={() => useHomeHidden.getState().show('continue-learning')} testID="home-continue-learn-show" accessibilityRole="button" accessibilityLabel={"Show “Continue learning” again"} >
          <Text style={[styles.meta, { color: colors.textMuted }]}>Show “Continue learning” again</Text>
        </TouchableOpacity>
      )}
      {ready.map((t) => row({
        icon: 'clock', title: `${t.name} is ready`, meta: 'Scheduled answer. Tap to read it.', testID: `home-scheduled-${t.id}`,
        onPress: () => { useSchedule.getState().update(t.id, { resultSeen: true }); navigation.navigate('Chat', { conversationId: t.lastChatId }); },
      }))}
      {briefing
        ? row({ icon: 'headphones', title: "Listen to today's briefing", meta: briefing.title ?? 'Daily briefing', onPress: () => navigation.navigate('Study', { projectId: BRIEF_PROJECT, openAt: briefing.createdAt }), testID: 'home-continue-briefing' })
        : row({ icon: 'headphones', title: "Today's news briefing", meta: 'Not made yet. Tap to make it.', onPress: () => navigation.navigate('DailyBrief'), testID: 'home-continue-briefing-make' })}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { gap: SPACING.sm, marginBottom: SPACING.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, padding: SPACING.md + SPACING.xxs, borderRadius: 12, borderWidth: 1 },
  text: { flex: 1 },
  title: { fontSize: FONT_SIZE.bodyLarge },
  meta: { fontSize: FONT_SIZE.small, marginTop: SPACING.xxs },
});

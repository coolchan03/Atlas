/** The chat's goal, how it stands and a way to drop it. Shows nothing in a chat with no goal. */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useGoalStore } from './goalStore';
import type { GoalStatus } from './goal';

const LABEL: Record<GoalStatus, string> = { active: 'Working on goal', paused: 'Goal paused', done: 'Goal reached', blocked: 'Goal blocked' };

export const GoalStrip: React.FC<{ chatId: string | null | undefined }> = ({ chatId }) => {
  const { colors } = useTheme();
  const goal = useGoalStore((s) => (chatId ? s.goals[chatId] : undefined));
  if (!chatId || !goal) return null;
  return (
    <View style={[styles.row, { borderColor: colors.border }]} testID="goal-strip">
      <Icon name="target" size={14} color={goal.status === 'blocked' ? colors.warning : colors.primary} />
      <View style={styles.grow}>
        <Text style={[styles.text, { color: colors.text }]} numberOfLines={2}>{`${LABEL[goal.status]}: ${goal.text}`}</Text>
        {!!goal.note && <Text style={[styles.text, { color: colors.textSecondary }]} numberOfLines={2}>{goal.note}</Text>}
      </View>
      <TouchableOpacity onPress={() => useGoalStore.getState().clear(chatId)} accessibilityRole="button" accessibilityLabel="Clear this goal" testID="goal-strip-clear" hitSlop={10}>
        <Icon name="x" size={14} color={colors.textMuted} />
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, borderTopWidth: 1, paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs },
  grow: { flex: 1 },
  text: { ...TYPOGRAPHY.meta },
});

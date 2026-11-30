import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../../theme';
import { SPACING, TYPOGRAPHY } from '../../../constants';
import { useCards } from '../../../cards/store';
import { useSchedule } from '../../../schedule/store';
import { useTasks } from '../../../tasks/taskRegistry';
import { buildToday } from '../../../today/today';
import { HomeRow } from './HomeRow';

/** What is waiting today: reminders before midnight, review cards due, jobs that stopped. Shows nothing when there is nothing. */
export const TodayCard: React.FC<{ navigation: any }> = ({ navigation }) => {
  const { colors } = useTheme();
  const cards = useCards((s) => s.cards);
  const tasks = useSchedule((s) => s.tasks);
  const jobs = useTasks((s) => s.tasks);
  const items = React.useMemo(() => buildToday({ now: Date.now(), cards, tasks, jobs }), [cards, tasks, jobs]);
  if (!items.length) return null;
  return (
    <View style={styles.wrap} testID="home-today">
      <Text style={[styles.heading, { color: colors.textMuted }]}>Today</Text>
      {items.map((i) => <HomeRow key={i.id} icon={i.icon} title={i.title} meta={i.meta} onPress={() => navigation.navigate(i.route)} testID={`home-today-${i.id}`} />)}
    </View>
  );
};

const styles = StyleSheet.create({ wrap: { gap: SPACING.sm, marginBottom: SPACING.sm }, heading: { ...TYPOGRAPHY.meta } });

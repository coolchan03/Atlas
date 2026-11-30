import React from 'react';
import { StyleSheet, Text, TouchableOpacity } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { usePlans } from './planService';

/** A line on the project page when the project has a plan: how far it is, and a way into the plan. Nothing when there is no plan. */
export function PlanRow({ projectId }: { projectId: string }) {
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const plan = usePlans((s) => s.plans[projectId]);
  if (!plan) return null;
  const done = plan.phases.filter((p) => p.status === 'complete').length;
  return (
    <TouchableOpacity onPress={() => navigation.navigate('ProjectPlan', { projectId })} style={[styles.row, { borderColor: colors.border, backgroundColor: colors.surface }]} accessibilityRole="button" testID="project-plan-row">
      <Icon name="list" size={18} color={colors.primary} />
      <Text style={[styles.text, { color: colors.text }]} numberOfLines={2}>Plan: {done} of {plan.phases.length} phases done. Next: {plan.nextStep.replace(/^Start: /, '')}</Text>
      <Icon name="chevron-right" size={18} color={colors.textMuted} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, borderWidth: 1, padding: SPACING.md, marginHorizontal: SPACING.lg, marginBottom: SPACING.sm },
  text: { flex: 1, ...TYPOGRAPHY.body },
});

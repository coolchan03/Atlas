import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme';
import { dependencyBlock, dependencyChoice } from './dependencies';
import type { ScheduledTask } from './store';
import { FONT_SIZE } from '../constants';

type PickerProps = { id?: string; value?: string; tasks: ScheduledTask[]; onChange: (value?: string) => void };
export function ScheduleDependencyPicker({ id, value, tasks, onChange }: PickerProps) {
  const { colors } = useTheme();
  const choices = tasks.filter(task => dependencyChoice(id, task.id, tasks));
  return <View style={styles.group}>
    <Text style={{ color: colors.text }}>Run after another task (optional)</Text>
    <Text style={[styles.meta, { color: colors.textSecondary }]}>Wait for a new successful run of the selected task. Its answer is not shared with this task.</Text>
    <TouchableOpacity style={[styles.chip, { borderColor: value === undefined ? colors.primary : colors.border }]}
      onPress={() => onChange(undefined)} accessibilityRole="button" accessibilityState={{ selected: value === undefined }} testID="task-dependency-none">
      <Text style={{ color: colors.text }}>No prerequisite</Text>
    </TouchableOpacity>
    {choices.map(task => <TouchableOpacity key={task.id} style={[styles.chip, { borderColor: value === task.id ? colors.primary : colors.border }]}
      onPress={() => onChange(task.id)} accessibilityRole="button" accessibilityState={{ selected: value === task.id }} testID={`task-dependency-${task.id}`}>
      <Text style={{ color: colors.text }}>{task.name}</Text>
    </TouchableOpacity>)}
    {value !== undefined && !choices.some(task => task.id === value) && <Text style={{ color: colors.error }}>Choose a valid prerequisite or remove the dependency.</Text>}
  </View>;
}

export function ScheduleDependencyStatus({ task, tasks }: { task: ScheduledTask; tasks: ScheduledTask[] }) {
  const { colors } = useTheme();
  if (task.afterTaskId === undefined) return null;
  const parent = tasks.find(t => t.id === task.afterTaskId);
  const block = dependencyBlock(task, tasks);
  return <Text style={[styles.meta, { color: colors.textSecondary }]} testID={`task-dependency-status-${task.id}`}>
    After: {parent?.name ?? 'Missing task'}{block ? ` - ${block}` : ' - ready'}
  </Text>;
}
const styles = StyleSheet.create({
  group: { gap: 8 },
  chip: { borderWidth: 1, borderRadius: 8, padding: 10 },
  meta: { fontSize: FONT_SIZE.compact },
});

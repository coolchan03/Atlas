import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme';
import { useLowPower } from '../atlasTools/lowPowerState';
import { useThermal } from '../atlasTools/thermalState';
import { CONDITION_LABEL, conditionBlock, type RunCondition } from './conditions';
import type { ScheduledTask } from './store';
import { FONT_SIZE } from '../constants';

const CONDITIONS: RunCondition[] = ['any', 'charging', 'safe-power'];

export function ScheduleConditionPicker({ value = 'any', onChange }: { value?: RunCondition; onChange: (value: RunCondition) => void }) {
  const { colors } = useTheme();
  return <View style={styles.group}>
    <Text style={{ color: colors.text }}>Run condition</Text>
    <Text style={{ color: colors.textSecondary }}>If the condition is not met, the task waits. The scheduled notification still opens Atlantis; execution requires the app to be running.</Text>
    <View style={styles.row}>
      {CONDITIONS.map(condition => <TouchableOpacity key={condition} accessibilityRole="button" accessibilityState={{ selected: value === condition }} testID={`task-condition-${condition}`}
        onPress={() => onChange(condition)} style={[styles.chip, { borderColor: value === condition ? colors.primary : colors.border }]}>
        <Text style={{ color: value === condition ? colors.primary : colors.text }}>{CONDITION_LABEL[condition]}</Text>
      </TouchableOpacity>)}
    </View>
  </View>;
}

export function ScheduleConditionStatus({ task }: { task: ScheduledTask }) {
  const { colors } = useTheme();
  const battery = useLowPower(s => s.battery);
  const charging = useLowPower(s => s.charging);
  const threshold = useLowPower(s => s.threshold);
  const hot = useThermal(s => s.hot);
  if (!task.condition || task.condition === 'any') return null;
  const reason = conditionBlock(task.condition, { battery, charging, threshold, hot });
  return <Text style={[styles.status, { color: colors.textSecondary }]} testID={`task-condition-status-${task.id}`}>
    {CONDITION_LABEL[task.condition] ?? 'Unknown condition'}{task.enabled && reason ? ` · ${reason}` : ''}
  </Text>;
}

const styles = StyleSheet.create({
  status: { fontSize: FONT_SIZE.compact },
  group: { gap: 8 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, borderRadius: 8, padding: 10 },
});

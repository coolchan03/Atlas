/** One side of the manual model picker: lists installed local models as 48dp rows with their safe facts. */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { formatBytes } from './metrics';
import type { CompareModel } from './types';

interface Props {
  side: 'a' | 'b';
  title: string;
  models: CompareModel[];
  selectedId: string | null;
  disabled?: boolean;
  stacked?: boolean;
  onPick: (id: string) => void;
}

export const ModelPicker: React.FC<Props> = ({ side, title, models, selectedId, disabled, stacked = false, onPick }) => {
  const { colors } = useTheme();
  return (
    <View style={[styles.card, stacked ? styles.cardStacked : styles.cardWide, { backgroundColor: colors.surface, borderColor: colors.border }]} testID={`compare-picker-${side}`}>
      <Text style={[styles.heading, { color: colors.text }]}>{title}</Text>
      {models.map((model) => {
        const active = selectedId === model.id;
        return (
          <TouchableOpacity
            key={`${side}-${model.id}`}
            style={[styles.row, { borderColor: active ? colors.primary : colors.border, backgroundColor: active ? colors.surfaceLight : colors.surface }]}
            onPress={() => onPick(model.id)}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityState={{ selected: active, disabled: !!disabled }}
            accessibilityLabel={`${title}: ${model.name}, ${model.quantization}, ${formatBytes(model.fileSizeBytes)}`}
            testID={`compare-pick-${side}-${model.id}`}
          >
            <Icon name={active ? 'check-circle' : 'circle'} size={20} color={active ? colors.primary : colors.textMuted} />
            <View style={styles.rowBody}>
              <Text style={[styles.name, { color: colors.text }]} numberOfLines={2}>{model.name}</Text>
              <Text style={[styles.meta, { color: colors.textMuted }]} numberOfLines={1}>
                {`${model.quantization} · ${formatBytes(model.fileSizeBytes)} · ${model.engine}`}
              </Text>
            </View>
          </TouchableOpacity>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 12, padding: SPACING.sm, gap: SPACING.xs, minWidth: 0 },
  cardWide: { flex: 1 },
  cardStacked: { width: '100%' },
  heading: { ...TYPOGRAPHY.label, fontWeight: '400', marginBottom: SPACING.xs },
  row: { minHeight: 48, borderWidth: 1, borderRadius: 10, paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs, flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  rowBody: { flex: 1, minWidth: 0 },
  name: { ...TYPOGRAPHY.body, fontWeight: '400' },
  meta: { ...TYPOGRAPHY.bodySmall },
});

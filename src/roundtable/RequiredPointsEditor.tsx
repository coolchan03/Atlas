/** Setup editor for required debate points: pick a side, write the exact point, add or remove it. */
import React, { useState } from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';
import { Button } from '../components/Button';
import { MAX_REQUIRED_POINTS, MAX_REQUIRED_POINT_CHARS, type RequiredPoint } from './requiredPoints';

interface SideOption { id: string; name: string }
interface Props { points: RequiredPoint[]; sides: SideOption[]; onChange: (next: RequiredPoint[]) => void }

const newId = (): string => `rp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

/** Add points that one side must say word for word or very close. */
export const RequiredPointsEditor: React.FC<Props> = ({ points, sides, onChange }) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [side, setSide] = useState(sides[0]?.id ?? 'pro');
  const [text, setText] = useState('');
  const [error, setError] = useState('');

  const add = () => {
    const clean = text.replace(/\s+/g, ' ').trim();
    if (!clean) { setError('Write the point that the side must say.'); return; }
    if (points.length >= MAX_REQUIRED_POINTS) { setError(`Add at most ${MAX_REQUIRED_POINTS} required points.`); return; }
    const duplicate = points.some((point) => point.side === side && point.text.toLowerCase() === clean.toLowerCase());
    if (duplicate) { setError('That side already has that point.'); return; }
    onChange([...points, { id: newId(), side, text: clean.slice(0, MAX_REQUIRED_POINT_CHARS) }]);
    setText('');
    setError('');
  };
  const remove = (id: string) => onChange(points.filter((point) => point.id !== id));
  const sideName = (id: string): string => sides.find((option) => option.id === id)?.name ?? id;

  return (
    <View style={styles.box} testID="roundtable-required">
      <Text style={styles.label}>REQUIRED POINTS (OPTIONAL)</Text>
      <Text style={styles.hint}>Each point must be said by the side you choose, word for word or very close. The debate retries a turn if the point is missing and shows whether it was said.</Text>
      <View style={styles.chips}>
        {sides.map((option) => (
          <TouchableOpacity key={option.id} onPress={() => setSide(option.id)} accessibilityRole="radio" accessibilityState={{ selected: side === option.id }}
            testID={`roundtable-required-side-${option.id}`} style={[styles.chip, side === option.id && styles.chipOn]}>
            <Text style={side === option.id ? styles.chipTextOn : styles.chipText}>{option.name}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <TextInput value={text} onChangeText={(next) => { setText(next); if (error) setError(''); }} multiline
        placeholder={`What must ${sideName(side)} say? For example: It has a bread-like substance surrounding meat, so it is a sandwich.`}
        placeholderTextColor={colors.textMuted} style={styles.input} testID="roundtable-required-text" accessibilityLabel="Required point" maxLength={MAX_REQUIRED_POINT_CHARS} />
      {!!error && <Text style={styles.error} testID="roundtable-required-error">{error}</Text>}
      <Button title="Add required point" variant="outline" size="small" onPress={add} testID="roundtable-required-add" />
      {points.map((point, index) => (
        <View key={point.id} style={styles.row} testID={`roundtable-required-item-${index}`}>
          <View style={styles.grow}>
            <Text style={styles.side}>{sideName(point.side)} must say</Text>
            <Text style={styles.point}>{`"${point.text}"`}</Text>
          </View>
          <TouchableOpacity onPress={() => remove(point.id)} accessibilityRole="button" accessibilityLabel={`Remove required point ${index + 1}`}
            testID={`roundtable-required-remove-${index}`} style={styles.remove}>
            <Icon name="trash-2" size={SIZES.icon.sm} color={colors.error} />
          </TouchableOpacity>
        </View>
      ))}
    </View>
  );
};

const createStyles = (colors: ThemeColors) => ({
  box: { gap: SPACING.xs },
  label: { ...TYPOGRAPHY.meta, color: colors.textSecondary, marginTop: SPACING.md },
  hint: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
  chips: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.xs },
  chip: { paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, minHeight: SIZES.touchTarget, justifyContent: 'center' as const },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { ...TYPOGRAPHY.bodySmall, color: colors.text },
  chipTextOn: { ...TYPOGRAPHY.bodySmall, color: colors.background },
  input: { ...TYPOGRAPHY.body, color: colors.text, backgroundColor: colors.surface, borderRadius: 8, borderWidth: 1, borderColor: colors.border, padding: SPACING.sm, minHeight: 56, textAlignVertical: 'top' as const },
  error: { ...TYPOGRAPHY.meta, color: colors.error },
  row: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.sm, padding: SPACING.sm, borderRadius: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  grow: { flex: 1, gap: 2 },
  side: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
  point: { ...TYPOGRAPHY.bodySmall, color: colors.text },
  remove: { width: SIZES.touchTarget, height: SIZES.touchTarget, alignItems: 'center' as const, justifyContent: 'center' as const },
});

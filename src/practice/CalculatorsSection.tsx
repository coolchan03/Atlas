/** Break-even, margin, runway, sales tax and loan sums, worked out on the device. */
import React, { useState } from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Button } from '../components/Button';
import { useThemedStyles } from '../theme/useThemedStyles';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { CALCULATORS, calculate } from './businessMaths';

export const CalculatorsSection: React.FC = () => {
  const styles = useThemedStyles(createStyles);
  const [id, setId] = useState(CALCULATORS[0].id);
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [result, setResult] = useState('');
  const calc = CALCULATORS.find((c) => c.id === id) ?? CALCULATORS[0];
  const run = () => { try { setResult(calculate(calc, typed)); } catch (e) { setResult((e as Error).message); } };
  return (
    <View style={styles.panel} testID="biz-calculators">
      <Text style={styles.heading}>Calculators</Text>
      <View style={styles.row}>
        {CALCULATORS.map((c) => (
          <TouchableOpacity key={c.id} onPress={() => { setId(c.id); setTyped({}); setResult(''); }} accessibilityRole="tab" accessibilityState={{ selected: c.id === id }} style={[styles.chip, c.id === id && styles.chipOn]} testID={`calc-${c.id}`}>
            <Text style={c.id === id ? styles.chipTextOn : styles.chipText}>{c.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {calc.inputs.map((input) => (
        <TextInput key={input.key} value={typed[input.key] ?? ''} onChangeText={(v) => setTyped((t) => ({ ...t, [input.key]: v }))} keyboardType="decimal-pad" placeholder={input.label} placeholderTextColor={styles.meta.color} accessibilityLabel={input.label} style={styles.input} testID={`calc-input-${input.key}`} />
      ))}
      <Button title="Work it out" size="small" onPress={run} testID="calc-run" />
      {result ? <Text style={styles.text} testID="calc-result">{result}</Text> : null}
    </View>
  );
};

const createStyles = (colors: ThemeColors) => ({
  panel: { gap: SPACING.sm, padding: SPACING.md, borderRadius: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  row: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.xs },
  heading: { ...TYPOGRAPHY.h3, color: colors.text },
  input: { ...TYPOGRAPHY.body, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: SPACING.sm },
  chip: { paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs, borderRadius: 16, borderWidth: 1, borderColor: colors.border },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { ...TYPOGRAPHY.bodySmall, color: colors.text },
  chipTextOn: { ...TYPOGRAPHY.bodySmall, color: colors.background },
  text: { ...TYPOGRAPHY.body, color: colors.text },
  meta: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
});

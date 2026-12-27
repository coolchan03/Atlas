import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY , FONT_SIZE } from '../constants';
import { rollDice } from '../services/tools/randomTool';

export const DICE = [4, 6, 8, 10, 12, 20, 100];
const HISTORY = 12;

/** The modifier box as a whole number; anything else counts as 0. */
export const modifierOf = (text: string): number => {
  const n = Number(text.trim());
  return Number.isInteger(n) ? n : 0;
};

/**
 * A dice tray for tabletop games: pick how many dice and a modifier, tap a die to roll. The rolls use the same fair roller as
 * the chat's dice tool, and the last rolls stay listed so the table can see them.
 */
export const DiceTray: React.FC = () => {
  const { colors } = useTheme();
  const [count, setCount] = useState(1);
  const [modifier, setModifier] = useState('');
  const [history, setHistory] = useState<string[]>([]);

  const roll = (sides: number) => {
    let line: string;
    try { line = rollDice({ sides, count, modifier: modifierOf(modifier) }); } catch (e) { line = e instanceof Error ? e.message : String(e); }
    setHistory((h) => [line, ...h].slice(0, HISTORY));
  };

  return (
    <View style={[styles.tray, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="dice-tray">
      <Text style={[styles.title, { color: colors.text }]}>Dice tray</Text>
      <View style={styles.row}>
        <Text style={[styles.label, { color: colors.textSecondary }]}>Dice</Text>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="One die fewer" onPress={() => setCount((c) => Math.max(1, c - 1))} style={[styles.step, { borderColor: colors.border }]}>
          <Text style={{ color: colors.text }}>-</Text>
        </TouchableOpacity>
        <Text style={[styles.count, { color: colors.text }]} testID="dice-count">{count}</Text>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="One die more" onPress={() => setCount((c) => Math.min(20, c + 1))} style={[styles.step, { borderColor: colors.border }]}>
          <Text style={{ color: colors.text }}>+</Text>
        </TouchableOpacity>
        <Text style={[styles.label, { color: colors.textSecondary }]}>Modifier</Text>
        <TextInput
          value={modifier}
          onChangeText={setModifier}
          keyboardType="numbers-and-punctuation"
          placeholder="0"
          placeholderTextColor={colors.textMuted}
          accessibilityLabel="Modifier"
          style={[styles.mod, { color: colors.text, borderColor: colors.border }]}
        />
      </View>
      <View style={styles.dice}>
        {DICE.map((sides) => (
          <TouchableOpacity key={sides} accessibilityRole="button" accessibilityLabel={`Roll d${sides}`} onPress={() => roll(sides)} style={[styles.die, { borderColor: colors.primary }]} testID={`roll-d${sides}`}>
            <Text style={[styles.dieText, { color: colors.primary }]}>{`d${sides}`}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {history.map((line, i) => (
        <Text key={`${i}-${line}`} style={[i === 0 ? styles.latest : styles.old, { color: i === 0 ? colors.text : colors.textMuted }]} testID={i === 0 ? 'dice-latest' : undefined}>{line}</Text>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  tray: { borderWidth: 1, borderRadius: 8, padding: SPACING.md, gap: SPACING.sm },
  title: { ...TYPOGRAPHY.h3 },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, flexWrap: 'wrap' },
  label: { ...TYPOGRAPHY.meta },
  step: { borderWidth: 1, borderRadius: 4, paddingHorizontal: SPACING.sm, paddingVertical: 2 },
  count: { ...TYPOGRAPHY.body, minWidth: 20, textAlign: 'center' },
  mod: { borderWidth: 1, borderRadius: 4, minWidth: 56, paddingHorizontal: SPACING.sm, paddingVertical: 2 },
  dice: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  die: { borderWidth: 1.5, borderRadius: 6, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, minWidth: 52, alignItems: 'center' },
  dieText: { ...TYPOGRAPHY.body, fontSize: FONT_SIZE.title },
  latest: { ...TYPOGRAPHY.body, fontSize: FONT_SIZE.section },
  old: { ...TYPOGRAPHY.meta },
});

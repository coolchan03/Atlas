import React, { useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors, ThemeShadows } from '../theme';
import { TYPOGRAPHY, SPACING } from '../constants';
import { checkTyped, type Exercise } from './lessons';
import { createStyles as lessonStyles } from './LessonScreen.styles';
import { encodeCells } from './conjugationTables';
import type { Attempt } from './Exercises';

type ConjugateEx = Extract<Exercise, { kind: 'conjugate' }>;

const createStyles = (colors: ThemeColors, shadows: ThemeShadows) => ({
  ...lessonStyles(colors, shadows),
  grid: { gap: SPACING.sm, marginTop: SPACING.md },
  row: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.sm },
  head: { ...TYPOGRAPHY.meta, color: colors.textMuted, flex: 1, textAlign: 'center' as const },
  label: { ...TYPOGRAPHY.meta, color: colors.textSecondary, width: 96 },
  cell: {
    ...TYPOGRAPHY.body, color: colors.text, flex: 1, borderWidth: 1, borderColor: colors.border, borderRadius: 8,
    paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs, backgroundColor: colors.surface,
  },
  cellRight: { borderColor: colors.primary },
  cellWrong: { borderColor: colors.error },
});

/**
 * A verb table to write out: rows are the persons (or polite forms), columns the tenses. The
 * learner types every cell; after Check each cell is marked, and the footer shows the answer.
 * The typed cells travel as one JSON list in the attempt, checked by checkCells.
 */
export function ConjugationTable({ ex, langName, attempt, onPick }: {
  ex: ConjugateEx; langName: string; attempt: Attempt; onPick: (value: string) => void;
}) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [typed, setTyped] = useState<string[]>(() => ex.cells.map(() => ''));
  const set = (i: number, value: string) => {
    const next = typed.map((c, k) => (k === i ? value : c));
    setTyped(next);
    onPick(encodeCells(next));
  };
  const cols = ex.columns.length;
  return (
    <View testID="conjugation-practice">
      <Text style={styles.prompt}>Write the forms of "{ex.item.en}" in {langName}</Text>
      <Text style={styles.big}>{ex.item.t}</Text>
      <View style={styles.grid}>
        <View style={styles.row}>
          <Text style={styles.label} />
          {ex.columns.map((c) => <Text key={c} style={styles.head}>{c}</Text>)}
        </View>
        {ex.rows.map((label, r) => (
          <View key={label} style={styles.row}>
            <Text style={styles.label}>{label}</Text>
            {ex.columns.map((column, c) => {
              const i = r * cols + c;
              const mark = attempt.checked ? checkTyped(typed[i] ?? '', ex.cells[i]) : null;
              return (
                <TextInput key={column} value={typed[i]} onChangeText={(v) => set(i, v)} editable={!attempt.checked}
                  placeholder="..." placeholderTextColor={colors.textMuted} autoCapitalize="none" autoCorrect={false}
                  accessibilityLabel={`${label}, ${column}`} testID={`conjugation-cell-${i}`}
                  style={[styles.cell, mark === 'wrong' && styles.cellWrong, mark && mark !== 'wrong' && styles.cellRight]} />
              );
            })}
          </View>
        ))}
      </View>
    </View>
  );
}

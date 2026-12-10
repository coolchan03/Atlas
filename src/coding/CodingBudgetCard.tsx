import React from 'react';
import { View, Text } from 'react-native';
import { useThemedStyles } from '../theme/useThemedStyles';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { checkBudgets, type BudgetFlag } from './budgets';
import { useCodingRunMeasure } from './codingRunMeasure';

/** One line per budget flag, in plain words. Nothing is blocked: the person decides what to do. */
export function describeFlag(flag: BudgetFlag): string {
  if (flag.kind === 'run-time') return `${flag.subject} took ${Math.round(flag.actual / 1000)} s (budget ${Math.round(flag.limit / 1000)} s).`;
  const unit = flag.kind === 'file-lines' ? 'lines' : 'characters';
  return `${flag.subject} has ${flag.actual} ${unit} (budget ${flag.limit}).`;
}

/** Size and speed of the last coding run, against its budgets. */
export const CodingBudgetCard: React.FC = () => {
  const styles = useThemedStyles(createStyles);
  const last = useCodingRunMeasure((s) => s.last);
  if (!last) return <Text style={styles.meta} testID="coding-budget-empty">No coding run yet. Its size and time are checked here.</Text>;
  const flags = checkBudgets({ files: last.files, run: { label: last.label, durationMs: last.durationMs } });
  return (
    <View style={styles.card} testID="coding-budget">
      <Text style={styles.title}>Last run: {last.label}</Text>
      {flags.length === 0
        ? <Text style={styles.body} testID="coding-budget-ok">Within budget: {last.files.length} file{last.files.length === 1 ? '' : 's'}, {Math.round(last.durationMs / 1000)} s.</Text>
        : flags.map((f) => <Text key={`${f.kind}-${f.subject}`} style={styles.body} testID="coding-budget-flag">{describeFlag(f)}</Text>)}
    </View>
  );
};

const createStyles = (colors: ThemeColors) => ({
  card: { padding: SPACING.md, borderRadius: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, gap: SPACING.sm },
  title: { ...TYPOGRAPHY.h3, color: colors.text },
  body: { ...TYPOGRAPHY.body, color: colors.text },
  meta: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
});

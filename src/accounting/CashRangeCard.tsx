import React, { useMemo } from 'react';
import { View, Text } from 'react-native';
import { useThemedStyles } from '../theme/useThemedStyles';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { forecastRange, type ForecastInput } from './cashForecast';
import { formatCents } from './bankStatement';

interface Props {
  input: ForecastInput;
}

/** Cash position at each week end as a low-to-high range. Low assumes late customer payments and costs over the stated amount. */
export const CashRangeCard: React.FC<Props> = ({ input }) => {
  const styles = useThemedStyles(createStyles);
  const points = useMemo(() => forecastRange(input), [input]);
  return (
    <View style={styles.card} testID="cash-range">
      <Text style={styles.title}>Cash range</Text>
      <Text style={styles.meta}>Low: customers pay late and costs run over. High: everything on time as stated.</Text>
      {points.map((p) => (
        <View key={p.weekEnd} style={styles.row} testID={`cash-week-${p.weekEnd}`}>
          <Text style={styles.body}>{p.weekEnd}</Text>
          <Text style={styles.body}>{`${formatCents(p.low)} to ${formatCents(p.high)}`}</Text>
        </View>
      ))}
    </View>
  );
};

const createStyles = (colors: ThemeColors) => ({
  card: { padding: SPACING.md, borderRadius: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, gap: SPACING.xs },
  title: { ...TYPOGRAPHY.h3, color: colors.text },
  body: { ...TYPOGRAPHY.body, color: colors.text },
  meta: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
  row: { flexDirection: 'row' as const, justifyContent: 'space-between' as const },
});

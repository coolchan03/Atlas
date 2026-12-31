/** The 118 elements in their usual places. Tap one to read it. Wider than a phone, so it scrolls sideways. */
import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';
import { ELEMENTS, type Element } from '../study/science';

const COLUMNS = Array.from({ length: 18 }, (_, i) => i + 1);
const MAIN = [1, 2, 3, 4, 5, 6, 7].map((period) => ({
  id: `period-${period}`,
  cells: COLUMNS.map((group) => ELEMENTS.find((e) => e.period === period && e.group === group)),
}));
// The lanthanides and actinides have no group number: they get their own two rows underneath, starting under group 3.
const F_BLOCK = ['lanthanide', 'actinide'].map((category) => ({
  id: category,
  cells: [undefined, undefined, ...ELEMENTS.filter((e) => e.category === category)],
}));

export const PeriodicTable: React.FC<{ picked?: string; onPick: (element: Element) => void }> = ({ picked, onPick }) => {
  const { colors } = useTheme();
  return (
    <ScrollView horizontal testID="periodic-table" contentContainerStyle={styles.table}>
      <View>
        {[...MAIN, ...F_BLOCK].map((row) => (
          <View key={row.id} style={[styles.row, row.id === 'lanthanide' && styles.gap]}>
            {row.cells.map((e, column) => e ? (
              <TouchableOpacity key={e.symbol} testID={`element-${e.symbol}`} onPress={() => onPick(e)} accessibilityRole="button"
                accessibilityLabel={`${e.name}, number ${e.number}`} accessibilityState={{ selected: picked === e.symbol }}
                style={[styles.cell, { borderColor: picked === e.symbol ? colors.primary : colors.border, backgroundColor: colors.surface }]}>
                <Text style={[styles.number, { color: colors.textMuted }]}>{e.number}</Text>
                <Text style={[styles.symbol, { color: picked === e.symbol ? colors.primary : colors.text }]}>{e.symbol}</Text>
              </TouchableOpacity>
            // An empty place in the table; its position is what identifies it.
            // eslint-disable-next-line react/no-array-index-key
            ) : <View key={`gap-${column}`} style={[styles.cell, styles.empty]} />)}
          </View>
        ))}
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  table: { paddingBottom: SPACING.sm },
  row: { flexDirection: 'row' },
  gap: { marginTop: SPACING.sm },
  cell: { width: SIZES.touchTarget, height: SIZES.touchTarget, margin: 1, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth },
  number: { ...TYPOGRAPHY.meta },
  empty: { borderWidth: 0 },
  symbol: { ...TYPOGRAPHY.body },
});

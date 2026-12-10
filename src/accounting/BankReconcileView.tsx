import React, { useMemo } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useThemedStyles } from '../theme/useThemedStyles';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import type { BankLine } from './bankImport';
import { reconcileBank, type LedgerEntry } from './bankReconcile';
import { formatCents } from './bankStatement';

interface Props {
  bank: BankLine[];
  ledger: LedgerEntry[];
}

/** Matches statement lines to posted entries and shows what is left on each side. Nothing is posted from here. */
export const BankReconcileView: React.FC<Props> = ({ bank, ledger }) => {
  const styles = useThemedStyles(createStyles);
  const result = useMemo(() => reconcileBank(bank, ledger), [bank, ledger]);
  return (
    <ScrollView testID="bank-reconcile">
      <Text style={styles.title}>Reconciliation</Text>
      <Text style={styles.body} testID="reconcile-matched">{`${result.matched.length} matched`}</Text>
      <Text style={styles.body} testID="reconcile-difference">{`Difference ${formatCents(result.difference)}`}</Text>
      <Text style={styles.meta}>Reported only. Nothing is posted or changed.</Text>
      <Text style={styles.title}>In the statement, not in the ledger</Text>
      {result.unmatchedBank.length === 0 ? <Text style={styles.meta}>None.</Text> : null}
      {result.unmatchedBank.map((l) => (
        <View key={l.id} style={styles.row} testID={`reconcile-bank-${l.id}`}>
          <Text style={styles.body}>{`${l.date}  ${l.description}`}</Text>
          <Text style={styles.body}>{formatCents(l.amount)}</Text>
        </View>
      ))}
      <Text style={styles.title}>In the ledger, not in the statement</Text>
      {result.unmatchedLedger.length === 0 ? <Text style={styles.meta}>None.</Text> : null}
      {result.unmatchedLedger.map((e) => (
        <View key={e.id} style={styles.row} testID={`reconcile-ledger-${e.id}`}>
          <Text style={styles.body}>{e.date}</Text>
          <Text style={styles.body}>{formatCents(e.amount)}</Text>
        </View>
      ))}
    </ScrollView>
  );
};

const createStyles = (colors: ThemeColors) => ({
  title: { ...TYPOGRAPHY.h3, color: colors.text, marginTop: SPACING.md },
  body: { ...TYPOGRAPHY.body, color: colors.text },
  meta: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
  row: { flexDirection: 'row' as const, justifyContent: 'space-between' as const, paddingVertical: SPACING.xs },
});

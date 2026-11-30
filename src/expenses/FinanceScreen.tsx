import React, { useEffect, useMemo, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { ScreenHeader } from '../components/ScreenHeader';
import { budgetStatus, dayKey, projection, topMerchants, upcoming } from './finance';
import { CATEGORIES, summarize } from './ledger';
import { useExpenses } from './store';

const money = (n: number): string => n.toFixed(2);

/** Where the month stands: budgets with how much is left, bills coming up, a labelled month-end estimate and the biggest places. */
export const FinanceScreen: React.FC = () => {
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const { expenses, budgets, bills } = useExpenses();
  const [added, setAdded] = useState(0);
  const [bill, setBill] = useState({ name: '', amount: '', day: '1' });
  const [error, setError] = useState('');
  const now = Date.now();
  const month = dayKey(now).slice(0, 7);
  useEffect(() => { setAdded(useExpenses.getState().applyBills()); }, []);
  const sum = useMemo(() => summarize(expenses, month), [expenses, month]);
  const lines = useMemo(() => budgetStatus(expenses, budgets, month), [expenses, budgets, month]);
  const guess = projection(expenses, month, now);
  const totalBudget = Object.values(budgets).reduce((a, b) => a + b, 0);
  const text = { color: colors.text, ...TYPOGRAPHY.body };
  const meta = { color: colors.textMuted, ...TYPOGRAPHY.meta };
  const input = { color: colors.text, borderColor: colors.border, ...TYPOGRAPHY.body };
  const stateColor = { ok: colors.primary, near: colors.text, over: colors.error } as const;

  const saveBill = (): void => {
    const r = useExpenses.getState().addBill({ name: bill.name, amount: Number(bill.amount.replace(',', '.')), day: Number(bill.day), category: 'Bills' });
    if (r) { setError(r.error); return; }
    setBill({ name: '', amount: '', day: '1' }); setError(''); setAdded(useExpenses.getState().applyBills());
  };

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']}>
      <ScreenHeader title="Budgets and bills" />
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <Card title={`This month (${month})`} testID="fin-month">
          <Text style={text} testID="fin-spent">Spent {money(sum.total)}{totalBudget > 0 ? ` of ${money(totalBudget)} budgeted` : ''}</Text>
          {guess !== null && <Text style={meta} testID="fin-guess">Estimate for the whole month at this pace: {money(guess)}. It is a straight-line guess, not a forecast.</Text>}
          {added > 0 && <Text style={meta} testID="fin-added">{added} recurring bill{added === 1 ? ' was' : 's were'} added to your expenses.</Text>}
        </Card>
        {lines.map((l) => (
          <Card key={l.category} testID={`fin-budget-${l.category}`}>
            <Text style={{ color: stateColor[l.state], ...TYPOGRAPHY.body }}>{l.category}: {money(l.spent)} of {money(l.limit)} ({l.percent}%)</Text>
            <View style={[styles.track, { backgroundColor: colors.border }]}><View style={[styles.fillBar, { width: `${Math.min(100, l.percent)}%`, backgroundColor: stateColor[l.state] }]} /></View>
            <Text style={meta}>{l.left >= 0 ? `${money(l.left)} left` : `${money(-l.left)} over`}</Text>
          </Card>
        ))}
        <Card title="Monthly budgets" subtitle="A limit for each category. Leave empty for none.">
          {CATEGORIES.map((c) => (
            <View key={c} style={styles.row}>
              <Text style={[text, styles.grow]}>{c}</Text>
              <TextInput style={[styles.input, input]} defaultValue={budgets[c] ? String(budgets[c]) : ''} keyboardType="decimal-pad" placeholder="none" placeholderTextColor={colors.textMuted} testID={`fin-set-${c}`}
                onEndEditing={(e) => { const v = e.nativeEvent.text.trim(); const r = useExpenses.getState().setBudget(c, v === '' ? null : Number(v.replace(',', '.'))); if (r) Alert.alert('Cannot save', r.error); }} />
            </View>
          ))}
        </Card>
        <Card title="Recurring bills" subtitle="Added to your expenses on their day each month.">
          {upcoming(bills, now).map((u) => <Text key={`${u.name}${u.date}`} style={text} testID="fin-upcoming">{u.date}: {u.name} {money(u.amount)}</Text>)}
          {bills.map((b) => (
            <View key={b.id} style={styles.row}>
              <Text style={[meta, styles.grow]}>{b.name}: {money(b.amount)} on day {b.day}</Text>
              <Button title="Remove" size="small" variant="ghost" onPress={() => useExpenses.getState().removeBill(b.id)} testID={`fin-remove-${b.id}`} />
            </View>
          ))}
          <TextInput style={[styles.input, styles.wide, input]} value={bill.name} onChangeText={(v) => setBill({ ...bill, name: v })} placeholder="Rent, phone, subscription" placeholderTextColor={colors.textMuted} testID="fin-bill-name" />
          <View style={styles.row}>
            <TextInput style={[styles.input, input]} value={bill.amount} onChangeText={(v) => setBill({ ...bill, amount: v })} placeholder="Amount" placeholderTextColor={colors.textMuted} keyboardType="decimal-pad" testID="fin-bill-amount" />
            <TextInput style={[styles.input, input]} value={bill.day} onChangeText={(v) => setBill({ ...bill, day: v })} placeholder="Day 1-28" placeholderTextColor={colors.textMuted} keyboardType="number-pad" testID="fin-bill-day" />
          </View>
          {!!error && <Text style={{ color: colors.error, ...TYPOGRAPHY.bodySmall }} testID="fin-error">{error}</Text>}
          <Button title="Add the bill" size="small" onPress={saveBill} testID="fin-bill-add" />
        </Card>
        {topMerchants(expenses, month).length > 0 && (
          <Card title="Biggest places this month" testID="fin-top">
            {topMerchants(expenses, month).map((m) => <Text key={m.merchant} style={text}>{m.merchant}: {money(m.total)} ({m.count})</Text>)}
          </Card>
        )}
        <Button title="Back to expenses" variant="outline" onPress={() => navigation.navigate('Expenses')} testID="fin-back" />
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  body: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 60 },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  grow: { flex: 1 },
  input: { borderWidth: 1, borderRadius: 8, padding: SPACING.sm, minWidth: 100 },
  wide: { alignSelf: 'stretch' },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  fillBar: { height: 6 },
});

import React, { useEffect, useMemo, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { ScreenHeader } from '../components/ScreenHeader';
import { PhotoFill } from '../workflows/PhotoFill';
import { askAboutPicture } from '../services/pictureAsk';
import { parseReceipt } from '../visual/parse';
import { shareItem } from '../utils/shareItem';
import { CATEGORIES, fromReceipt, localDay, summarize, toCsv, monthOf } from './ledger';
import { useExpenses } from './store';

const READ_PROMPT = 'Copy all the text on this receipt exactly as printed, one line per line, including every price, the subtotal, tax and total. Do not add, fix or explain anything.';
const money = (n: number): string => n.toFixed(2);
const shift = (month: string, by: number): string => { const [y, m] = month.split('-').map(Number); const d = new Date(y, m - 1 + by, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
interface Draft { merchant: string; date: string; amount: string; category: string }
const blank = (): Draft => ({ merchant: '', date: localDay(Date.now()), amount: '', category: 'Other' });

/** Money spent, by month and category. Scan a receipt (the totals are checked), or type one in. Everything stays on this phone. */
export const ExpensesScreen: React.FC = () => {
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const expenses = useExpenses((s) => s.expenses);
  const [month, setMonth] = useState(monthOf(localDay(Date.now())));
  useEffect(() => { useExpenses.getState().applyBills(); }, []); // recurring bills that have come due are on the list before it is shown
  const [draft, setDraft] = useState<Draft>(blank());
  const [checks, setChecks] = useState<string[]>([]);
  const [error, setError] = useState('');
  const sum = useMemo(() => summarize(expenses, month), [expenses, month]);
  const list = useMemo(() => expenses.filter((e) => monthOf(e.date) === month).sort((a, b) => b.date.localeCompare(a.date)), [expenses, month]);
  const text = { color: colors.text, ...TYPOGRAPHY.body };
  const meta = { color: colors.textMuted, ...TYPOGRAPHY.meta };
  const input = { color: colors.text, borderColor: colors.border, ...TYPOGRAPHY.body };

  const onReceipt = (raw: string): void => {
    const { entry, checks: found } = fromReceipt(parseReceipt(raw), Date.now());
    setDraft({ merchant: entry.merchant, date: entry.date, amount: entry.amount ? money(entry.amount) : '', category: entry.category });
    setChecks(found); setError('');
  };
  const save = (): void => {
    const r = useExpenses.getState().add({ ...draft, amount: Number(draft.amount.replace(',', '.')) });
    if ('error' in r) { setError(r.error); return; }
    setDraft(blank()); setChecks([]); setError(''); setMonth(monthOf(draft.date));
  };
  const remove = (id: string, name: string): void => Alert.alert(`Delete ${name}?`, 'It is removed from the list.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => useExpenses.getState().remove(id) }]);

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']}>
      <ScreenHeader title="Expenses" />
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <View style={styles.row}>
          <Button title="Earlier" size="small" variant="outline" onPress={() => setMonth(shift(month, -1))} testID="exp-prev" />
          <Text style={[text, styles.grow]} testID="exp-month">{month}</Text>
          <Button title="Later" size="small" variant="outline" onPress={() => setMonth(shift(month, 1))} testID="exp-next" />
        </View>
        <Button title="Budgets and bills" variant="outline" size="small" onPress={() => navigation.navigate('Finance')} testID="exp-finance" />
        <Card testID="exp-summary">
          <Text style={text} testID="exp-total">Spent: {money(sum.total)} in {sum.count} {sum.count === 1 ? 'entry' : 'entries'}</Text>
          {sum.change !== null && <Text style={meta} testID="exp-change">{sum.change === 0 ? 'The same as' : `${Math.abs(sum.change)}% ${sum.change > 0 ? 'more than' : 'less than'}`} the month before ({money(sum.previousTotal)}).</Text>}
          {sum.byCategory.map((c) => <Text key={c.category} style={text} testID={`exp-cat-${c.category}`}>{c.category}: {money(c.total)} ({c.share}%)</Text>)}
          {sum.count === 0 && <Text style={meta}>Nothing saved for this month.</Text>}
        </Card>
        <Card title="Add a receipt">
          <PhotoFill label="Take or choose a photo of a receipt. Atlas reads it on this phone and checks that the items and the total agree." read={(uri, mime) => askAboutPicture({ uri, mimeType: mime }, READ_PROMPT, 'Reading a receipt')} onText={onReceipt} />
          {checks.map((c) => <Text key={c} style={{ color: colors.error, ...TYPOGRAPHY.bodySmall }} testID="exp-check">{c}</Text>)}
          <TextInput style={[styles.input, input]} value={draft.merchant} onChangeText={(v) => setDraft({ ...draft, merchant: v })} placeholder="Where" placeholderTextColor={colors.textMuted} testID="exp-merchant" />
          <TextInput style={[styles.input, input]} value={draft.amount} onChangeText={(v) => setDraft({ ...draft, amount: v })} placeholder="Amount" placeholderTextColor={colors.textMuted} keyboardType="decimal-pad" testID="exp-amount" />
          <TextInput style={[styles.input, input]} value={draft.date} onChangeText={(v) => setDraft({ ...draft, date: v })} placeholder="2026-11-29" placeholderTextColor={colors.textMuted} testID="exp-date" />
          <View style={styles.row}>{CATEGORIES.map((c) => <Button key={c} title={c} size="small" variant="outline" active={draft.category === c} onPress={() => setDraft({ ...draft, category: c })} testID={`exp-pick-${c}`} />)}</View>
          {!!error && <Text style={{ color: colors.error, ...TYPOGRAPHY.bodySmall }} testID="exp-error">{error}</Text>}
          <Button title="Save" onPress={save} testID="exp-save" />
        </Card>
        {list.map((e) => (
          <Card key={e.id} testID={`exp-row-${e.id}`}>
            <Text style={text}>{e.merchant}: {money(e.amount)}</Text>
            <Text style={meta}>{e.date} · {e.category}</Text>
            <Button title="Delete" size="small" variant="ghost" onPress={() => remove(e.id, e.merchant)} testID={`exp-del-${e.id}`} />
          </Card>
        ))}
        {expenses.length > 0 && <Button title="Share all as CSV" variant="outline" onPress={() => { shareItem({ title: 'Expenses', text: toCsv(expenses) }).catch(() => undefined); }} testID="exp-share" />}
        <Text style={meta}>Entries stay on this phone and are part of Atlas backups. The category is a guess from the shop name; tap another to change it.</Text>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  body: { padding: SPACING.lg, gap: SPACING.md },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm, alignItems: 'center' },
  grow: { flex: 1, textAlign: 'center' },
  input: { borderWidth: 1, borderRadius: 8, padding: SPACING.sm },
});

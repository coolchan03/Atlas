import React, { useMemo, useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button } from '../components/Button';
import { Select } from '../components/Select';
import { useTheme } from '../theme';
import { accountPath, type LedgerBook } from './book';
import { budgetVersusActual, validateBudget, type Budget, type BudgetLine } from './bookBudgets';
import type { BusinessData } from './businessData';
import { updateBusinessData } from './businessStore';
import { validateTaxTable, type TaxTable } from './bookTax';
import { localDay } from '../utils/localDay';

/** Tax tables and budgets. Each change is validated as a whole record before it is stored. */
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const addMonths = (start: string, months: number): string => {
  const d = new Date(`${start}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
};
const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}`;

interface Props { companyId: string; book: LedgerBook; data: BusinessData; disabled: boolean }
export function BusinessPlanningPanel({ companyId, book, data, disabled }: Props) {
  return <View style={styles.panel} testID="business-planning">
    <TaxTables companyId={companyId} book={book} data={data} disabled={disabled} />
    <Budgets companyId={companyId} book={book} data={data} disabled={disabled} />
  </View>;
}

function TaxTables({ companyId, book, data, disabled }: Props) {
  const { colors } = useTheme();
  const [name, setName] = useState('');
  const [taxAccountId, setTaxAccountId] = useState('');
  const [percent, setPercent] = useState('');
  const [mode, setMode] = useState<'exclusive' | 'inclusive'>('exclusive');
  const [effectiveFrom, setEffectiveFrom] = useState(() => localDay());
  const style = [styles.input, { color: colors.text, borderColor: colors.border }];
  const taxAccounts = book.accounts.filter(a => a.type === 'LIABILITY' || a.type === 'ASSET');
  const byId = new Map(book.accounts.map(a => [a.id, a]));
  const save = async () => {
    try {
      const table: TaxTable = { id: newId('tax'), name: name.trim(), taxAccountId, rates: [{ effectiveFrom, percent: percent.trim(), mode }] };
      validateTaxTable(table);
      await updateBusinessData(companyId, current => ({ ...current, taxTables: [...current.taxTables, table] }));
      setName(''); setPercent('');
    } catch (e) { Alert.alert('Tax table', e instanceof Error ? e.message : 'The tax table could not be saved.'); }
  };
  const remove = (id: string) => updateBusinessData(companyId, current => ({ ...current, taxTables: current.taxTables.filter(t => t.id !== id) }))
    .catch(e => Alert.alert('Tax table', (e as Error).message));
  return <View style={styles.section}>
    <Text style={{ color: colors.text }}>Tax tables</Text>
    {data.taxTables.map(t => <View key={t.id} style={styles.row}>
      <Text style={{ color: colors.textSecondary }}>{t.name} · {t.rates[t.rates.length - 1].percent}% {t.rates[t.rates.length - 1].mode} from {t.rates[t.rates.length - 1].effectiveFrom}</Text>
      <Button title="Remove" size="small" variant="outline" disabled={disabled} onPress={() => { remove(t.id); }} />
    </View>)}
    <TextInput value={name} onChangeText={setName} accessibilityLabel="Tax table name" placeholder="Tax table name, e.g. Sales tax" placeholderTextColor={colors.textMuted} maxLength={200} editable={!disabled} style={style} />
    <Select label="Tax account" value={taxAccountId} disabled={disabled} options={[{ id: '', label: 'Choose tax account' }, ...taxAccounts.map(a => ({ id: a.id, label: accountPath(a, byId) }))]} onChange={setTaxAccountId} />
    <TextInput keyboardType="decimal-pad" value={percent} onChangeText={setPercent} accessibilityLabel="Tax percentage" placeholder="Rate, e.g. 8.25" placeholderTextColor={colors.textMuted} maxLength={8} editable={!disabled} style={style} />
    <Select label="Tax applied" value={mode} disabled={disabled} options={[{ id: 'exclusive', label: 'Added to net amounts' }, { id: 'inclusive', label: 'Included in gross amounts' }]} onChange={v => setMode(v as 'exclusive' | 'inclusive')} />
    <TextInput value={effectiveFrom} onChangeText={setEffectiveFrom} accessibilityLabel="Tax effective date" placeholder="Effective from YYYY-MM-DD" placeholderTextColor={colors.textMuted} maxLength={10} editable={!disabled} style={style} />
    <Button title="Save tax table" variant="outline" disabled={disabled || !name.trim() || !taxAccountId || !percent.trim() || !ISO.test(effectiveFrom)} onPress={() => { save(); }} testID="business-save-tax" />
  </View>;
}

function Budgets({ companyId, book, data, disabled }: Props) {
  const { colors } = useTheme();
  const currencies = [...new Set(book.accounts.map(a => a.commodity).filter(c => /^CURRENCY:/.test(c)))].sort();
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState('');
  const [startDate, setStartDate] = useState(() => `${new Date().getUTCFullYear()}-01-01`);
  const [months, setMonths] = useState('12');
  const [accountId, setAccountId] = useState('');
  const [monthly, setMonthly] = useState('');
  const [lines, setLines] = useState<BudgetLine[]>([]);
  const [shown, setShown] = useState('');
  const style = [styles.input, { color: colors.text, borderColor: colors.border }];
  const byId = new Map(book.accounts.map(a => [a.id, a]));
  const count = Number(months);
  const periods = ISO.test(startDate) && Number.isInteger(count) && count >= 1 && count <= 60 ? Array.from({ length: count }, (_, i) => addMonths(startDate, i)) : [];
  const eligible = book.accounts.filter(a => (a.type === 'INCOME' || a.type === 'EXPENSE') && a.commodity === currency);
  const addLine = () => {
    setLines(old => [...old, { accountId, amounts: periods.map(() => monthly.trim()) }]);
    setAccountId(''); setMonthly('');
  };
  const save = async () => {
    try {
      const budget: Budget = { id: newId('budget'), name: name.trim(), currency, periodStarts: periods, lines };
      validateBudget(budget);
      await updateBusinessData(companyId, current => ({ ...current, budgets: [...current.budgets, budget] }));
      setName(''); setLines([]);
    } catch (e) { Alert.alert('Budget', e instanceof Error ? e.message : 'The budget could not be saved.'); }
  };
  const selected = data.budgets.find(b => b.id === shown);
  const comparison = useMemo(() => {
    if (!selected) return { rows: [], error: '' };
    try { return { rows: budgetVersusActual(book, selected), error: '' }; } catch (e) { return { rows: [], error: (e as Error).message }; }
  }, [book, selected]);
  const { rows } = comparison;
  return <View style={styles.section}>
    <Text style={{ color: colors.text }}>Budgets</Text>
    {data.budgets.map(b => <Button key={b.id} title={`${b.name} · ${b.periodStarts.length} months`} variant={shown === b.id ? 'primary' : 'outline'} disabled={disabled} onPress={() => setShown(shown === b.id ? '' : b.id)} />)}
    <TextInput value={name} onChangeText={setName} accessibilityLabel="Budget name" placeholder="Budget name" placeholderTextColor={colors.textMuted} maxLength={200} editable={!disabled} style={style} />
    <Select label="Budget currency" value={currency} disabled={disabled} options={[{ id: '', label: 'Choose currency' }, ...currencies.map(c => ({ id: c, label: c.replace('CURRENCY:', '') }))]} onChange={c => { setCurrency(c); setAccountId(''); setLines([]); }} />
    <TextInput value={startDate} onChangeText={setStartDate} accessibilityLabel="Budget start date" placeholder="First month YYYY-MM-DD" placeholderTextColor={colors.textMuted} maxLength={10} editable={!disabled} style={style} />
    <TextInput value={months} onChangeText={setMonths} accessibilityLabel="Number of months" keyboardType="number-pad" maxLength={2} editable={!disabled} style={style} />
    <Select label="Account" value={accountId} disabled={disabled || !currency} options={[{ id: '', label: 'Choose income or expense account' }, ...eligible.map(a => ({ id: a.id, label: accountPath(a, byId) }))]} onChange={setAccountId} />
    <TextInput keyboardType="decimal-pad" value={monthly} onChangeText={setMonthly} accessibilityLabel="Monthly amount" placeholder="Amount per month, e.g. 250.00" placeholderTextColor={colors.textMuted} maxLength={32} editable={!disabled} style={style} />
    <Button title="Add budget line" variant="outline" disabled={disabled || !accountId || !monthly.trim() || !periods.length || lines.length >= 500} onPress={addLine} />
    {lines.map(l => <Text key={l.accountId} style={{ color: colors.textSecondary }}>{byId.get(l.accountId)?.name} · {l.amounts[0]} per month</Text>)}
    <Button title="Save budget" disabled={disabled || !name.trim() || !currency || !lines.length} onPress={() => { save(); }} testID="business-save-budget" />
    {comparison.error && <Text style={{ color: colors.error }}>{comparison.error}</Text>}
    {selected && rows.map(r => <Text key={`${r.accountId}-${r.period}`} style={{ color: r.overBudget ? colors.error : colors.text }} testID={`budget-row-${r.accountId}-${r.period}`}>
      {r.name} · {periodLabel(selected.periodStarts[r.period])} · plan {r.budget} · actual {r.actual} · variance {r.variance}{r.overBudget ? ' (over)' : ''}
    </Text>)}
  </View>;
}

const periodLabel = (start: string) => start.slice(0, 7);

const styles = StyleSheet.create({
  panel: { gap: 12, paddingVertical: 8 },
  section: { gap: 8, paddingVertical: 8 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  input: { borderWidth: 1, borderRadius: 8, padding: 8 },
});

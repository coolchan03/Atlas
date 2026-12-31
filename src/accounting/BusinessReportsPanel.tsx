import React, { useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button } from '../components/Button';
import { Select } from '../components/Select';
import { useTheme } from '../theme';
import { accountPath, type LedgerBook } from './book';
import { cashBasisIncome, type CashBasisRow } from './bookCashBasis';
import { convertTotals, totalsByCurrency } from './bookCurrency';
import type { BusinessData } from './businessData';
import { updateBusinessData } from './businessStore';
import { localDay } from '../utils/localDay';

/** Accrual and cash-basis income side by side, and totals per currency converted with recorded rates only. */
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const CURRENCY = /^CURRENCY:[A-Z]{3}$/;
const today = () => localDay();
const yearStart = () => `${new Date().getFullYear()}-01-01`;

interface Props { companyId: string; book: LedgerBook; data: BusinessData; disabled: boolean }
export function BusinessReportsPanel({ companyId, book, data, disabled }: Props) {
  const { colors } = useTheme();
  const style = [styles.input, { color: colors.text, borderColor: colors.border }];
  const controls = book.accounts.filter(a => a.type === 'RECEIVABLE');
  const byId = new Map(book.accounts.map(a => [a.id, a]));
  const currencies = [...new Set(book.accounts.map(a => a.commodity).filter(c => CURRENCY.test(c)))].sort();
  const [controlChoice, setControlChoice] = useState('');
  const [from, setFrom] = useState(yearStart);
  const [through, setThrough] = useState(today);
  const [income, setIncome] = useState<CashBasisRow[] | null>(null);
  const [target, setTarget] = useState('');
  const [rateFrom, setRateFrom] = useState('');
  const [rateTo, setRateTo] = useState('');
  const [rate, setRate] = useState('');
  const [rateDate, setRateDate] = useState(today);
  const controlId = controls.some(a => a.id === controlChoice) ? controlChoice : controls[0]?.id ?? '';

  const compute = () => {
    try { setIncome(cashBasisIncome(book, { controlAccountId: controlId, from, through })); }
    catch (e) { setIncome(null); Alert.alert('Income report', (e as Error).message); }
  };
  const saveRate = async () => {
    try {
      if (!CURRENCY.test(rateFrom) || !CURRENCY.test(rateTo) || !ISO.test(rateDate)) throw new Error('Choose two currencies and a date for the rate.');
      await updateBusinessData(companyId, current => ({ ...current, rates: [...current.rates, { from: rateFrom, to: rateTo, rate: rate.trim(), date: rateDate }] }));
      setRate('');
    } catch (e) { Alert.alert('Exchange rate', (e as Error).message); }
  };
  let converted = '';
  let conversionError = '';
  const totals = totalsByCurrency(book, through.match(ISO) ? through : today());
  if (target) {
    try { converted = convertTotals(totals, { target, rates: data.rates, asOf: through.match(ISO) ? through : today() }); }
    catch (e) { conversionError = (e as Error).message; }
  }

  return <View style={styles.section} testID="business-reports">
    <Text style={{ color: colors.text }}>Income: accrual and cash basis</Text>
    <Select label="Receivable account" value={controlId} disabled={disabled || !controls.length} options={controls.map(a => ({ id: a.id, label: accountPath(a, byId) }))} onChange={setControlChoice} />
    <TextInput value={from} onChangeText={setFrom} accessibilityLabel="Report from" placeholder="From YYYY-MM-DD" placeholderTextColor={colors.textMuted} maxLength={10} editable={!disabled} style={style} />
    <TextInput value={through} onChangeText={setThrough} accessibilityLabel="Report through" placeholder="Through YYYY-MM-DD" placeholderTextColor={colors.textMuted} maxLength={10} editable={!disabled} style={style} />
    <Button title="Show income" variant="outline" disabled={disabled || !controlId} onPress={compute} testID="business-income-report" />
    {income?.map(r => <Text key={r.accountId} style={{ color: colors.text }} testID={`income-${r.name}`}>{r.name} · accrual {r.accrual} · cash {r.cash} · difference {r.difference}</Text>)}
    {income && !income.length && <Text style={{ color: colors.textSecondary }}>No income in this period.</Text>}

    <Text style={{ color: colors.text }}>Totals by currency through {through}</Text>
    {Object.entries(totals).map(([c, amount]) => <Text key={c} style={{ color: colors.textSecondary }}>{c.replace('CURRENCY:', '')} · {amount}</Text>)}
    <Select label="Convert to" value={target} disabled={disabled || currencies.length < 2} options={[{ id: '', label: 'Do not convert' }, ...currencies.map(c => ({ id: c, label: c.replace('CURRENCY:', '') }))]} onChange={setTarget} />
    {target && converted && <Text style={{ color: colors.text }} testID="business-converted">Total in {target.replace('CURRENCY:', '')}: {converted}</Text>}
    {conversionError && <Text style={{ color: colors.error }}>{conversionError}</Text>}
    <Text style={{ color: colors.textSecondary }}>Recorded exchange rates ({data.rates.length})</Text>
    <Select label="Rate from" value={rateFrom} disabled={disabled} options={[{ id: '', label: 'Currency' }, ...currencies.map(c => ({ id: c, label: c.replace('CURRENCY:', '') }))]} onChange={setRateFrom} />
    <Select label="Rate to" value={rateTo} disabled={disabled} options={[{ id: '', label: 'Currency' }, ...currencies.map(c => ({ id: c, label: c.replace('CURRENCY:', '') }))]} onChange={setRateTo} />
    <TextInput keyboardType="decimal-pad" value={rate} onChangeText={setRate} accessibilityLabel="Exchange rate" placeholder="Rate, e.g. 1.0850" placeholderTextColor={colors.textMuted} maxLength={32} editable={!disabled} style={style} />
    <TextInput value={rateDate} onChangeText={setRateDate} accessibilityLabel="Rate date" placeholder="Rate date YYYY-MM-DD" placeholderTextColor={colors.textMuted} maxLength={10} editable={!disabled} style={style} />
    <Button title="Record exchange rate" variant="outline" disabled={disabled || !rate.trim()} onPress={() => { saveRate(); }} />
  </View>;
}

const styles = StyleSheet.create({ section: { gap: 8, paddingVertical: 8 }, input: { borderWidth: 1, borderRadius: 8, padding: 8 } });

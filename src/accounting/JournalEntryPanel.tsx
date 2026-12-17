import React, { useMemo, useRef, useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button } from '../components/Button';
import { Select } from '../components/Select';
import { useTheme } from '../theme';
import { accountPath, type LedgerBook } from './book';
import { decimalJournalAmount, journalAccounts, type JournalInput } from './bookJournalPlan';
import { add, display, rational, zero, isZero } from './rational';
import {recurringDates,recurringInputs,type Recurrence} from './bookRecurrence';

type Row = { key: number; accountId: string; amount: string; memo: string };
const empty = (key: number): Row => ({ key, accountId: '', amount: '', memo: '' });
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
function totals(rows: Row[]) {
  try {
    const total = rows.reduce((n, row) => add(n, rational(decimalJournalAmount(row.amount))), zero());
    return { text: display(total), balanced: isZero(total) };
  } catch { return null; }
}
interface Props { book: LedgerBook; disabled: boolean; onQueue: (input: JournalInput) => Promise<boolean>; onQueueMany?:(inputs:JournalInput[])=>Promise<boolean> }
export function JournalEntryPanel({ book, disabled, onQueue,onQueueMany }: Props) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(today);
  const [description, setDescription] = useState('');
  const [currency, setCurrency] = useState('');
  const [frequency,setFrequency]=useState<Recurrence|'once'>('once');
  const [occurrences,setOccurrences]=useState('12');
  const dates=useMemo(()=>{try{return frequency==='once'?[date]:recurringDates(date,frequency,Number(occurrences));}catch{return []; }},[date,frequency,occurrences]);
  const [rows, setRows] = useState<Row[]>([empty(0), empty(1)]);
  const next = useRef(2);
  const busy = useRef(false);
  const options = useMemo(() => {
    const byId = new Map(book.accounts.map(a => [a.id, a]));
    const accounts = journalAccounts(book);
    return { currencies: [...new Set(accounts.map(a => a.commodity))].sort(), accounts: accounts.map(a => ({ id: a.id, label: accountPath(a, byId), commodity: a.commodity })) };
  }, [book]);
  const allowed = options.accounts.filter(a => a.commodity === currency);
  const total = totals(rows);
  const style = [styles.input, { color: colors.text, borderColor: colors.border }];
  const update = (key: number, values: Partial<Row>) => setRows(old => old.map(row => row.key === key ? { ...row, ...values } : row));
  const queue = async () => {
    if (disabled || busy.current) return;
    busy.current = true;
    try {
      const input={date,description,currency,splits:rows.map(({accountId,amount,memo})=>({accountId,amount,memo}))};
      const accepted=frequency==='once'?await onQueue(input):await onQueueMany?.(recurringInputs(input,frequency,Number(occurrences)));
      if(accepted){
        setDescription(''); setRows([empty(next.current++), empty(next.current++)]);
      }
    } catch (e) { Alert.alert('Journal entry', e instanceof Error ? e.message : 'The journal could not be queued.'); }
    finally { busy.current = false; }
  };
  return <View style={styles.panel}>
    <Button title={open ? 'Hide new journal entry' : 'Create transaction / adjusting journal entry'} variant="outline" disabled={disabled} onPress={() => setOpen(v => !v)} testID="gnucash-journal-open" />
    {open && <>
      <Text style={{ color: colors.textSecondary }}>Positive amounts are debits; negative amounts are credits. Use ordinary accounts in one currency. Enter every split yourself; Atlantis never creates a balancing entry. The native writer also checks placeholders and account precision before export.</Text>
      <TextInput value={date} onChangeText={setDate} accessibilityLabel="Journal posting date" placeholder="YYYY-MM-DD" placeholderTextColor={colors.textMuted} maxLength={10} editable={!disabled} style={style} />
      <TextInput value={description} onChangeText={setDescription} accessibilityLabel="Journal description" placeholder="Transaction description" placeholderTextColor={colors.textMuted} maxLength={2048} editable={!disabled} style={style} />
      <Select label="Journal currency" value={currency} disabled={disabled} options={[{ id: '', label: 'Choose currency' }, ...options.currencies.map(id => ({ id, label: id.replace('CURRENCY:', '') }))]} onChange={id => { setCurrency(id); setRows(old => old.map(r => ({ ...r, accountId: '' }))); }} />
      {rows.map((row, i) => <View key={row.key} style={[styles.split, { borderColor: colors.border }]}>
        <Text style={{ color: colors.text }}>Split {i + 1}</Text>
        <Select label="Posting account" value={row.accountId} disabled={disabled || !currency} options={[{ id: '', label: 'Choose account' }, ...allowed]} onChange={id => update(row.key, { accountId: id })} />
        <TextInput value={row.amount} onChangeText={amount => update(row.key, { amount })} accessibilityLabel={`Split ${i + 1} signed amount`} placeholder="e.g. 125.00 or -125.00" placeholderTextColor={colors.textMuted} maxLength={32} editable={!disabled} style={style} />
        <TextInput value={row.memo} onChangeText={memo => update(row.key, { memo })} accessibilityLabel={`Split ${i + 1} memo`} placeholder="Memo (optional)" placeholderTextColor={colors.textMuted} maxLength={2048} editable={!disabled} style={style} />
        {rows.length > 2 && <Button title="Remove split" size="small" variant="outline" disabled={disabled} onPress={() => setRows(old => old.filter(r => r.key !== row.key))} />}
      </View>)}
      <Button title="Add another split" variant="outline" disabled={disabled || rows.length >= 100} onPress={() => { const row = empty(next.current++); setRows(old => [...old, row]); }} />
      <Text style={{ color: total?.balanced ? colors.text : colors.error }}>Debit less credit: {total?.text ?? 'Enter all amounts'}{total?.balanced ? ' (balanced)' : ''}</Text>
      {onQueueMany&&<>
        <Select label="Repeat posting" value={frequency} disabled={disabled} options={[{id:'once',label:'One time'},{id:'weekly',label:'Weekly'},{id:'monthly',label:'Monthly'},{id:'quarterly',label:'Quarterly'},{id:'yearly',label:'Yearly'}]} onChange={v=>setFrequency(v as Recurrence|'once')}/>
        {frequency!=='once'&&<>
          <TextInput value={occurrences} onChangeText={setOccurrences} accessibilityLabel="Number of occurrences" keyboardType="number-pad" maxLength={3} style={style} editable={!disabled}/>
          <Text style={{color:colors.textSecondary}}>{dates.length?dates.join(', '):'Enter a valid date and one to 100 occurrences.'}</Text>
          <Text style={{color:colors.textSecondary}}>These are actual dated postings, not an automatic GnuCash scheduled-transaction template. Review every occurrence before saving the separate copy.</Text>
        </>}
      </>}
      <Button title={frequency==='once'?'Queue reviewed journal entry':'Queue recurring postings'} disabled={disabled || !dates.length || !currency || !description.trim() || !total?.balanced || rows.some(r => !r.accountId)} onPress={() => { queue(); }} testID="gnucash-journal-queue" />
    </>}
  </View>;
}
const styles = StyleSheet.create({ panel: { gap: 8, paddingVertical: 8 }, input: { borderWidth: 1, borderRadius: 8, padding: 8 }, split: { gap: 6, borderTopWidth: 1, paddingVertical: 8 } });

import React, { useMemo, useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button } from '../components/Button';
import { Select } from '../components/Select';
import { useTheme } from '../theme';
import { accountPath, type BookAccount, type LedgerBook } from './book';
import type { JournalInput } from './bookJournalPlan';
import { agingReport, documentJournal, outstandingByRef, paymentJournal, type AgingRow, type DocumentLine, type Side } from './bookReceivables';
import { taxedLine, type TaxTable } from './bookTax';
import { localDay } from '../utils/localDay';

/** Customer invoices and credit notes (receivable) or vendor bills and credit notes (payable), payments, and aging. */
const CONTROL_TYPE: Record<Side, string> = { receivable: 'RECEIVABLE', payable: 'PAYABLE' };
const LINE_TYPE: Record<Side, string> = { receivable: 'INCOME', payable: 'EXPENSE' };
const TERMS_DAYS = 30;

interface LineDraft { key: number; description: string; accountId: string; amount: string; taxTableId: string }
const blankLine = (key: number): LineDraft => ({ key, description: '', accountId: '', amount: '', taxTableId: '' });
const today = () => localDay();
const currencyName = (commodity: string) => commodity.replace('CURRENCY:', '');

function documentLines(lines: LineDraft[], taxTables: TaxTable[], date: string): DocumentLine[] {
  return lines.map(line => {
    const table = taxTables.find(t => t.id === line.taxTableId);
    const input = { description: line.description, accountId: line.accountId, amount: line.amount };
    return table ? taxedLine(table, date, input) : input;
  });
}

/** Open items and their aging, read from the ledger. Queued documents appear only after the copy is saved. */
function openItems(book: LedgerBook, side: Side, controlId: string): { open: Set<string>; rows: AgingRow[] } {
  if (!controlId) return { open: new Set(), rows: [] };
  const open = outstandingByRef(book, side, controlId);
  const termsDays = Object.fromEntries([...open.keys()].map(r => [r, TERMS_DAYS]));
  return { open: new Set(open.keys()), rows: agingReport(book, side, { controlAccountId: controlId, asOf: today(), termsDays }) };
}

interface Props { book: LedgerBook; taxTables: TaxTable[]; disabled: boolean; onQueue: (input: JournalInput) => Promise<boolean> }

export function BusinessReceivablesPanel({ book, taxTables, disabled, onQueue }: Props) {
  const { colors } = useTheme();
  const [side, setSide] = useState<Side>('receivable');
  const [controlChoice, setControlChoice] = useState('');
  const [ref, setRef] = useState('');
  const [date, setDate] = useState(today);
  const [party, setParty] = useState('');
  const [lines, setLines] = useState<LineDraft[]>([blankLine(0)]);
  const [creditOf, setCreditOf] = useState('');
  const style = [styles.input, { color: colors.text, borderColor: colors.border }];

  const controls = useMemo(() => book.accounts.filter(a => a.type === CONTROL_TYPE[side]), [book, side]);
  const controlId = controls.some(a => a.id === controlChoice) ? controlChoice : controls[0]?.id ?? '';
  const currency = controls.find(a => a.id === controlId)?.commodity ?? '';
  const lineAccounts = book.accounts.filter(a => a.type === LINE_TYPE[side] && a.commodity === currency);
  const bankAccounts = book.accounts.filter(a => (a.type === 'BANK' || a.type === 'CASH') && a.commodity === currency);
  const { open, rows: aging } = useMemo(() => openItems(book, side, controlId), [book, side, controlId]);
  const openRefs = [...open].sort();
  const byId = new Map(book.accounts.map(a => [a.id, a]));
  const noun = side === 'receivable' ? 'Invoice' : 'Bill';
  const partyNoun = side === 'receivable' ? 'Customer' : 'Vendor';

  const update = (key: number, values: Partial<LineDraft>) => setLines(old => old.map(l => (l.key === key ? { ...l, ...values } : l)));
  const queueDocument = async () => {
    try {
      const input = { ref, date, currency, controlAccountId: controlId, party, lines: documentLines(lines, taxTables, date), appliesTo: creditOf || undefined };
      const journal = creditOf ? documentJournal(side, input, true) : documentJournal(side, input);
      if (await onQueue(journal)) { setRef(''); setParty(''); setLines([blankLine(Date.now())]); setCreditOf(''); }
    } catch (e) { Alert.alert('Document', e instanceof Error ? e.message : 'The document could not be queued.'); }
  };
  const documentReady = Boolean(ref.trim() && party.trim() && controlId) && lines.every(l => l.accountId && l.amount.trim());

  return <View style={styles.panel} testID="business-receivables">
    <Select label="Ledger" value={side} disabled={disabled} options={[{ id: 'receivable', label: 'Customers (receivable)' }, { id: 'payable', label: 'Vendors (payable)' }]} onChange={v => { setSide(v as Side); setControlChoice(''); setCreditOf(''); }} />
    <Select label="Control account" value={controlId} disabled={disabled || !controls.length} options={controls.map(a => ({ id: a.id, label: accountPath(a, byId) }))} onChange={setControlChoice} />
    {!controls.length && <Text style={{ color: colors.textSecondary }}>This book has no {CONTROL_TYPE[side].toLowerCase()} account. Add one in GnuCash before recording {side === 'receivable' ? 'invoices' : 'bills'}.</Text>}

    <Text style={{ color: colors.text }}>New {noun.toLowerCase()} or credit note</Text>
    <TextInput value={ref} onChangeText={setRef} accessibilityLabel={`${noun} reference`} placeholder={`${noun} reference`} placeholderTextColor={colors.textMuted} maxLength={32} editable={!disabled} style={style} />
    <TextInput value={party} onChangeText={setParty} accessibilityLabel={`${partyNoun} name`} placeholder={`${partyNoun} name`} placeholderTextColor={colors.textMuted} maxLength={256} editable={!disabled} style={style} />
    <TextInput value={date} onChangeText={setDate} accessibilityLabel="Document date" placeholder="YYYY-MM-DD" placeholderTextColor={colors.textMuted} maxLength={10} editable={!disabled} style={style} />
    <Select label="Credit note reduces" value={creditOf} disabled={disabled || !openRefs.length} options={[{ id: '', label: 'Not a credit note' }, ...openRefs.map(r => ({ id: r, label: r }))]} onChange={setCreditOf} />
    <LinesEditor lines={lines} lineAccounts={lineAccounts} byId={byId} taxTables={taxTables} disabled={disabled} currency={currency} onUpdate={update} onAdd={() => setLines(old => [...old, blankLine(Date.now() + old.length)])} />
    <Button title={`Queue reviewed ${creditOf ? 'credit note' : noun.toLowerCase()}`} disabled={disabled || !documentReady} onPress={() => { queueDocument(); }} testID="business-queue-document" />

    <PaymentSection side={side} book={book} controlId={controlId} currency={currency} openRefs={openRefs} bankAccounts={bankAccounts} byId={byId} disabled={disabled} date={date} party={party} onQueue={onQueue} />

    <Text style={{ color: colors.text }}>Aging · {currencyName(currency) || 'no currency selected'}</Text>
    <Text style={{ color: colors.textSecondary }}>Assumes {TERMS_DAYS}-day terms for every open item.</Text>
    {aging.length === 0 && <Text style={{ color: colors.textSecondary }}>No open {side === 'receivable' ? 'invoices' : 'bills'}.</Text>}
    {aging.map(row => <Text key={row.ref} style={{ color: colors.text }} testID={`aging-${row.ref}`}>{row.ref} · {row.outstanding} · {row.bucket === 'current' ? 'current' : `${row.daysOverdue} days overdue`}</Text>)}
  </View>;
}

interface LinesProps {
  lines: LineDraft[]; lineAccounts: BookAccount[]; byId: Map<string, BookAccount>; taxTables: TaxTable[]; disabled: boolean; currency: string;
  onUpdate: (key: number, values: Partial<LineDraft>) => void; onAdd: () => void;
}
function LinesEditor({ lines, lineAccounts, byId, taxTables, disabled, currency, onUpdate, onAdd }: LinesProps) {
  const { colors } = useTheme();
  const style = [styles.input, { color: colors.text, borderColor: colors.border }];
  return <>
    {lines.map((line, i) => <View key={line.key} style={[styles.line, { borderColor: colors.border }]}>
      <Text style={{ color: colors.text }}>Line {i + 1}</Text>
      <Select label="Account" value={line.accountId} disabled={disabled || !currency} options={[{ id: '', label: 'Choose account' }, ...lineAccounts.map(a => ({ id: a.id, label: accountPath(a, byId) }))]} onChange={id => onUpdate(line.key, { accountId: id })} />
      <TextInput value={line.description} onChangeText={description => onUpdate(line.key, { description })} accessibilityLabel={`Line ${i + 1} description`} placeholder="Description" placeholderTextColor={colors.textMuted} maxLength={2048} editable={!disabled} style={style} />
      <TextInput keyboardType="decimal-pad" value={line.amount} onChangeText={amount => onUpdate(line.key, { amount })} accessibilityLabel={`Line ${i + 1} amount`} placeholder="Net amount, e.g. 100.00" placeholderTextColor={colors.textMuted} maxLength={32} editable={!disabled} style={style} />
      <Select label="Tax table" value={line.taxTableId} disabled={disabled || !taxTables.length} options={[{ id: '', label: 'No tax' }, ...taxTables.map(t => ({ id: t.id, label: t.name }))]} onChange={id => onUpdate(line.key, { taxTableId: id })} />
    </View>)}
    <Button title="Add line" variant="outline" disabled={disabled || lines.length >= 100} onPress={onAdd} />
  </>;
}

interface PaymentProps {
  side: Side; book: LedgerBook; controlId: string; currency: string; openRefs: string[]; bankAccounts: BookAccount[];
  byId: Map<string, BookAccount>; disabled: boolean; date: string; party: string; onQueue: (input: JournalInput) => Promise<boolean>;
}
function PaymentSection({ side, book, controlId, currency, openRefs, bankAccounts, byId, disabled, date, party, onQueue }: PaymentProps) {
  const { colors } = useTheme();
  const [paymentRef, setPaymentRef] = useState('');
  const [bankChoice, setBankChoice] = useState('');
  const [allocations, setAllocations] = useState<Record<string, string>>({});
  const style = [styles.input, { color: colors.text, borderColor: colors.border }];
  const queuePayment = async () => {
    try {
      const picked = Object.entries(allocations).filter(([, amount]) => amount.trim().length > 0).map(([r, amount]) => ({ ref: r, amount }));
      const journal = paymentJournal(side, book, { ref: paymentRef, date, currency, controlAccountId: controlId, bankAccountId: bankChoice, party, allocations: picked });
      if (await onQueue(journal)) { setPaymentRef(''); setAllocations({}); }
    } catch (e) { Alert.alert('Payment', e instanceof Error ? e.message : 'The payment could not be queued.'); }
  };
  return <>
    <Text style={{ color: colors.text }}>Record a payment</Text>
    <TextInput value={paymentRef} onChangeText={setPaymentRef} accessibilityLabel="Payment reference" placeholder="Payment reference" placeholderTextColor={colors.textMuted} maxLength={32} editable={!disabled} style={style} />
    <Select label="Received into" value={bankChoice} disabled={disabled || !bankAccounts.length} options={[{ id: '', label: 'Choose bank account' }, ...bankAccounts.map(a => ({ id: a.id, label: accountPath(a, byId) }))]} onChange={setBankChoice} />
    {openRefs.map(r => <TextInput keyboardType="decimal-pad" key={r} value={allocations[r] ?? ''} onChangeText={amount => setAllocations(old => ({ ...old, [r]: amount }))} accessibilityLabel={`Amount to apply to ${r}`} placeholder={`Apply to ${r}`} placeholderTextColor={colors.textMuted} maxLength={32} editable={!disabled} style={style} />)}
    <Button title="Queue reviewed payment" variant="outline" disabled={disabled || !paymentRef.trim() || !bankChoice || !Object.values(allocations).some(a => a.trim())} onPress={() => { queuePayment(); }} testID="business-queue-payment" />
  </>;
}

const styles = StyleSheet.create({ panel: { gap: 8, paddingVertical: 8 }, input: { borderWidth: 1, borderRadius: 8, padding: 8 }, line: { gap: 6, borderTopWidth: 1, paddingVertical: 8 } });

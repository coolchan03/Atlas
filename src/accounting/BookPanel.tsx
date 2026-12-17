import React, { useRef, useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button } from '../components/Button';
import { Select } from '../components/Select';
import { useTheme } from '../theme';
import { accountPath, type LedgerBook } from './book';
import { readPickedBook } from './vault';
import { companyBook, installBook, installEditedBook, type Company } from './workspace';
import type { SavedBookCopy } from './bookCopyEditor';
import { accountRegister, ledgerReport, period, type LedgerReport, type RegisterRow } from './reports';
import { LedgerReview } from './LedgerReview';
import { GnuCashEditPanel } from './GnuCashEditPanel';

function confirmReplace(): Promise<boolean> {
  return new Promise(resolve => Alert.alert('Replace imported snapshot?', 'Atlantis will keep this company and its manual accounts. The original GnuCash file is not changed. The previous imported snapshot is replaced only after the new file is validated and saved.', [
    { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
    { text: 'Import', onPress: () => resolve(true) },
  ], { cancelable: true, onDismiss: () => resolve(false) }));
}
async function chooseBook() {
  const { pick, types, isErrorWithCode, errorCodes } = require('@react-native-documents/picker');
  try {
    const [file] = await pick({ type: [types.allFiles], mode: 'import', allowMultiSelection: false });
    return file as { name?: string; uri: string } | undefined;
  } catch (e: any) {
    if (isErrorWithCode(e) && e.code === errorCodes.OPERATION_CANCELED) return undefined;
    throw e;
  }
}

export function BookPanel({ company, disabled, onBusy }: { company: Company; disabled: boolean; onBusy: (busy: boolean) => void }) {
  const { colors } = useTheme();
  const [book, setBook] = useState<LedgerBook | null>(null);
  const [from, setFrom] = useState(`${new Date().getFullYear()}-01-01`);
  const [through, setThrough] = useState(`${new Date().getFullYear()}-12-31`);
  const [accountId, setAccountId] = useState('');
  const [report, setReport] = useState<LedgerReport | null>(null);
  const [register, setRegister] = useState<RegisterRow[]>([]);
  const [limit, setLimit] = useState(20);
  const operation = useRef(false);
  const clear = () => { setReport(null); setRegister([]); setLimit(20); };
  const work = async (fn: () => Promise<void>) => {
    if (disabled || operation.current) return;
    operation.current = true; onBusy(true);
    try { await fn(); } catch (e) { Alert.alert('GnuCash', (e as Error).message); }
    finally { operation.current = false; onBusy(false); }
  };
  const install = () => work(async () => {
    if (company.book && !await confirmReplace()) return;
    const file = await chooseBook();
    if (!file) return;
    const result = await readPickedBook(file.uri);
    await installBook(company.id, result.raw, file.name ?? 'GnuCash book');
    clear(); setAccountId(''); setBook(result.book);
  });
  const adopt = async(copy:SavedBookCopy)=>{
    if(!company.book)throw new Error('The company snapshot is no longer selected.');
    const selected=await installEditedBook(company.id,company.book,copy);
    clear();setAccountId('');setBook(selected);
  };
  const read = () => work(async () => {
    const selected = await companyBook(company.id);
    setBook(selected); clear(); setAccountId('');
  });
  const calculate = () => {
    try {
      const dates = period(from, through);
      const next = ledgerReport(book!, dates);
      const rows = accountId ? accountRegister(book!, accountId, dates) : [];
      setReport(next); setRegister(rows); setLimit(20);
    } catch (e) { clear(); Alert.alert('Reporting period', (e as Error).message); }
  };
  const byId = new Map(book?.accounts.map(a => [a.id, a]) ?? []);
  return <View style={styles.panel} testID="gnucash-book-panel">
    <Text style={{ color: colors.text }}>GnuCash book — {company.name}</Text>
    <Text style={{ color: colors.textSecondary }}>Import XML, gzip-compressed XML or a closed SQLite book. The original is never edited. Atlantis can write a separate reviewed copy including balanced postings and account reconciliation. Create customers and vendors, edit their names, notes and active status, and queue a reviewed series of dated recurring postings. Native invoice objects, automatic scheduled-transaction templates, tax tables, budgets, lots and price history are not yet editable.</Text>
    {company.book && <Text style={{ color: colors.textSecondary }}>{company.book.name} · {company.book.format} · {company.book.transactionCount} posted transactions</Text>}
    <Button title={company.book ? 'Replace GnuCash snapshot' : 'Import GnuCash file'} variant="outline" disabled={disabled} onPress={() => { install(); }} testID="gnucash-import" />
    {company.book && <GnuCashEditPanel key={company.book.key} companyId={company.id} rootId={company.book.rootId} disabled={disabled} onBusy={onBusy} onUseSavedCopy={adopt} />}
    {company.book && !book && <Button title="Open saved book" variant="outline" disabled={disabled} onPress={() => { read(); }} />}
    {book && <>
      <Text style={{ color: colors.text }}>{book.accounts.length - 1} accounts · {book.transactions.length} posted transactions · {book.ignoredTemplates} SQL template transactions excluded</Text>
      {book.issues.map((issue, i) => <Text key={i} style={{ color: colors.error }}>{issue}</Text>)}
      {!book.issues.length && <Text style={{ color: colors.textSecondary }}>Imported postings passed the structural and balance checks. This does not establish that the books are complete or correctly categorized.</Text>}
      <Text style={{ color: colors.textSecondary }}>Start and end date (YYYY-MM-DD)</Text>
      <TextInput value={from} onChangeText={v => { setFrom(v); clear(); }} editable={!disabled} accessibilityLabel="Report start date" style={[styles.input, { color: colors.text, borderColor: colors.border }]} maxLength={10} />
      <TextInput value={through} onChangeText={v => { setThrough(v); clear(); }} editable={!disabled} accessibilityLabel="Report end date" style={[styles.input, { color: colors.text, borderColor: colors.border }]} maxLength={10} />
      <Select label="Register account (optional)" value={accountId} disabled={disabled} options={[{ id: '', label: 'All accounts: report only' }, ...book.accounts.filter(a => a.type !== 'ROOT').map(a => ({ id: a.id, label: accountPath(a, byId), hint: a.type }))]} onChange={id => { setAccountId(id); clear(); }} testID="gnucash-register-account" />
      <Button title="Calculate reports" disabled={disabled} onPress={calculate} testID="gnucash-report" />
      {report && <LedgerReview company={company} from={from} through={through} report={report} register={register} account={byId.get(accountId)} limit={limit} more={() => setLimit(n => n + 40)} disabled={disabled} onBusy={onBusy} />}
      <Button title="Close book" variant="outline" disabled={disabled} onPress={() => { setBook(null); clear(); }} />
    </>}
  </View>;
}
const styles = StyleSheet.create({ panel: { gap: 8, paddingVertical: 8 }, input: { borderWidth: 1, borderRadius: 8, padding: 8 } });

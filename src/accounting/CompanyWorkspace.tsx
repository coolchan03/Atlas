import { logIgnored } from '../utils/logIgnored';
import React, { useEffect, useRef, useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTheme } from '../theme';
import { Button } from '../components/Button';
import { Select } from '../components/Select';
import { accountingAvailable } from './vault';
import { addCompany, addLedgerAccount, loadAccounting, useAccounting, type LedgerAccount } from './workspace';
import { BookPanel } from './BookPanel';
import { navigationRef } from '../utils/navigationRef';

interface Props { fields: Record<string, string>; setField: (id: string, value: string) => void; busy: boolean; onBusy?: (busy: boolean) => void }
export function CompanyWorkspace({ fields, setField, busy, onBusy }: Props) {
  const { colors } = useTheme();
  const state = useAccounting();
  const [companyName, setCompanyName] = useState('');
  const [accountName, setAccountName] = useState('');
  const [type, setType] = useState<LedgerAccount['type']>('BANK');
  const [currency, setCurrency] = useState('USD');
  const [working, setWorking] = useState(false);
  const workingRef = useRef(false);
  const changeWorking = (value: boolean) => { workingRef.current = value; setWorking(value); onBusy?.(value); };
  const [open, setOpen] = useState(false);
  const supported = accountingAvailable();
  useEffect(() => { if (supported && open) loadAccounting().catch(logIgnored('loadAccounting()')); }, [supported, open]);
  const company = state.companies.find(c => c.id === fields.companyId);
  const disabled = working || busy;
  const work = async (fn: () => Promise<void>) => {
    if (busy || workingRef.current) return;
    changeWorking(true);
    try { await fn(); }
    catch (e) { Alert.alert('Accounting workspace', (e as Error).message); }
    finally { changeWorking(false); }
  };
  if (!supported) return <Text style={{ color: colors.textSecondary }}>Company workspaces and GnuCash import require the Android device encryption bridge. The ordinary statement helper is still available.</Text>;
  return <View style={styles.panel}>
    <Button title={open ? 'Hide company workspace' : 'Companies, accounts and GnuCash books'} variant="outline" disabled={disabled} onPress={() => setOpen(v => !v)} testID="accounting-workspace" />
    {!!fields.companyId && <Text style={{ color: colors.text }}>Selected company: {company?.name ?? 'Not loaded'} · {company?.accounts.find(a => a.id === fields.accountId)?.name ?? 'Choose an account'}</Text>}
    {open && <>
      <Text style={{ color: colors.textSecondary }}>Company books and rules are encrypted on this device. Select the company and account before processing a statement. Scoped AI categorization uses local inference. Saved statement history is encrypted on supported Android devices. Explicitly exported files are ordinary files.</Text>
      {state.status === 'failed' && <><Text style={{ color: colors.error }}>{state.error}</Text><Button title="Retry opening workspace" onPress={() => loadAccounting().catch(logIgnored('loadAccounting()'))} /></>}
      {state.status === 'loading' && <Text style={{ color: colors.textSecondary }}>Opening company storage...</Text>}
      {state.status === 'ready' && <>
        <Select label="Company" value={fields.companyId ?? ''} disabled={disabled} options={[{ id: '', label: 'Unassigned (legacy statement mode)' }, ...state.companies.map(c => ({ id: c.id, label: c.name }))]} onChange={id => { setField('companyId', id); setField('accountId', ''); }} testID="accounting-company" />
        <TextInput value={companyName} onChangeText={setCompanyName} maxLength={100} placeholder="New company name" placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
        <Button title="Create company" variant="outline" disabled={disabled || !companyName.trim()} onPress={() => work(async () => { const id = await addCompany(companyName); setField('companyId', id); setField('accountId', ''); setCompanyName(''); }).catch(logIgnored('work(async () => { const id = await addC'))} />
        {company && <>
          <Select label="Statement account" value={fields.accountId} disabled={disabled} options={company.accounts.map(a => ({ id: a.id, label: a.name, hint: `${a.type} · ${a.commodity.replace('CURRENCY:', '')}` }))} onChange={id => setField('accountId', id)} testID="accounting-account" />
          <TextInput value={accountName} onChangeText={setAccountName} maxLength={150} placeholder="New bank, cash or credit account" placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
          <Select label="Account type" value={type} disabled={disabled} options={[{ id: 'BANK', label: 'Bank' }, { id: 'CASH', label: 'Cash' }, { id: 'CREDIT', label: 'Credit card' }]} onChange={id => setType(id as LedgerAccount['type'])} />
          <TextInput value={currency} onChangeText={setCurrency} maxLength={3} autoCapitalize="characters" accessibilityLabel="Account currency" style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
          <Button title="Import statement file" variant="outline" disabled={disabled || !fields.accountId} onPress={() => navigationRef.navigate('AccountingImport', { companyId: company.id, accountId: fields.accountId })} testID="accounting-open-import" />
          <Button title="Add account" variant="outline" disabled={disabled || !accountName.trim()} onPress={() => work(async () => { const id = await addLedgerAccount(company.id, { name: accountName, type, commodity: currency }); setField('accountId', id); setAccountName(''); }).catch(logIgnored('work(async () => { const id = await addL'))} />
          <Text style={{ color: colors.textSecondary }}>Statement year for dates without a year</Text>
          <TextInput value={fields.year ?? String(new Date().getFullYear())} onChangeText={v => setField('year', v)} maxLength={4} keyboardType="number-pad" accessibilityLabel="Statement year" style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
          <BookPanel key={company.id} company={company} disabled={disabled} onBusy={changeWorking} />
        </>}
      </>}
    </>}
  </View>;
}
const styles = StyleSheet.create({ panel: { gap: 8, paddingVertical: 8 }, input: { borderWidth: 1, borderRadius: 8, padding: 8 } });

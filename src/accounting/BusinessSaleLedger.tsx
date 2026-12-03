import React, { useState } from 'react';
import { Alert, Text } from 'react-native';
import { Button } from '../components/Button';
import { Select } from '../components/Select';
import type { LedgerBook } from './book';
import { accountPath } from './book';
import { saleJournal } from './bookInvestmentSale';
import { journalAccounts, type JournalInput } from './bookJournalPlan';
import type { Realized } from './bookLots';
import { useTheme } from '../theme';

/** A sale recorded in the lots, waiting for its cash and gain to be posted to the ledger. */
export interface Sold { rows: Realized[]; gain: string; basis: string; proceeds: string; date: string; security: string }

interface Props { book: LedgerBook; disabled: boolean; sold: Sold; onQueue: (input: JournalInput) => Promise<boolean>; onPosted: () => void }

/** Chooses the bank, cost and gain accounts for one sale and queues its balanced journal. */
export function BusinessSaleLedger({ book, disabled, sold, onQueue, onPosted }: Props) {
  const { colors } = useTheme();
  const [currency, setCurrency] = useState('');
  const [bankId, setBankId] = useState('');
  const [costId, setCostId] = useState('');
  const [gainId, setGainId] = useState('');
  const byId = new Map(book.accounts.map(a => [a.id, a]));
  const currencies = [...new Set(book.accounts.map(a => a.commodity).filter(c => /^CURRENCY:/.test(c)))].sort();
  const accountChoices = [{ id: '', label: 'Choose account' }, ...(currency ? journalAccounts(book, currency) : []).map(a => ({ id: a.id, label: accountPath(a, byId) }))];
  const post = async () => {
    try {
      const journal = saleJournal({ date: sold.date, currency, security: sold.security, proceeds: sold.proceeds, basis: sold.basis, bankAccountId: bankId, costAccountId: costId, gainAccountId: gainId });
      if (await onQueue(journal)) onPosted();
    } catch (e) { Alert.alert('Sale', e instanceof Error ? e.message : 'The sale could not be posted.'); }
  };
  return <>
    <Text style={{ color: colors.text }} testID="business-realized-gain">Realized gain {sold.gain}.</Text>
    <Select label="Ledger currency" testID="sale-currency" value={currency} disabled={disabled} options={[{ id: '', label: 'Choose currency' }, ...currencies.map(c => ({ id: c, label: c.replace('CURRENCY:', '') }))]} onChange={c => { setCurrency(c); setBankId(''); setCostId(''); setGainId(''); }} />
    <Select label="Bank that receives the proceeds" testID="sale-bank" value={bankId} disabled={disabled || !currency} options={accountChoices} onChange={setBankId} />
    <Select label="Cost account (investments at cost)" testID="sale-cost" value={costId} disabled={disabled || !currency} options={accountChoices} onChange={setCostId} />
    <Select label="Realized gain account" testID="sale-gain" value={gainId} disabled={disabled || !currency} options={accountChoices} onChange={setGainId} />
    <Button title="Post sale to ledger" variant="outline" disabled={disabled || !bankId || !costId || !gainId} onPress={() => { post(); }} testID="business-post-sale" />
  </>;
}

import React from 'react';
import { Text } from 'react-native';
import { Select } from '../components/Select';
import { accountPath, type LedgerBook } from './book';
import { journalAccounts } from './bookJournalPlan';
import { useTheme } from '../theme';

/** The currency and the three accounts a sale posts to. Empty until the person chooses them. */
export interface LedgerChoice { currency: string; bankId: string; costId: string; gainId: string }
export const NO_LEDGER_CHOICE: LedgerChoice = { currency: '', bankId: '', costId: '', gainId: '' };

interface Props { book: LedgerBook; disabled: boolean; value: LedgerChoice; onChange: (next: LedgerChoice) => void }

/** Chooses where a sale posts: the bank for the proceeds, the cost account for the basis, and the gain account for the difference. */
export function BusinessSaleLedger({ book, disabled, value, onChange }: Props) {
  const { colors } = useTheme();
  const byId = new Map(book.accounts.map(a => [a.id, a]));
  const currencies = [...new Set(book.accounts.map(a => a.commodity).filter(c => /^CURRENCY:/.test(c)))].sort();
  const accountChoices = [{ id: '', label: 'Choose account' }, ...(value.currency ? journalAccounts(book, value.currency) : []).map(a => ({ id: a.id, label: accountPath(a, byId) }))];
  return <>
    <Text style={{ color: colors.textSecondary }}>Where the sale posts in the ledger</Text>
    <Select label="Ledger currency" testID="sale-currency" value={value.currency} disabled={disabled} options={[{ id: '', label: 'Choose currency' }, ...currencies.map(c => ({ id: c, label: c.replace('CURRENCY:', '') }))]} onChange={c => onChange({ ...NO_LEDGER_CHOICE, currency: c })} />
    <Select label="Bank that receives the proceeds" testID="sale-bank" value={value.bankId} disabled={disabled || !value.currency} options={accountChoices} onChange={bankId => onChange({ ...value, bankId })} />
    <Select label="Cost account (investments at cost)" testID="sale-cost" value={value.costId} disabled={disabled || !value.currency} options={accountChoices} onChange={costId => onChange({ ...value, costId })} />
    <Select label="Realized gain account" testID="sale-gain" value={value.gainId} disabled={disabled || !value.currency} options={accountChoices} onChange={gainId => onChange({ ...value, gainId })} />
  </>;
}

import React, { useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button } from '../components/Button';
import { Select } from '../components/Select';
import { useTheme } from '../theme';
import { disposeUnits, exactValue, openLot, portfolioValue, type Lot, type Realized } from './bookLots';
import { sign } from './rational';
import type { BusinessData } from './businessData';
import { updateBusinessData } from './businessStore';
import type { LedgerBook } from './book';
import { accountPath } from './book';
import { journalAccounts, type JournalInput } from './bookJournalPlan';
import { saleJournal } from './bookInvestmentSale';

/**
 * Investment lots, sales and valuation. Atlas records lots and realized gain; the cash and gain journal for a sale
 * is posted through the journal entry form, so the ledger still sees every movement as an ordinary balanced entry.
 */
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const SECURITY = /^[A-Za-z0-9:_-]{1,64}$/;
const newLotId = (security: string) => `${security}-${Date.now().toString(36)}`;
const today = () => new Date().toISOString().slice(0, 10);

interface Props { companyId: string; book: LedgerBook; data: BusinessData; disabled: boolean; onQueue: (input: JournalInput) => Promise<boolean> }
interface Sold { rows: Realized[]; gain: string; basis: string; proceeds: string; date: string; security: string; currency: string }
export function BusinessInvestmentsPanel({ companyId, book, data, disabled, onQueue }: Props) {
  const { colors } = useTheme();
  const [security, setSecurity] = useState('');
  const [acquired, setAcquired] = useState(today);
  const [units, setUnits] = useState('');
  const [cost, setCost] = useState('');
  const [sellSecurity, setSellSecurity] = useState('');
  const [sellDate, setSellDate] = useState(today);
  const [sellUnits, setSellUnits] = useState('');
  const [proceeds, setProceeds] = useState('');
  const [pickedLots, setPickedLots] = useState<string[]>([]);
  const [realized, setRealized] = useState<Sold | null>(null);
  const [currency, setCurrency] = useState('');
  const [bankId, setBankId] = useState('');
  const [costId, setCostId] = useState('');
  const [gainId, setGainId] = useState('');
  const [priceSecurity, setPriceSecurity] = useState('');
  const [priceDate, setPriceDate] = useState(today);
  const [price, setPrice] = useState('');
  const style = [styles.input, { color: colors.text, borderColor: colors.border }];
  const holdings = Object.keys(data.lots).sort();
  const sell = sellSecurity && data.lots[sellSecurity] ? sellSecurity : holdings[0] ?? '';
  const sellLots = (data.lots[sell] ?? []).filter(l => exactlyHeld(l));
  const togglePick = (id: string) => setPickedLots(old => old.includes(id) ? old.filter(x => x !== id) : [...old, id]);

  const fail = (e: unknown) => Alert.alert('Investments', e instanceof Error ? e.message : 'The change could not be saved.');
  const addLot = async () => {
    try {
      if (!SECURITY.test(security.trim()) || !ISO.test(acquired)) throw new Error('Enter a security identifier and an acquisition date.');
      const lot = { id: newLotId(security.trim()), acquired, units: units.trim(), cost: cost.trim() };
      await updateBusinessData(companyId, current => {
        const held = current.lots[security.trim()] ?? [];
        return { ...current, lots: { ...current.lots, [security.trim()]: openLot(held, lot) } };
      });
      setUnits(''); setCost('');
    } catch (e) { fail(e); }
  };
  const sellUnitsNow = async () => {
    try {
      let result: ReturnType<typeof disposeUnits> | undefined;
      await updateBusinessData(companyId, current => {
        result = disposeUnits(current.lots[sell] ?? [], { date: sellDate, units: sellUnits.trim(), proceeds: proceeds.trim(), lotIds: pickedLots });
        return { ...current, lots: { ...current.lots, [sell]: result.lots } };
      });
      if (result) setRealized({ rows: result.realized, gain: result.gain, basis: result.basis, proceeds: proceeds.trim(), date: sellDate, security: sell, currency });
      setSellUnits(''); setProceeds(''); setPickedLots([]);
    } catch (e) { fail(e); }
  };
  const addPrice = async () => {
    try {
      if (!SECURITY.test(priceSecurity.trim()) || !ISO.test(priceDate)) throw new Error('Enter a security identifier and a price date.');
      await updateBusinessData(companyId, current => ({ ...current, prices: { ...current.prices, [priceSecurity.trim()]: [...(current.prices[priceSecurity.trim()] ?? []), { date: priceDate, price: price.trim() }] } }));
      setPrice('');
    } catch (e) { fail(e); }
  };
  const postSale = async () => {
    if (!realized) return;
    try {
      const journal = saleJournal({ date: realized.date, currency: realized.currency, security: realized.security, proceeds: realized.proceeds, basis: realized.basis, bankAccountId: bankId, costAccountId: costId, gainAccountId: gainId });
      if (await onQueue(journal)) { setRealized(null); setBankId(''); setCostId(''); setGainId(''); }
    } catch (e) { fail(e); }
  };
  const ledgerAccounts = currency ? journalAccounts(book, currency) : [];
  const byId = new Map(book.accounts.map(a => [a.id, a]));
  const currencies = [...new Set(book.accounts.map(a => a.commodity).filter(c => /^CURRENCY:/.test(c)))].sort();
  const accountChoices = [{ id: '', label: 'Choose account' }, ...ledgerAccounts.map(a => ({ id: a.id, label: accountPath(a, byId) }))];
  const valuation = valuationRows(data, today());

  return <View style={styles.section} testID="business-investments">
    <Text style={{ color: colors.text }}>Lots</Text>
    <TextInput value={security} onChangeText={setSecurity} accessibilityLabel="Security identifier" placeholder="Security, e.g. FUND:ABC" placeholderTextColor={colors.textMuted} maxLength={64} editable={!disabled} style={style} />
    <TextInput value={acquired} onChangeText={setAcquired} accessibilityLabel="Acquisition date" placeholder="Acquired YYYY-MM-DD" placeholderTextColor={colors.textMuted} maxLength={10} editable={!disabled} style={style} />
    <TextInput value={units} onChangeText={setUnits} accessibilityLabel="Units bought" placeholder="Units, e.g. 10" placeholderTextColor={colors.textMuted} maxLength={32} editable={!disabled} style={style} />
    <TextInput value={cost} onChangeText={setCost} accessibilityLabel="Total cost" placeholder="Total cost paid, e.g. 1000.00" placeholderTextColor={colors.textMuted} maxLength={32} editable={!disabled} style={style} />
    <Button title="Record purchase lot" variant="outline" disabled={disabled || !security.trim() || !units.trim() || !cost.trim()} onPress={() => { addLot(); }} testID="business-add-lot" />

    <Text style={{ color: colors.text }}>Sell units (first in, first out)</Text>
    <Select label="Security" value={sell} disabled={disabled || !holdings.length} options={[{ id: '', label: 'Choose security' }, ...holdings.map(h => ({ id: h, label: h }))]} onChange={v => { setSellSecurity(v); setPickedLots([]); }} />
    <Text style={{ color: colors.textMuted }}>{pickedLots.length ? `Selling ${pickedLots.length} chosen lot(s), in the order picked.` : 'No lots chosen: the earliest lots are sold first.'}</Text>
    {sellLots.map(l => <Button key={l.id} title={`${l.id} · ${l.units} units · acquired ${l.acquired}`} variant={pickedLots.includes(l.id) ? 'primary' : 'outline'} disabled={disabled} onPress={() => togglePick(l.id)} testID={`lot-pick-${l.id}`} />)}
    <TextInput value={sellDate} onChangeText={setSellDate} accessibilityLabel="Sale date" placeholder="Sold YYYY-MM-DD" placeholderTextColor={colors.textMuted} maxLength={10} editable={!disabled} style={style} />
    <TextInput value={sellUnits} onChangeText={setSellUnits} accessibilityLabel="Units sold" placeholder="Units sold" placeholderTextColor={colors.textMuted} maxLength={32} editable={!disabled} style={style} />
    <TextInput value={proceeds} onChangeText={setProceeds} accessibilityLabel="Sale proceeds" placeholder="Proceeds, e.g. 1500.00" placeholderTextColor={colors.textMuted} maxLength={32} editable={!disabled} style={style} />
    <Button title="Record sale" variant="outline" disabled={disabled || !sell || !sellUnits.trim() || !proceeds.trim() || !ISO.test(sellDate)} onPress={() => { sellUnitsNow(); }} testID="business-sell" />
    {realized && <>
      {realized.rows.map(r => <Text key={`${r.lotId}-${r.units}`} style={{ color: colors.textSecondary }}>{r.units} units from {r.lotId} · basis {r.basis} · proceeds {r.proceeds} · gain {r.gain}</Text>)}
      <Text style={{ color: colors.text }} testID="business-realized-gain">Realized gain {realized.gain}.</Text>
      <Select label="Ledger currency" testID="sale-currency" value={currency} disabled={disabled} options={[{ id: '', label: 'Choose currency' }, ...currencies.map(c => ({ id: c, label: c.replace('CURRENCY:', '') }))]} onChange={c => { setCurrency(c); setBankId(''); setCostId(''); setGainId(''); }} />
      <Select label="Bank that receives the proceeds" testID="sale-bank" value={bankId} disabled={disabled || !currency} options={accountChoices} onChange={setBankId} />
      <Select label="Cost account (investments at cost)" testID="sale-cost" value={costId} disabled={disabled || !currency} options={accountChoices} onChange={setCostId} />
      <Select label="Realized gain account" testID="sale-gain" value={gainId} disabled={disabled || !currency} options={accountChoices} onChange={setGainId} />
      <Button title="Post sale to ledger" variant="outline" disabled={disabled || !bankId || !costId || !gainId} onPress={() => { postSale(); }} testID="business-post-sale" />
    </>}

    <Text style={{ color: colors.text }}>Prices</Text>
    <TextInput value={priceSecurity} onChangeText={setPriceSecurity} accessibilityLabel="Price security" placeholder="Security" placeholderTextColor={colors.textMuted} maxLength={64} editable={!disabled} style={style} />
    <TextInput value={priceDate} onChangeText={setPriceDate} accessibilityLabel="Price date" placeholder="Date YYYY-MM-DD" placeholderTextColor={colors.textMuted} maxLength={10} editable={!disabled} style={style} />
    <TextInput value={price} onChangeText={setPrice} accessibilityLabel="Price per unit" placeholder="Price per unit, e.g. 120.50" placeholderTextColor={colors.textMuted} maxLength={32} editable={!disabled} style={style} />
    <Button title="Record price" variant="outline" disabled={disabled || !priceSecurity.trim() || !price.trim()} onPress={() => { addPrice(); }} />

    <Text style={{ color: colors.text }}>Valuation at {today()}</Text>
    {valuation.error && <Text style={{ color: colors.error }}>{valuation.error}</Text>}
    {valuation.rows.map(v => <Text key={v.security} style={{ color: colors.text }} testID={`valuation-${v.security}`}>{v.security} · {v.units} units · price {v.price} · value {v.marketValue} · cost {v.cost} · unrealized {v.unrealized}</Text>)}
  </View>;
}

/** Each security is valued on its own, so a missing quote for one security does not hide the others. */
function valuationRows(data: BusinessData, asOf: string): { rows: ReturnType<typeof portfolioValue>; error: string } {
  const rows: ReturnType<typeof portfolioValue> = [];
  const errors: string[] = [];
  for (const security of Object.keys(data.lots)) {
    try { rows.push(...portfolioValue({ [security]: data.lots[security] as Lot[] }, data.prices, asOf)); }
    catch (e) { errors.push(`${security}: ${(e as Error).message}`); }
  }
  return { rows, error: errors.join(' ') };
}

/** A lot with units left to sell; closed lots are not offered. */
const exactlyHeld = (l: Lot) => sign(exactValue(l.units)) > 0;

const styles = StyleSheet.create({ section: { gap: 8, paddingVertical: 8 }, input: { borderWidth: 1, borderRadius: 8, padding: 8 } });

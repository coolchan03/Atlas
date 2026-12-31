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
import type { JournalInput } from './bookJournalPlan';
import { BusinessSaleLedger, NO_LEDGER_CHOICE, type LedgerChoice } from './BusinessSaleLedger';
import { saleJournal } from './bookInvestmentSale';
import { localDay } from '../utils/localDay';

/**
 * Investment lots, sales and valuation. Atlas records the lots and realized gain; the sale's cash side is posted to the ledger
 * as one balanced journal (BusinessSaleLedger), so the ledger still sees every movement as an ordinary entry.
 */
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const SECURITY = /^[A-Za-z0-9:_-]{1,64}$/;
const newLotId = (security: string) => `${security}-${Date.now().toString(36)}`;
const today = () => localDay();

interface Props { companyId: string; book: LedgerBook; data: BusinessData; disabled: boolean; onQueue: (input: JournalInput) => Promise<boolean> }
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
  const [realized, setRealized] = useState<{ rows: Realized[]; gain: string } | null>(null);
  const [ledger, setLedger] = useState<LedgerChoice>(NO_LEDGER_CHOICE);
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
      const sale = disposeUnits(data.lots[sell] ?? [], { date: sellDate, units: sellUnits.trim(), proceeds: proceeds.trim(), lotIds: pickedLots });
      const journal = saleJournal({ date: sellDate, currency: ledger.currency, security: sell, proceeds: proceeds.trim(), basis: sale.basis, bankAccountId: ledger.bankId, costAccountId: ledger.costId, gainAccountId: ledger.gainId });
      // The ledger entry is queued first. The holdings move only after it is queued, so a refused entry leaves them unchanged.
      if (!(await onQueue(journal))) return;
      try {
        await updateBusinessData(companyId, current => {
          const again = disposeUnits(current.lots[sell] ?? [], { date: sellDate, units: sellUnits.trim(), proceeds: proceeds.trim(), lotIds: pickedLots });
          if (again.basis !== sale.basis) throw new Error('The holdings changed while the sale was queued, so the basis no longer matches. Check the sale and record it again.');
          return { ...current, lots: { ...current.lots, [sell]: again.lots } };
        });
      } catch (e) {
        throw new Error(`The sale is queued in the ledger, but the holdings were not updated: ${e instanceof Error ? e.message : 'unknown error'}`);
      }
      setRealized({ rows: sale.realized, gain: sale.gain });
      setSellUnits(''); setProceeds(''); setPickedLots([]); setLedger(NO_LEDGER_CHOICE);
    } catch (e) { fail(e); }
  };
  const addPrice = async () => {
    try {
      if (!SECURITY.test(priceSecurity.trim()) || !ISO.test(priceDate)) throw new Error('Enter a security identifier and a price date.');
      await updateBusinessData(companyId, current => ({ ...current, prices: { ...current.prices, [priceSecurity.trim()]: [...(current.prices[priceSecurity.trim()] ?? []), { date: priceDate, price: price.trim() }] } }));
      setPrice('');
    } catch (e) { fail(e); }
  };
  const valuation = valuationRows(data, today());

  return <View style={styles.section} testID="business-investments">
    <Text style={{ color: colors.text }}>Lots</Text>
    <TextInput value={security} onChangeText={setSecurity} accessibilityLabel="Security identifier" placeholder="Security, e.g. FUND:ABC" placeholderTextColor={colors.textMuted} maxLength={64} editable={!disabled} style={style} />
    <TextInput value={acquired} onChangeText={setAcquired} accessibilityLabel="Acquisition date" placeholder="Acquired YYYY-MM-DD" placeholderTextColor={colors.textMuted} maxLength={10} editable={!disabled} style={style} />
    <TextInput value={units} onChangeText={setUnits} accessibilityLabel="Units bought" placeholder="Units, e.g. 10" placeholderTextColor={colors.textMuted} maxLength={32} editable={!disabled} style={style} />
    <TextInput keyboardType="decimal-pad" value={cost} onChangeText={setCost} accessibilityLabel="Total cost" placeholder="Total cost paid, e.g. 1000.00" placeholderTextColor={colors.textMuted} maxLength={32} editable={!disabled} style={style} />
    <Button title="Record purchase lot" variant="outline" disabled={disabled || !security.trim() || !units.trim() || !cost.trim()} onPress={() => { addLot(); }} testID="business-add-lot" />

    <Text style={{ color: colors.text }}>Sell units (first in, first out)</Text>
    <Select label="Security" value={sell} disabled={disabled || !holdings.length} options={[{ id: '', label: 'Choose security' }, ...holdings.map(h => ({ id: h, label: h }))]} onChange={v => { setSellSecurity(v); setPickedLots([]); }} />
    <Text style={{ color: colors.textMuted }}>{pickedLots.length ? `Selling ${pickedLots.length} chosen lot(s), in the order picked.` : 'No lots chosen: the earliest lots are sold first.'}</Text>
    {sellLots.map(l => <Button key={l.id} title={`${l.id} · ${l.units} units · acquired ${l.acquired}`} variant={pickedLots.includes(l.id) ? 'primary' : 'outline'} disabled={disabled} onPress={() => togglePick(l.id)} testID={`lot-pick-${l.id}`} />)}
    <TextInput value={sellDate} onChangeText={setSellDate} accessibilityLabel="Sale date" placeholder="Sold YYYY-MM-DD" placeholderTextColor={colors.textMuted} maxLength={10} editable={!disabled} style={style} />
    <TextInput value={sellUnits} onChangeText={setSellUnits} accessibilityLabel="Units sold" placeholder="Units sold" placeholderTextColor={colors.textMuted} maxLength={32} editable={!disabled} style={style} />
    <TextInput value={proceeds} onChangeText={setProceeds} accessibilityLabel="Sale proceeds" placeholder="Proceeds, e.g. 1500.00" placeholderTextColor={colors.textMuted} maxLength={32} editable={!disabled} style={style} />
    <BusinessSaleLedger book={book} disabled={disabled} value={ledger} onChange={setLedger} />
    <Button title="Record sale" variant="outline" disabled={disabled || !sell || !sellUnits.trim() || !proceeds.trim() || !ISO.test(sellDate) || !ledgerReady(ledger)} onPress={() => { sellUnitsNow(); }} testID="business-sell" />
    {realized && <>
      {realized.rows.map(r => <Text key={`${r.lotId}-${r.units}`} style={{ color: colors.textSecondary }}>{r.units} units from {r.lotId} · basis {r.basis} · proceeds {r.proceeds} · gain {r.gain}</Text>)}
      <Text style={{ color: colors.text }} testID="business-realized-gain">Realized gain {realized.gain}. Queued in the ledger with the holdings updated.</Text>
    </>}

    <Text style={{ color: colors.text }}>Prices</Text>
    <TextInput value={priceSecurity} onChangeText={setPriceSecurity} accessibilityLabel="Price security" placeholder="Security" placeholderTextColor={colors.textMuted} maxLength={64} editable={!disabled} style={style} />
    <TextInput value={priceDate} onChangeText={setPriceDate} accessibilityLabel="Price date" placeholder="Date YYYY-MM-DD" placeholderTextColor={colors.textMuted} maxLength={10} editable={!disabled} style={style} />
    <TextInput keyboardType="decimal-pad" value={price} onChangeText={setPrice} accessibilityLabel="Price per unit" placeholder="Price per unit, e.g. 120.50" placeholderTextColor={colors.textMuted} maxLength={32} editable={!disabled} style={style} />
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

/** A sale can post only once its currency and all three accounts are chosen. */
const ledgerReady = (l: LedgerChoice) => !!(l.currency && l.bankId && l.costId && l.gainId);
/** A lot with units left to sell; closed lots are not offered. */
const exactlyHeld = (l: Lot) => sign(exactValue(l.units)) > 0;

const styles = StyleSheet.create({ section: { gap: 8, paddingVertical: 8 }, input: { borderWidth: 1, borderRadius: 8, padding: 8 } });

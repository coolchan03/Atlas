import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '../components/Button';
import { useTheme } from '../theme';
import type { JournalInput } from './bookJournalPlan';
import type { LedgerBook } from './book';
import { BusinessInvestmentsPanel } from './BusinessInvestmentsPanel';
import { BusinessPlanningPanel } from './BusinessPlanningPanel';
import { BusinessReceivablesPanel } from './BusinessReceivablesPanel';
import { BusinessReportsPanel } from './BusinessReportsPanel';
import { loadBusinessData, useBusinessData } from './businessStore';
import { ErrorState } from '../components/ErrorState';

/** Business features for one company: customers and vendors, planning, investments and reports. */
type Section = 'documents' | 'planning' | 'investments' | 'reports';
const SECTIONS: { id: Section; label: string }[] = [
  { id: 'documents', label: 'Customers and vendors' },
  { id: 'planning', label: 'Tax tables and budgets' },
  { id: 'investments', label: 'Investments' },
  { id: 'reports', label: 'Income and currency reports' },
];

interface Props { companyId: string; book: LedgerBook; disabled: boolean; onQueue: (input: JournalInput) => Promise<boolean> }
export function BusinessPanel({ companyId, book, disabled, onQueue }: Props) {
  const { colors } = useTheme();
  const data = useBusinessData(companyId);
  const [section, setSection] = useState<Section | ''>('');
  const [error, setError] = useState('');
  useEffect(() => {
    loadBusinessData(companyId).then(() => setError(''), (e: Error) => setError(e.message));
  }, [companyId]);
  return <View style={styles.panel} testID="business-panel">
    <Text style={{ color: colors.text }}>Business</Text>
    <Text style={{ color: colors.textSecondary }}>Documents post as ordinary journals through the reviewed copy. Tax tables, budgets, lots and rates are kept in encrypted storage beside this company. Nothing here changes the original GnuCash file.</Text>
    {error && <ErrorState message={`Business data could not be opened: ${error}`} />}
    {SECTIONS.map(s => <Button key={s.id} title={section === s.id ? `Hide ${s.label.toLowerCase()}` : s.label} variant="outline" disabled={disabled} onPress={() => setSection(section === s.id ? '' : s.id)} testID={`business-section-${s.id}`} />)}
    {section === 'documents' && <BusinessReceivablesPanel book={book} taxTables={data.taxTables} disabled={disabled} onQueue={onQueue} />}
    {section === 'planning' && <BusinessPlanningPanel companyId={companyId} book={book} data={data} disabled={disabled} />}
    {section === 'investments' && <BusinessInvestmentsPanel companyId={companyId} book={book} data={data} disabled={disabled} onQueue={onQueue} />}
    {section === 'reports' && <BusinessReportsPanel companyId={companyId} book={book} data={data} disabled={disabled} />}
  </View>;
}

const styles = StyleSheet.create({ panel: { gap: 8, paddingVertical: 8 } });

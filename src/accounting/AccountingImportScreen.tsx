import React, { useEffect, useMemo, useState } from 'react';
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import RNFS from 'react-native-fs';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useThemedStyles } from '../theme/useThemedStyles';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ScreenHeader } from '../components/ScreenHeader';
import { Button } from '../components/Button';
import { pickFiles } from '../learning/documents';
import { logIgnored } from '../utils/logIgnored';
import type { BankLine, CategoryRule } from './bankImport';
import { answerReview, categorize, vendorKey } from './bankImport';
import type { BookAccount, LedgerBook } from './book';
import { companyBook, scopeFor, rememberRules, type AccountingScope } from './workspace';
import { ledgerEntriesFor, parseStatement, formatCents } from './bankStatement';
import type { LedgerEntry } from './bankReconcile';
import { BankReconcileView } from './BankReconcileView';
import { CashRangeCard } from './CashRangeCard';
import { forecastFromBook } from './cashInputs';
import { ErrorState } from '../components/ErrorState';
import { localDay } from '../utils/localDay';

export interface AccountingImportParams { companyId: string; accountId: string }

const EMPTY_BOOK = { accounts: [], transactions: [] } as unknown as LedgerBook;

const todayIso = (): string => localDay();

/** Imports a bank statement file for one account. Known vendors are categorized by rule; the rest wait in a review queue. */
export const AccountingImportScreen: React.FC<{ route: { params: AccountingImportParams } }> = ({ route }) => {
  const { companyId, accountId } = route.params;
  const styles = useThemedStyles(createStyles);
  const [scope, setScope] = useState<AccountingScope | null>(null);
  const [rules, setRules] = useState<CategoryRule[]>([]);
  const [lines, setLines] = useState<BankLine[]>([]);
  const [fileName, setFileName] = useState('');
  const [accounts, setAccounts] = useState<BookAccount[]>([]);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [book, setBook] = useState<LedgerBook | null>(null);
  const [showRecon, setShowRecon] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    try {
      const found = scopeFor(companyId, accountId);
      setScope(found.scope);
      setRules(Object.entries(found.rules).map(([vendor, id]) => ({ vendor, accountId: id })));
    } catch (e) {
      setError(String((e as Error)?.message || e));
    }
    companyBook(companyId)
      .then((loaded) => { if (live) { setBook(loaded); setAccounts(loaded.accounts); setLedger(ledgerEntriesFor(loaded, accountId)); } })
      .catch((e) => { if (live) setError(String((e as Error)?.message || e)); });
    return () => { live = false; };
  }, [companyId, accountId]);

  const split = useMemo(() => categorize(lines, rules), [lines, rules]);
  const balance = useMemo(() => ledger.reduce((sum, e) => sum + e.amount, 0), [ledger]);
  const forecast = useMemo(
    () => forecastFromBook(book ?? EMPTY_BOOK, { asOf: todayIso(), openingCash: balance, weeks: 4, lateDays: 7, costSpread: 0.1 }),
    [book, balance],
  );

  const importFile = async () => {
    setError(null);
    const picked = await pickFiles();
    const file = picked?.[0];
    if (!file) return;
    try {
      setLines(parseStatement(file.name, await RNFS.readFile(file.path, 'utf8')));
      setFileName(file.name);
    } catch (e) {
      setError(String((e as Error)?.message || e));
    }
  };

  const answer = async (line: BankLine, target: string) => {
    if (!scope) return;
    setError(null);
    try {
      await rememberRules(scope, { [vendorKey(line.description)]: target });
      setRules(answerReview(rules, line, target));
    } catch (e) {
      setError(String((e as Error)?.message || e));
    }
  };

  return (
    <SafeAreaView style={styles.fill} edges={['top']}>
      <ScreenHeader title={scope ? `Import: ${scope.accountName}` : 'Import'} />
      <ScrollView contentContainerStyle={styles.content} testID="accounting-import">
        <Text style={styles.meta}>CSV, OFX, QFX or QIF from your bank. The file is read on this device only.</Text>
        <Button title="Choose statement file" onPress={() => importFile().catch(logIgnored('import statement'))} testID="import-pick" />
        {!!error && <ErrorState message={String(error)} testID="import-error" />}
        {lines.length > 0 && (
          <Text style={styles.body} testID="import-summary">{`${fileName}: ${split.categorized.length} categorized, ${split.review.length} to review`}</Text>
        )}
        {split.review.length > 0 && <Text style={styles.title}>Review queue</Text>}
        {split.review.map((line) => (
          <View key={line.id} style={styles.card} testID={`review-line-${line.id}`}>
            <Text style={styles.body}>{`${line.date}  ${line.description}  ${formatCents(line.amount)}`}</Text>
            <Text style={styles.meta}>Pick the account. Future lines from this vendor follow the same choice.</Text>
            <View style={styles.chips}>
              {accounts.map((a) => (
                <TouchableOpacity key={a.id} onPress={() => answer(line, a.id).catch(logIgnored('answer review'))} style={styles.chip} testID={`review-account-${a.id}`} accessibilityRole="button">
                  <Text style={styles.body}>{a.name}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        ))}
        {lines.length > 0 && <CashRangeCard input={forecast} />}
        {lines.length > 0 && <Text style={styles.meta}>The range starts from the ledger balance, then adds open invoices and bills. Recurring bills are not in it yet.</Text>}
        {lines.length > 0 && <Button title={showRecon ? 'Hide reconciliation' : 'Show reconciliation'} variant="outline" onPress={() => setShowRecon((v) => !v)} testID="import-recon-toggle" />}
        {showRecon && lines.length > 0 && <BankReconcileView bank={lines} ledger={ledger} />}
      </ScrollView>
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors) => ({
  fill: { flex: 1, backgroundColor: colors.background },
  content: { padding: SPACING.lg, gap: SPACING.sm },
  body: { ...TYPOGRAPHY.body, color: colors.text, padding: SPACING.sm },
  title: { ...TYPOGRAPHY.h3, color: colors.text, marginTop: SPACING.md },
  meta: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
  error: { ...TYPOGRAPHY.bodySmall, color: colors.error },
  card: { padding: SPACING.md, borderRadius: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, gap: SPACING.xs, marginTop: SPACING.sm },
  chips: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.xs },
  chip: { paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs, borderRadius: 16, borderWidth: 1, borderColor: colors.border },
});

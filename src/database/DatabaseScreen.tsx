import React, { useState } from 'react';
import { ActivityIndicator, Clipboard, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useThemedStyles } from '../theme/useThemedStyles';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ScreenHeader } from '../components/ScreenHeader';
import { Button } from '../components/Button';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { useWideLayout } from '../hooks/useWideLayout';
import { logIgnored } from '../utils/logIgnored';
import { databaseBrowserAvailable, loadSchema, pickDatabase, previewTable, rowsToCsv, runQuery } from './dbClient';
import type { DbRows, DbTable } from './dbClient';

const cellText = (v: string | number | null): string => (v === null ? 'NULL' : String(v));

/** Windows and Android. Opens a SQLite file read only: tables on one side, rows and a one-query box on the other. */
export const DatabaseScreen: React.FC = () => {
  const styles = useThemedStyles(createStyles);
  const { isWide } = useWideLayout();
  const [file, setFile] = useState<string | null>(null);
  const [tables, setTables] = useState<DbTable[]>([]);
  const [result, setResult] = useState<DbRows | null>(null);
  const [sql, setSql] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const guard = async (work: () => Promise<void>) => {
    setBusy(true); setError(null); setCopied(false);
    try { await work(); } catch (e) { setError(String((e as Error)?.message || e)); } finally { setBusy(false); }
  };

  const open = () => guard(async () => {
    const picked = await pickDatabase();
    if (!picked) return;
    setTables(await loadSchema(picked));
    setFile(picked); setResult(null); setSql('');
  });
  const show = (table: string) => guard(async () => { if (file) { setResult(await previewTable(file, table)); setSql(`SELECT * FROM "${table}" LIMIT 100`); } });
  const run = () => guard(async () => { if (file) setResult(await runQuery(file, sql)); });
  const copyCsv = () => { if (result) { Clipboard.setString(rowsToCsv(result)); setCopied(true); } };

  if (!databaseBrowserAvailable()) {
    return (
      <SafeAreaView style={styles.fill} edges={['top']}>
        <ScreenHeader title="Database browser" />
        <EmptyState icon="database" title="Not available here" body="The database browser opens files on your device, so it runs in the Windows app and on Android." testID="db-unavailable" />
      </SafeAreaView>
    );
  }

  const tableList = (
    <View style={isWide ? styles.side : styles.top}>
      {tables.map((t) => (
        <TouchableOpacity key={t.name} onPress={() => { show(t.name).catch(logIgnored('db preview')); }} style={styles.tableItem} accessibilityRole="button" testID={`db-table-${t.name}`}>
          <Text style={styles.text}>{t.name}</Text>
          <Text style={styles.hint}>{`${t.columns.length} columns`}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );

  return (
    <SafeAreaView style={styles.fill} edges={['top']}>
      <ScreenHeader title="Database browser" />
      <View style={styles.bar}>
        <Button title={file ? 'Open another file' : 'Open a database'} onPress={() => { open().catch(logIgnored('db open')); }} disabled={busy} testID="db-open" />
        {busy && <ActivityIndicator />}
      </View>
      {!!file && <Text style={styles.hint} numberOfLines={1}>{`${file}. Read only.`}</Text>}
      {!!error && <ErrorState message={error} testID="db-error" />}
      {!file ? (
        <EmptyState icon="database" title="No database open" body="Open a SQLite file (.db, .sqlite, .sqlite3). Nothing in it can be changed from here." testID="db-empty" />
      ) : (
        <View style={isWide ? styles.wide : styles.narrow}>
          <ScrollView style={isWide ? styles.sideScroll : undefined}>{tableList}</ScrollView>
          <ScrollView style={styles.main} contentContainerStyle={styles.mainBody}>
            <TextInput value={sql} onChangeText={setSql} multiline placeholder="SELECT * FROM table LIMIT 100" placeholderTextColor={styles.hint.color} style={styles.input} accessibilityLabel="Query" testID="db-sql" />
            <View style={styles.bar}>
              <Button title="Run query" onPress={() => { run().catch(logIgnored('db query')); }} disabled={busy || !sql.trim()} testID="db-run" />
              <Button title={copied ? 'Copied' : 'Copy as CSV'} onPress={copyCsv} disabled={!result} testID="db-copy" />
            </View>
            {result && (
              <ScrollView horizontal testID="db-result">
                <View>
                  <View style={styles.gridRow}>{result.columns.map((c) => <Text key={c} style={[styles.cell, styles.head]}>{c}</Text>)}</View>
                  {result.rows.map((r, i) => (
                    <View key={i} style={styles.gridRow}>{r.map((v, j) => <Text key={j} style={styles.cell}>{cellText(v)}</Text>)}</View>
                  ))}
                  {result.rows.length === 0 && <Text style={styles.hint}>No rows.</Text>}
                  {result.truncated && <Text style={styles.hint}>Only the first 500 rows are shown.</Text>}
                </View>
              </ScrollView>
            )}
          </ScrollView>
        </View>
      )}
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors) => ({
  fill: { flex: 1, backgroundColor: colors.background },
  bar: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.sm, padding: SPACING.lg },
  wide: { flex: 1, flexDirection: 'row' as const },
  narrow: { flex: 1 },
  side: { padding: SPACING.md, gap: SPACING.xs },
  sideScroll: { width: 260, borderRightWidth: 1, borderRightColor: colors.border },
  top: { padding: SPACING.md, gap: SPACING.xs },
  main: { flex: 1 },
  mainBody: { padding: SPACING.lg, gap: SPACING.sm },
  tableItem: { padding: SPACING.md, borderRadius: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  text: { ...TYPOGRAPHY.body, color: colors.text },
  hint: { ...TYPOGRAPHY.meta, color: colors.textSecondary, paddingHorizontal: SPACING.lg },
  input: { ...TYPOGRAPHY.body, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: SPACING.md, minHeight: 72 },
  gridRow: { flexDirection: 'row' as const, borderBottomWidth: 1, borderBottomColor: colors.border },
  cell: { ...TYPOGRAPHY.bodySmall, color: colors.text, width: 160, padding: SPACING.sm },
  head: { color: colors.textSecondary },
});

import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Clipboard, ScrollView, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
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
import { changeDatabase, databaseBrowserAvailable, loadSchema, PAGE_ROWS, pickDatabase, readAllRows, readPage, rowsToCsv, statementKind } from './dbClient';
import type { DbRows, DbSource, DbTable } from './dbClient';
import { useDbSettings } from './dbSettings';
import { writeSql } from './askSql';
import { normaliseCombo } from '../navigation/keyboardShortcuts';
import { dbSelection, useReportSelection } from '../tablet/askAbout';

/** How the box is read: the person's own SQL, run as typed, or a plain-English question the AI turns into SQL. */
export type InputMode = 'sql' | 'ask';
/** Ctrl+Shift+A switches between SQL and Ask AI; Ctrl+Enter runs. Windows only, where there is a keyboard. */
export const DB_SHORTCUTS: Readonly<Record<string, 'toggleInput' | 'run'>> = { 'mod+shift+a': 'toggleInput', 'mod+enter': 'run' };

/** Asks the person to say yes to the exact change. */
const confirmChange = (file: string, sql: string): Promise<boolean> => new Promise((resolve) => {
  Alert.alert('Change the database?', `${file}\n\nThis will run:\n${sql}\n\nA backup copy of the file is kept first.`, [
    { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
    { text: 'Run it', onPress: () => resolve(true) },
  ], { cancelable: true, onDismiss: () => resolve(false) });
});

/** Listens for the screen's own shortcuts while it is open. */
function useDbKeys(handlers: { toggleInput: () => void; run: () => void }): void {
  const latest = useRef(handlers);
  latest.current = handlers;
  useEffect(() => {
    type Ev = { key: string; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean; preventDefault: () => void };
    const target = globalThis as unknown as { addEventListener?: (t: 'keydown', l: (e: Ev) => void) => void; removeEventListener?: (t: 'keydown', l: (e: Ev) => void) => void };
    if (typeof target.addEventListener !== 'function') return undefined;
    const onKey = (e: Ev) => {
      const action = DB_SHORTCUTS[normaliseCombo({ key: e.key, metaOrCtrl: e.metaKey || e.ctrlKey, shift: e.shiftKey, alt: e.altKey })];
      if (!action) return;
      e.preventDefault();
      latest.current[action]();
    };
    target.addEventListener('keydown', onKey);
    return () => target.removeEventListener?.('keydown', onKey);
  }, []);
}

const cellText = (v: string | number | null): string => (v === null ? 'NULL' : String(v));
/** Rows copied at most when copying a whole result, so the clipboard is not asked to hold more than it can. */
export const COPY_ALL_CAP = 50_000;
const count = (n: number): string => n.toLocaleString('en-US');

/** "Showing 1,000 of 48,210 rows." The database can be any size; the screen shows it a page at a time. */
export function shownText(result: DbRows): string {
  const shown = result.rows.length;
  if (shown === 0) return 'No rows.';
  if (typeof result.total === 'number') return `Showing ${count(shown)} of ${count(result.total)} rows.`;
  return result.truncated ? `Showing the first ${count(shown)} rows. More follow.` : `${count(shown)} rows.`;
}

/** The screen frame: the top inset and the header, skipped when the screen sits inside a tab of another screen. */
const DbShell: React.FC<{ embedded?: boolean; styles: ReturnType<typeof createStyles>; children: React.ReactNode }> = ({ embedded, styles, children }) => (
  <SafeAreaView style={styles.fill} edges={embedded ? [] : ['top']}>
    {embedded ? null : <ScreenHeader title="Database browser" />}
    {children}
  </SafeAreaView>
);

/** Windows only. Opens a SQLite file read only by default: tables on one side, and a box for SQL or a plain-English question on the other. */
export const DatabaseScreen: React.FC<{ embedded?: boolean }> = ({ embedded }) => {
  const styles = useThemedStyles(createStyles);
  const { isWide } = useWideLayout();
  const [file, setFile] = useState<string | null>(null);
  const [tables, setTables] = useState<DbTable[]>([]);
  const [result, setResult] = useState<DbRows | null>(null);
  const [source, setSource] = useState<DbSource | null>(null);
  const [sql, setSql] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [input, setInput] = useState<InputMode>('sql');
  const [question, setQuestion] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const editMode = useDbSettings((st) => st.editMode);
  const setEditMode = useDbSettings((st) => st.setEditMode);
  const setCurrent = useDbSettings((st) => st.setCurrent);
  // The side panel can ask the assistant about the rows on screen (at most 50), never the rest of the database.
  useReportSelection(dbSelection(result, source));

  const guard = async (work: () => Promise<void>) => {
    setBusy(true); setError(null); setCopied(false); setNote(null);
    try { await work(); } catch (e) { setError(String((e as Error)?.message || e)); } finally { setBusy(false); }
  };

  const open = () => guard(async () => {
    const picked = await pickDatabase();
    if (!picked) return;
    setTables(await loadSchema(picked));
    setFile(picked); setResult(null); setSql(''); setCurrent(picked);
  });
  const load = async (from: DbSource) => {
    if (!file) return;
    setResult(await readPage(file, from, { offset: 0, limit: PAGE_ROWS }));
    setSource(from);
    if ('sql' in from) useDbSettings.getState().remember(from.sql);
  };
  const show = (table: string) => guard(async () => { await load({ table }); setSql(`SELECT * FROM "${table}"`); });
  /** Runs one statement: a read shows its rows; a change needs edit mode and the person's yes, and keeps a backup first. */
  const runStatement = async (text: string) => {
    if (!file) return;
    if (statementKind(text) === 'read') { await load({ sql: text }); return; }
    if (!editMode) throw new Error('Read only mode is on, so nothing was changed. Switch on edit mode to run INSERT, UPDATE, DELETE, CREATE, ALTER or DROP.');
    if (!(await confirmChange(file, text))) { setNote('Nothing was changed.'); return; }
    const done = await changeDatabase(file, text);
    setTables(await loadSchema(file));
    setResult(null);
    setNote(`Done. ${done.changes} ${done.changes === 1 ? 'row' : 'rows'} changed.${done.backup ? ` A backup from before is at ${done.backup}.` : ''}`);
  };
  const run = () => guard(() => runStatement(sql.trim()));
  /** Ask AI: the AI writes the SQL, the person sees it in the box, and a read runs straight away. A change waits for Run. */
  const ask = () => guard(async () => {
    const written = await writeSql(question, { tables, editMode });
    setSql(written);
    setInput('sql');
    if (statementKind(written) === 'read') await load({ sql: written });
    else setNote('The AI wrote a change. Check the query, then press Run query to make it.');
  });
  const toggleInput = () => setInput((m) => (m === 'sql' ? 'ask' : 'sql'));
  useDbKeys({ toggleInput, run: () => { (input === 'ask' ? ask() : run()).catch(logIgnored('db shortcut')); } });
  /** The next 500 rows of the same table or query, added under the ones already shown. */
  const more = () => guard(async () => {
    if (!file || !source || !result) return;
    const next = await readPage(file, source, { offset: result.rows.length, limit: PAGE_ROWS });
    setResult({ ...result, rows: [...result.rows, ...next.rows], truncated: next.truncated, total: next.total ?? result.total });
  });
  /** Every row of the result, not only the ones on screen, up to COPY_ALL_CAP. */
  const copyCsv = () => guard(async () => {
    if (!file || !source || !result) return;
    const all = result.truncated ? await readAllRows(file, source, COPY_ALL_CAP) : { ...result, capped: false };
    Clipboard.setString(rowsToCsv(all));
    setCopied(true);
    if (all.capped) setError(`Copied the first ${count(COPY_ALL_CAP)} rows. Narrow the query with WHERE to copy the rest.`);
  });

  if (!databaseBrowserAvailable()) {
    return (
      <DbShell embedded={embedded} styles={styles}>
        <EmptyState icon="database" title="Not available here" body="The database browser runs in the Windows app." testID="db-unavailable" />
      </DbShell>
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
    <DbShell embedded={embedded} styles={styles}>
      <View style={styles.bar}>
        <Button title={file ? 'Open another file' : 'Open a database'} onPress={() => { open().catch(logIgnored('db open')); }} disabled={busy} testID="db-open" />
        {busy && <ActivityIndicator />}
      </View>
      {!!file && <Text style={styles.hint} numberOfLines={1}>{`${file}. ${editMode ? 'Edit mode: each change shows its query and asks first.' : 'Read only.'}`}</Text>}
      <View style={styles.bar}>
        <Switch value={editMode} onValueChange={setEditMode} accessibilityLabel="Edit mode" testID="db-edit-mode" />
        <Text style={styles.text}>{editMode ? 'Edit mode is on' : 'Read only'}</Text>
      </View>
      {!!error && <ErrorState message={error} testID="db-error" />}
      {!!note && <Text style={styles.hint} testID="db-note">{note}</Text>}
      {!file ? (
        <EmptyState icon="database" title="No database open" body="Open a SQLite file (.db, .sqlite, .sqlite3). It opens read only; switch on edit mode to make changes, which ask first." testID="db-empty" />
      ) : (
        <View style={isWide ? styles.wide : styles.narrow}>
          <ScrollView keyboardShouldPersistTaps="handled" style={isWide ? styles.sideScroll : undefined}>{tableList}</ScrollView>
          <ScrollView keyboardShouldPersistTaps="handled" style={styles.main} contentContainerStyle={styles.mainBody}>
            <QueryInput styles={styles} box={{ input, setInput, question, setQuestion, sql, setSql, busy }} onAsk={() => { ask().catch(logIgnored('db ask')); }} onRun={() => { run().catch(logIgnored('db query')); }} />
            <View style={styles.bar}>
              <Button title={copied ? 'Copied' : 'Copy all as CSV'} onPress={() => { copyCsv().catch(logIgnored('db copy')); }} disabled={busy || !result} testID="db-copy" />
            </View>
            {result && (
              <ScrollView horizontal testID="db-result">
                <View>
                  <View style={styles.gridRow}>{result.columns.map((c) => <Text key={c} style={[styles.cell, styles.head]}>{c}</Text>)}</View>
                  {result.rows.map((r, i) => (
                    <View key={i} style={styles.gridRow}>{r.map((v, j) => <Text key={j} style={styles.cell}>{cellText(v)}</Text>)}</View>
                  ))}
                </View>
              </ScrollView>
            )}
            {result && <Text style={styles.hint} testID="db-count">{shownText(result)}</Text>}
            {result?.truncated && (
              <Button title={`Load ${PAGE_ROWS} more`} onPress={() => { more().catch(logIgnored('db more')); }} disabled={busy} testID="db-more" />
            )}
          </ScrollView>
        </View>
      )}
    </DbShell>
  );
};

interface Box {
  input: InputMode; setInput: (m: InputMode) => void; question: string; setQuestion: (t: string) => void;
  sql: string; setSql: (t: string) => void; busy: boolean;
}

/** Queries that ran before. Tapping one puts it back in the box; nothing runs until Run query. */
function RecentQueries({ styles, onPick }: { styles: ReturnType<typeof createStyles>; onPick: (sql: string) => void }) {
  const recent = useDbSettings((s) => s.recent);
  if (!recent.length) return null;
  return (
    <View testID="db-recent">
      {recent.map((q, i) => (
        <TouchableOpacity key={q} onPress={() => onPick(q)} accessibilityRole="button" accessibilityLabel={`Use the query ${q}`} testID={`db-recent-${i}`}>
          <Text numberOfLines={1} style={styles.recent}>{q}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

/** The SQL or Ask AI switch, the box for the query or the question, and its button. */
function QueryInput({ styles, box, onAsk, onRun }: { styles: ReturnType<typeof createStyles>; box: Box; onAsk: () => void; onRun: () => void }) {
  const { input, setInput, question, setQuestion, sql, setSql, busy } = box;
  return (
    <>
      <View style={styles.bar}>
        <Button title="SQL" variant={input === 'sql' ? 'primary' : 'secondary'} onPress={() => setInput('sql')} testID="db-input-sql" />
        <Button title="Ask AI" variant={input === 'ask' ? 'primary' : 'secondary'} onPress={() => setInput('ask')} testID="db-input-ask" />
        <Text style={styles.hint}>Ctrl+Shift+A switches, Ctrl+Enter runs</Text>
      </View>
      {input === 'ask' ? (
        <TextInput value={question} onChangeText={setQuestion} multiline placeholder="Ask in plain English, for example: which 10 customers spent the most last year" placeholderTextColor={styles.hint.color} style={styles.input} accessibilityLabel="Question for the AI" testID="db-question" />
      ) : (
        <TextInput value={sql} onChangeText={setSql} multiline placeholder="SELECT * FROM table WHERE ..." placeholderTextColor={styles.hint.color} style={styles.input} accessibilityLabel="Query" testID="db-sql" />
      )}
      <View style={styles.bar}>
        {input === 'ask'
          ? <Button title="Ask AI" onPress={onAsk} disabled={busy || !question.trim()} testID="db-ask-go" />
          : <Button title="Run query" onPress={onRun} disabled={busy || !sql.trim()} testID="db-run" />}
      </View>
      {input === 'sql' && <RecentQueries styles={styles} onPick={setSql} />}
    </>
  );
}

const createStyles = (colors: ThemeColors) => ({
  fill: { flex: 1, backgroundColor: colors.background },
  bar: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.sm, padding: SPACING.lg },
  wide: { flex: 1, flexDirection: 'row' as const },
  narrow: { flex: 1 },
  side: { padding: SPACING.md, gap: SPACING.xs },
  recent: { ...TYPOGRAPHY.bodySmall, color: colors.primary, paddingHorizontal: SPACING.lg, paddingBottom: SPACING.sm },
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

/**
 * A client's bank statements: add many at once, see which tie out and where the others are off, open the CSVs, and
 * correct vendor names, categories and check payees. Corrections are kept for this client and rewrite every CSV.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import { pick, types, isErrorWithCode, errorCodes } from '@react-native-documents/picker';
import { useThemedStyles } from '../theme/useThemedStyles';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { openFile } from '../atlasTools/deviceTools';
import { reviewGroups } from '../accounting/bankStatements/classify';
import { parseChart } from '../accounting/bankStatements/categories';
import { money } from '../accounting/bankStatements/tieOut';
import { addStatements, changeChart, combinedCsvPath, correctVendor, forgetStatement, openBook, type AddedFile, type BookState } from './statementService';
import type { Client } from './clients';

type Group = ReturnType<typeof reviewGroups>[number];
const SHOWN_GROUPS = 15;

const Review: React.FC<{ group: Group; chart: string[]; save: (vendor: string, category: string) => Promise<void>; styles: Styles }> = ({ group, chart, save, styles }) => {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(group.vendor);
  const [category, setCategory] = useState(group.category);
  const [error, setError] = useState<string | null>(null);
  const label = group.check ? `Check ${group.check}` : group.vendor;
  return (
    <View style={styles.group}>
      <TouchableOpacity onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }} testID={`stmt-group-${group.key}`}>
        <Text style={styles.text}>{`${label}  ${money(group.cents)}${group.count > 1 ? `  (${group.count} rows)` : ''}`}</Text>
        <Text style={styles.meta}>{`${group.category}, ${group.sure ? 'likely' : 'a guess'}. ${group.sample.slice(0, 70)}`}</Text>
      </TouchableOpacity>
      {open ? (
        <>
          <TextInput value={name} onChangeText={setName} placeholder={group.check ? 'Who the check was paid to' : 'Vendor or customer'} style={styles.input} accessibilityLabel={group.check ? 'Payee' : 'Vendor or customer'} testID={`stmt-name-${group.key}`} />
          <View style={styles.chips}>
            {chart.map((c) => (
              <TouchableOpacity key={c} onPress={() => setCategory(c)} accessibilityRole="radio" accessibilityState={{ selected: category === c }} style={[styles.chip, category === c && styles.chipOn]} testID={`stmt-cat-${group.key}-${c}`}>
                <Text style={category === c ? styles.chipTextOn : styles.chipText}>{c}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <Button title="Save for this client" variant="outline" disabled={!name.trim()} onPress={async () => { try { await save(name, category); setOpen(false); setError(null); } catch (e) { setError((e as Error).message); } }} testID={`stmt-save-${group.key}`} />
          {error ? <Text style={styles.error}>{error}</Text> : null}
        </>
      ) : null}
    </View>
  );
};

export const ClientStatements: React.FC<{ client: Client }> = ({ client }) => {
  const styles = useThemedStyles(createStyles);
  const [state, setState] = useState<BookState | null>(null);
  const [busy, setBusy] = useState('');
  const [results, setResults] = useState<AddedFile[]>([]);
  const [msg, setMsg] = useState('');
  const [chartText, setChartText] = useState<string | null>(null);
  const [shown, setShown] = useState(false);
  const [stmtError, setStmtError] = useState<string | null>(null);
  const [chartError, setChartError] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  // The client's folder is read only when the person opens this part, not every time the client is opened.
  useEffect(() => { if (shown) openBook(client).then(setState).catch((e) => setMsg((e as Error).message)); }, [client, shown]);

  const groups = useMemo(() => (state ? reviewGroups(state.views.flatMap((v) => v.rows)).filter((g) => !g.sure || (g.check && !g.vendor.trim()) || /^Check \d+$/.test(g.vendor)) : []), [state]);

  const add = async () => {
    let picked;
    try { picked = await pick({ type: [types.pdf, types.images], allowMultiSelection: true }); } catch (e) { if (!(isErrorWithCode(e) && e.code === errorCodes.OPERATION_CANCELED)) setMsg((e as Error).message); return; }
    if (!picked?.length) return;
    setResults([]); setMsg('');
    setBusy('Starting');
    try {
      const out = await addStatements(client, picked.map((f) => ({ name: f.name ?? 'statement.pdf', uri: f.uri })), setBusy);
      setState(out.state); setResults(out.results);
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(''); }
  };
  const run = async (work: () => Promise<BookState>) => { try { setState(await work()); } catch (e) { setMsg((e as Error).message); throw e; } };
  const errorLine = (e: unknown): string => (e instanceof Error && e.message ? e.message : String(e));
  const removeStatement = async (id: string, csvName: string) => {
    if (removingId) return;
    setRemovingId(id); setStmtError(null); setMsg('');
    try { setState(await forgetStatement(client, id)); }
    catch (e) { setStmtError(`Could not remove ${csvName.replace(/\.csv$/, '')}: ${errorLine(e)}. The statement was kept.`); }
    finally { setRemovingId(null); }
  };
  const saveChart = async () => {
    if (chartText === null) return;
    setChartError(null); setMsg('');
    try {
      setState(await changeChart(client, parseChart(chartText)));
      setChartText(null);
      setMsg('Categories saved.');
    } catch (e) {
      setChartError(`Could not save categories: ${errorLine(e)}. Your edits are still here; try again when the folder is writable.`);
    }
  };

  const views = state?.views ?? [];
  const off = views.filter((v) => v.check.status !== 'ties').length;
  if (!shown) {
    return (
      <TouchableOpacity onPress={() => setShown(true)} accessibilityRole="button" testID="stmt-show">
        <Text style={styles.label}>Bank statements</Text>
        <Text style={styles.meta}>Turn statements into checked CSVs with vendors and categories</Text>
      </TouchableOpacity>
    );
  }
  return (
    <>
      <Text style={styles.label}>Bank statements</Text>
      <Button title={busy ? 'Reading statements' : 'Add statements'} variant="outline" onPress={add} disabled={!!busy || !state} testID="stmt-add" />
      {busy ? <Text style={styles.meta} testID="stmt-progress">{busy}</Text> : null}
      {results.map((r) => <Text key={r.fileName} style={r.outcome === 'failed' ? styles.error : styles.meta}>{`${r.fileName}: ${r.text}`}</Text>)}
      {views.length ? (
        <>
          <Text style={styles.text}>{off ? `${views.length - off} of ${views.length} statements tie out` : `All ${views.length} statements tie out`}</Text>
          {views.map((v) => (
            <View key={v.statement.id} style={styles.statementRow}>
              <TouchableOpacity onPress={() => openFile(`${state!.folder}/${v.csvName}`).then(setMsg).catch((e) => setMsg((e as Error).message))} onLongPress={() => { void removeStatement(v.statement.id, v.csvName); }} style={styles.statementMain} accessibilityHint="Tap to open its CSV. Use Remove to take it out." testID={`stmt-${v.statement.id}`}>
                <Text style={v.check.status === 'ties' ? styles.text : styles.error}>{`${v.csvName.replace(/\.csv$/, '')}: ${v.check.headline}`}</Text>
                {[...v.check.where, ...v.notes].slice(0, 4).map((w) => <Text key={w} style={styles.meta}>{w}</Text>)}
              </TouchableOpacity>
              <TouchableOpacity onPress={() => { void removeStatement(v.statement.id, v.csvName); }} disabled={removingId === v.statement.id} accessibilityRole="button" accessibilityLabel={`Remove ${v.csvName}`} testID={`stmt-remove-${v.statement.id}`}>
                <Text style={styles.error}>{removingId === v.statement.id ? 'Removing…' : 'Remove'}</Text>
              </TouchableOpacity>
            </View>
          ))}
          {stmtError ? <Text style={styles.error} testID="stmt-remove-error" accessibilityRole="alert">{stmtError}</Text> : null}
          <Button title="Open all statements CSV" variant="outline" onPress={() => openFile(combinedCsvPath(state!, client)).then(setMsg).catch((e) => setMsg((e as Error).message))} testID="stmt-open-all" />
          <Text style={styles.meta}>{`Saved in ${state!.folder}`}</Text>
        </>
      ) : <Text style={styles.meta}>Add PDF statements or photos of them. Each one is checked against its opening and ending balance and saved as a CSV with a vendor and category on every row.</Text>}
      {groups.length ? (
        <>
          <Text style={styles.label}>Check these guesses</Text>
          {groups.slice(0, SHOWN_GROUPS).map((g) => (
            <Review key={`${g.direction}:${g.key}`} group={g} chart={state!.book.rules.chart} styles={styles}
              save={(vendor, category) => run(() => correctVendor(client, { key: g.key, direction: g.direction, vendor, category, ...(g.check ? { check: { number: g.check } } : {}) }))} />
          ))}
          {groups.length > SHOWN_GROUPS ? <Text style={styles.meta}>{`${groups.length - SHOWN_GROUPS} more after these.`}</Text> : null}
        </>
      ) : null}
      {state ? (
        chartText === null
          ? <TouchableOpacity onPress={() => { setChartText(state.book.rules.chart.join('\n')); setChartError(null); }} accessibilityRole="button" testID="stmt-chart-edit"><Text style={styles.meta}>Edit this client's categories</Text></TouchableOpacity>
          : (
            <>
              <TextInput value={chartText} onChangeText={setChartText} multiline style={[styles.input, styles.multi]} accessibilityLabel="Categories, one per line" testID="stmt-chart" />
              <Button title="Save categories" variant="outline" onPress={() => { void saveChart(); }} testID="stmt-chart-save" />
              {chartError ? <Text style={styles.error} testID="stmt-chart-error" accessibilityRole="alert">{chartError}</Text> : null}
            </>
          )
      ) : null}
      {msg ? <Text style={styles.meta} testID="stmt-msg">{msg}</Text> : null}
    </>
  );
};

type Styles = ReturnType<typeof createStyles>;

const createStyles = (colors: ThemeColors) => ({
  group: { gap: SPACING.xs, paddingVertical: SPACING.xs, borderBottomWidth: 1, borderBottomColor: colors.border },
  statementRow: { flexDirection: 'row' as const, alignItems: 'flex-start' as const, gap: SPACING.sm },
  statementMain: { flex: 1 },
  chips: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.xs },
  chip: { paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs, borderRadius: 14, borderWidth: 1, borderColor: colors.border },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { ...TYPOGRAPHY.bodySmall, color: colors.text },
  chipTextOn: { ...TYPOGRAPHY.bodySmall, color: colors.background },
  label: { ...TYPOGRAPHY.label, color: colors.textMuted, marginTop: SPACING.sm },
  text: { ...TYPOGRAPHY.body, color: colors.textSecondary },
  meta: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
  error: { ...TYPOGRAPHY.bodySmall, color: colors.error },
  input: { ...TYPOGRAPHY.body, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: SPACING.sm },
  multi: { minHeight: 140, textAlignVertical: 'top' as const },
});

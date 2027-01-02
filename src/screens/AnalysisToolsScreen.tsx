/** Analysis tools: pick a method, enter the figures (or fill in the worked example), and run it on the device. */
import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';
import { useWideLayout } from '../hooks/useWideLayout';
import { ScreenHeader } from '../components/ScreenHeader';
import { Button } from '../components/Button';
import { saveMarkdown } from '../study/exportFiles';
import { ChartCard } from '../components/ChartCard';
import { ExplainResults } from '../components/ExplainResults';
import { PeriodicTable } from '../components/PeriodicTable';
import { useKept, useKeptText } from '../drafts/keptText';
import { METHODS, METHOD_GROUPS, exampleValues, markdown, methodById, runMethod, type Method, type Output, type Values } from '../analysis';
import { CopyButton } from '../components/CopyButton';

const Results: React.FC<{ out: Output }> = ({ out }) => {
  const { colors } = useTheme();
  return (
    <View style={styles.stack} testID="analysis-results">
      <Text style={[styles.headline, { color: colors.text }]} testID="analysis-headline" selectable>{out.headline}</Text>
      {(out.charts ?? []).map((chart) => <ChartCard key={chart.title} spec={chart} />)}
      {out.tables.map((t) => (
        <View key={t.title} style={[styles.box, { borderColor: colors.border }]}>
          <Text style={[styles.title, { color: colors.text }]}>{t.title}</Text>
          <ScrollView horizontal>
            <View>
              {[t.columns, ...t.rows.slice(0, 200)].map((row, r) => (
                // Rows have no id of their own; the order never changes.
                <View key={r} style={[styles.row, { borderColor: colors.border }]}>
                  {row.map((value, c) => (
                    <Text key={c} style={[styles.cell, { color: r ? colors.text : colors.textSecondary }]} selectable>{value}</Text>
                  ))}
                </View>
              ))}
            </View>
          </ScrollView>
          {t.rows.length > 200 && <Text style={[styles.note, { color: colors.textSecondary }]}>{t.rows.length - 200} more rows are in the saved report.</Text>}
        </View>
      ))}
      {out.notes.map((n) => <Text key={n} style={[styles.note, { color: colors.textSecondary }]}>{n}</Text>)}
    </View>
  );
};

const readValues = (kept: string): Values => {
  try { return kept ? JSON.parse(kept) as Values : {}; } catch { return {}; }
};

const MethodForm: React.FC<{ method: Method }> = ({ method }) => {
  const { colors } = useTheme();
  const [kept, setKept] = useKeptText(`analysis:${method.id}`);
  const [values, setTyped] = useState<Values>(() => readValues(kept));
  const setValues = (next: Values) => { setTyped(next); setKept(Object.values(next).some(Boolean) ? JSON.stringify(next) : ''); };
  const [out, setOut] = useState<Output | null>(null);
  const [error, setError] = useState('');
  const set = (id: string, value: string) => { setValues({ ...values, [id]: value }); setOut(null); };
  const run = (with_: Values = values) => {
    try { setOut(runMethod(method.id, with_)); setError(''); useKept.getState().remember('analysis-methods', method.id); }
    catch (e) { setOut(null); setError(e instanceof Error ? e.message : 'This could not be worked out.'); }
  };
  /** Ctrl+Enter (Cmd+Enter on a Mac keyboard) runs, without leaving the box. */
  const runKey = (event: { nativeEvent: { key: string; ctrlKey?: boolean; metaKey?: boolean } }) => {
    const { key, ctrlKey, metaKey } = event.nativeEvent;
    if (key === 'Enter' && (ctrlKey || metaKey)) run();
  };
  const pick = (symbol: string) => { const next = { element: symbol }; setValues(next); run(next); };
  const clear = () => { setValues({}); setOut(null); setError(''); };
  const save = () => { saveMarkdown(`${method.id}-analysis.md`, markdown(method.title, out!)).catch(() => setError('Could not save the report.')); };

  return (
    <View style={styles.stack}>
      <Text style={[styles.headline, { color: colors.text }]}>{method.title}</Text>
      {!!method.branch && <Text style={[styles.branch, { color: colors.primary }]} testID="analysis-branch">{method.branch}</Text>}
      <Text style={[styles.note, { color: colors.textSecondary }]}>{method.summary}</Text>
      {method.id === 'element' && <PeriodicTable picked={values.element} onPick={(e) => pick(e.symbol)} />}
      {method.fields.map((f) => (
        <View key={f.id} style={styles.field}>
          <Text style={[styles.title, { color: colors.text }]}>{f.label}{f.optional ? ' (optional)' : ''}</Text>
          {!!f.help && <Text style={[styles.note, { color: colors.textSecondary }]}>{f.help}</Text>}
          <TextInput value={values[f.id] ?? ''} onChangeText={(t) => set(f.id, t)} multiline={f.multiline} placeholder={f.example} placeholderTextColor={colors.textMuted}
            autoCapitalize="none" autoCorrect={false} onKeyPress={runKey} accessibilityLabel={f.label} testID={`analysis-field-${f.id}`}
            style={[styles.input, f.multiline && styles.multiline, { color: colors.text, borderColor: colors.border }]} />
        </View>
      ))}
      <Button title="Run" onPress={() => run()} testID="analysis-run" />
      <Button title="Fill in the example" variant="outline" onPress={() => { setValues(exampleValues(method)); setOut(null); setError(''); }} testID="analysis-example" />
      {Object.values(values).some(Boolean) && <Button title="Clear" variant="ghost" onPress={clear} testID="analysis-clear" />}
      {!!error && <Text accessibilityRole="alert" style={[styles.note, { color: colors.error }]} testID="analysis-error">{error}</Text>}
      {out && <><Results out={out} /><CopyButton text={markdown(method.title, out)} label="Copy the result" testID="analysis-copy" /><ExplainResults title={method.title} results={() => markdown(method.title, out, 40)} /><Button title="Save the report" variant="outline" onPress={save} testID="analysis-save" /></>}
    </View>
  );
};

export const AnalysisToolsScreen: React.FC<{ route?: { params?: { method?: string } } }> = ({ route }) => {
  const { colors } = useTheme();
  const navigation = useNavigation<{ navigate: (route: string) => void }>();
  const wide = useWideLayout(1200);
  // Opened from a tool (the science calculator, say), it starts on that method.
  const asked = route?.params?.method;
  const [method, setMethod] = useState<Method | null>(() => (asked ? methodById(asked) ?? null : null));
  const [find, setFind] = useState('');
  const recent = useKept((s) => s.recents['analysis-methods']);
  const wanted = find.trim().toLowerCase();
  const haystack = (m: Method) => `${m.title} ${m.branch ?? ''} ${m.summary}`.toLowerCase();
  const matches = (m: Method) => !wanted || haystack(m).includes(wanted);
  const recentMethods = (recent ?? []).map(methodById).filter((m): m is Method => !!m && matches(m));
  const groups = [
    ...(!wanted && recentMethods.length ? [{ group: 'Used recently', methods: recentMethods }] : []),
    ...METHOD_GROUPS.map((group) => ({ group: group as string, methods: METHODS.filter((m) => m.group === group && matches(m)) })),
  ].filter((g) => g.methods.length > 0);
  const list = (
    <View style={[styles.stack, wide.isWide && styles.side]}>
      <TextInput value={find} onChangeText={setFind} placeholder="Find a method" placeholderTextColor={colors.textMuted} autoCapitalize="none" autoCorrect={false} returnKeyType="search" accessibilityLabel="Find a method" testID="analysis-search"
        style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
      {!!wanted && !groups.length && <Text accessibilityLiveRegion="polite" testID="analysis-no-match" style={[styles.note, { color: colors.textSecondary }]}>No method matches that.</Text>}
      {groups.map(({ group, methods }) => (
        <View key={group} style={[styles.box, { borderColor: colors.border }]}>
          <Text style={[styles.note, { color: colors.textSecondary }]}>{group}</Text>
          {methods.map((m) => (
            <TouchableOpacity key={m.id} onPress={() => setMethod(m)} style={[styles.item, { borderColor: colors.border }]} testID={group === 'Used recently' ? `analysis-recent-${m.id}` : `analysis-method-${m.id}`}
              accessibilityRole="button" accessibilityLabel={m.title} accessibilityState={{ selected: method?.id === m.id }}>
              <Text style={[styles.title, { color: method?.id === m.id ? colors.primary : colors.text }]}>{m.title}</Text>
              {!!m.branch && <Text style={[styles.branch, { color: colors.textSecondary }]}>{m.branch}</Text>}
              {!wide.isWide && <Text style={[styles.note, { color: colors.textSecondary }]}>{m.summary}</Text>}
            </TouchableOpacity>
          ))}
        </View>
      ))}
      <Button title="Open Statistics" variant="outline" onPress={() => navigation.navigate('Statistics')} testID="analysis-open-statistics" />
    </View>
  );
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <ScreenHeader title="Analysis tools" />
      <ScrollView contentContainerStyle={[styles.body, wide.column]} keyboardShouldPersistTaps="handled" testID="analysis-screen">
        {wide.isWide ? (
          <View style={styles.split}>
            {list}
            <View style={styles.main}>{method ? <MethodForm key={method.id} method={method} /> : <Text style={[styles.note, { color: colors.textSecondary }]}>Choose a method on the left.</Text>}</View>
          </View>
        ) : method ? (
          <View style={styles.stack}>
            <Button title="All methods" variant="outline" onPress={() => setMethod(null)} testID="analysis-back" />
            <MethodForm key={method.id} method={method} />
          </View>
        ) : list}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { padding: SPACING.lg, paddingBottom: SPACING.xxl },
  split: { flexDirection: 'row', alignItems: 'flex-start', gap: SPACING.lg },
  side: { width: 280 },
  main: { flex: 1 },
  stack: { gap: SPACING.md },
  box: { borderWidth: 1, borderRadius: 10, padding: SPACING.md, gap: SPACING.xs },
  item: { borderTopWidth: 1, minHeight: SIZES.touchTarget, justifyContent: 'center', paddingVertical: SPACING.xs },
  field: { gap: SPACING.xs },
  input: { ...TYPOGRAPHY.body, borderWidth: 1, borderRadius: 8, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, minHeight: SIZES.touchTarget },
  multiline: { minHeight: 120, textAlignVertical: 'top' },
  headline: { ...TYPOGRAPHY.h3 },
  branch: { ...TYPOGRAPHY.meta, textTransform: 'uppercase' as const, letterSpacing: 0.8 },
  title: { ...TYPOGRAPHY.body },
  note: { ...TYPOGRAPHY.bodySmall },
  row: { flexDirection: 'row', borderBottomWidth: 1 },
  cell: { ...TYPOGRAPHY.bodySmall, width: 128, paddingVertical: SPACING.xs, paddingRight: SPACING.sm },
});

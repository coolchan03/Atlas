import React, { useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { ScreenHeader } from '../components/ScreenHeader';
import { explain, runOn, writeAndRun, type Outcome } from './service';

const show = (v: unknown): string => { try { return typeof v === 'string' ? v : JSON.stringify(v, null, 2) ?? 'undefined'; } catch { return String(v); } };

/** Say what you want, the AI writes a small program, it is run safely on your sample data, and a failure is fixed up to twice. You see the code and the real result. */
export const CodeHelperScreen: React.FC = () => {
  const { colors } = useTheme();
  const [task, setTask] = useState('');
  const [input, setInput] = useState('');
  const [code, setCode] = useState('');
  const [note, setNote] = useState('');
  const [result, setResult] = useState<Outcome['result'] | null>(null);
  const [attempts, setAttempts] = useState(0);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [explanation, setExplanation] = useState('');
  const text = { color: colors.text, ...TYPOGRAPHY.body };
  const meta = { color: colors.textMuted, ...TYPOGRAPHY.meta };
  const box = { color: colors.text, borderColor: colors.border };

  const write = (): void => {
    setBusy('Working...'); setError(''); setExplanation(''); setResult(null);
    writeAndRun(task, input, setBusy).then((r) => {
      if ('error' in r) { setError(r.error); return; }
      setCode(r.code); setNote(r.note); setResult(r.result); setAttempts(r.attempts);
    }).catch((e) => setError(String(e?.message ?? e))).finally(() => setBusy(''));
  };
  const rerun = (): void => { setResult(runOn(code, input)); setExplanation(''); };
  const why = (): void => { setBusy('Explaining...'); explain(code).then(setExplanation).catch((e) => setError(String(e?.message ?? e))).finally(() => setBusy('')); };

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']}>
      <ScreenHeader title="Code helper" />
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <Text style={meta}>Describe a small job, such as sorting a list, cleaning text or working out a total. The AI writes JavaScript, Atlas runs it in a safe sandbox (no files, no network) on your sample data, and fixes it if it fails. Check the result yourself: running without an error does not prove it is right.</Text>
        <TextInput style={[styles.input, box]} value={task} onChangeText={setTask} multiline placeholder="What should the code do?" placeholderTextColor={colors.textMuted} testID="code-task" />
        <TextInput style={[styles.input, box]} value={input} onChangeText={setInput} multiline placeholder='Sample data (optional), for example [3, 1, 2]' placeholderTextColor={colors.textMuted} autoCapitalize="none" testID="code-input" />
        <Button title="Write it and run it" disabled={!!busy || task.trim().length < 5} onPress={write} testID="code-write" />
        {!!busy && <View style={styles.row}><ActivityIndicator color={colors.primary} /><Text style={meta} testID="code-busy">{busy}</Text></View>}
        {!!error && <Text style={{ color: colors.error, ...TYPOGRAPHY.bodySmall }} testID="code-error">{error}</Text>}
        {!!code && (
          <Card title="The code (you can edit it)" testID="code-card">
            <TextInput style={[styles.input, styles.code, box]} value={code} onChangeText={setCode} multiline autoCapitalize="none" autoCorrect={false} testID="code-text" />
            {!!note && <Text style={meta}>{note}{attempts > 1 ? ` It took ${attempts} tries.` : ''}</Text>}
            <View style={styles.row}>
              <Button title="Run again" size="small" variant="outline" onPress={rerun} testID="code-rerun" />
              <Button title="Explain it" size="small" variant="outline" disabled={!!busy} onPress={why} testID="code-explain" />
            </View>
            {!!explanation && <Text style={text} testID="code-explanation">{explanation}</Text>}
          </Card>
        )}
        {result && (
          <Card title={result.ok ? 'Result' : 'It did not run'} testID="code-result">
            <Text style={result.ok ? text : { color: colors.error, ...TYPOGRAPHY.body }} testID="code-output">{result.ok ? show(result.value) : result.error}</Text>
            {result.logs.length > 0 && <Text style={meta}>Printed: {result.logs.join(' | ').slice(0, 400)}</Text>}
          </Card>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  body: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 60 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm, alignItems: 'center' },
  input: { borderWidth: 1, borderRadius: 8, padding: SPACING.sm, minHeight: 60, textAlignVertical: 'top', ...TYPOGRAPHY.body },
  code: { minHeight: 140, fontFamily: 'Menlo' },
});

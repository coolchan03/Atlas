/** Python on the loaded data: write it or have the model write it, run it, read what it prints. */
import React, { useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';
import { useTheme } from '../../theme';
import { pythonSandbox } from '../../services/sandbox/pythonSandbox';
import { askModel } from '../../study/engine';
import { useHypothesisStore } from '../store';
import { datasetToCsv } from '../dataset';
import { ActionButton, LabeledInput, Notice } from './controls';
import { createHypothesisStyles } from './theme';

/** The data arrives as standard input, so the same program works on any table. */
export const STARTER_CODE = `import sys, io, warnings
warnings.filterwarnings('ignore')
import pandas as pd

df = pd.read_csv(io.StringIO(sys.stdin.read()))
print(df.describe())
print(df.corr(numeric_only=True))`;

const codeIn = (reply: string): string => (reply.match(/```(?:python)?\s*\n([\s\S]*?)```/)?.[1] ?? reply).trim();

export const CodeTab: React.FC = () => {
  const { colors } = useTheme();
  const styles = createHypothesisStyles(colors);
  const dataset = useHypothesisStore((s) => s.dataset);
  const [code, setCode] = useState(STARTER_CODE);
  const [wish, setWish] = useState('');
  const [output, setOutput] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  const run = async (): Promise<void> => {
    setBusy('Running. The first run downloads Python, which needs the internet.'); setError(''); setOutput('');
    try {
      const result = await pythonSandbox.run(code, dataset ? datasetToCsv(dataset) : '');
      setOutput(result.output || (result.ok ? 'The program printed nothing.' : ''));
      if (!result.ok) setError(result.error ?? 'The program stopped with an error.');
    } catch (e) {
      setError(String((e as Error)?.message ?? e));
    } finally { setBusy(''); }
  };
  const write = async (): Promise<void> => {
    setBusy('The model is writing the program'); setError('');
    try {
      const columns = dataset?.columns.map((c) => `${c.name} (${c.type})`).join(', ') || 'none loaded';
      const reply = await askModel(
        `Write one Python program. The data is CSV on standard input; read it with pandas.read_csv(io.StringIO(sys.stdin.read())). Columns: ${columns}. Print the results. Reply with the code only.`,
        wish,
      );
      setCode(codeIn(reply));
    } catch (e) {
      setError(String((e as Error)?.message ?? e));
    } finally { setBusy(''); }
  };

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" testID="hypothesis-code-tab">
      <Text style={styles.pageTitle}>Python on your data</Text>
      <Text style={styles.small}>
        {dataset ? `The ${dataset.rowCount} loaded rows arrive as CSV on standard input.` : 'No data is loaded. Get some on the Data tab, or write a program that needs none.'} pandas, numpy and scipy load when the program imports them.
      </Text>
      <LabeledInput label="What should it do?" hint="Optional. A loaded model writes the program." value={wish} onChangeText={setWish} testID="hypothesis-code-wish" />
      <View style={styles.row}>
        <ActionButton label="Write the code for me" disabled={!!busy || !wish.trim()} onPress={() => { void write(); }} testID="hypothesis-code-write" />
      </View>
      <TextInput style={[styles.input, styles.multiline]} value={code} onChangeText={setCode} multiline autoCapitalize="none" autoCorrect={false}
        accessibilityLabel="Python code" testID="hypothesis-code-text" />
      <View style={styles.row}>
        <ActionButton label="Run" primary disabled={!!busy || !code.trim()} onPress={() => { void run(); }} testID="hypothesis-code-run" />
        <ActionButton label="Starter code" onPress={() => setCode(STARTER_CODE)} testID="hypothesis-code-reset" />
      </View>
      <Notice text={busy} testID="hypothesis-code-busy" />
      <Notice text={error} tone="error" testID="hypothesis-code-error" />
      {!!output && <View style={styles.card}><Text style={styles.body} selectable testID="hypothesis-code-output">{output}</Text></View>}
    </ScrollView>
  );
};

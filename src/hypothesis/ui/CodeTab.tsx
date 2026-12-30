/** Python, R or SQL on the loaded data: write it or have the model write it, run it, read what it prints. */
import React, { useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';
import { useTheme } from '../../theme';
import { pythonSandbox } from '../../services/sandbox/pythonSandbox';
import { runEngine } from '../../services/sandbox/runEngine';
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

type CodeLanguage = 'python' | 'r' | 'sql';

const LANGUAGES: Record<CodeLanguage, { name: string; starter: string; reading: string; about: string }> = {
  python: { name: 'Python', starter: STARTER_CODE, reading: 'read it with pandas.read_csv(io.StringIO(sys.stdin.read()))', about: 'pandas, numpy and scipy load when the program imports them.' },
  r: { name: 'R', starter: 'data <- read.csv(text = input)\nsummary(data)\nstr(data)', reading: 'it is the text in the variable input, so read it with read.csv(text = input)', about: 'R has its statistics built in: lm, t.test, anova, arima and more.' },
  sql: { name: 'SQL', starter: 'SELECT * FROM data LIMIT 10;', reading: 'it is already loaded as the SQLite table called data', about: 'The rows are the table called data.' },
};

const codeIn = (reply: string): string => (reply.match(/```(?:python|r|sql)?\s*\n([\s\S]*?)```/i)?.[1] ?? reply).trim();

export const CodeTab: React.FC = () => {
  const { colors } = useTheme();
  const styles = createHypothesisStyles(colors);
  const dataset = useHypothesisStore((s) => s.dataset);
  const [language, setLanguage] = useState<CodeLanguage>('python');
  const [code, setCode] = useState(STARTER_CODE);
  const about = LANGUAGES[language];
  const choose = (next: CodeLanguage) => { setLanguage(next); setCode(LANGUAGES[next].starter); setOutput(''); setError(''); };
  const [wish, setWish] = useState('');
  const [output, setOutput] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  const run = async (): Promise<void> => {
    setBusy(`Running. The first run downloads ${about.name}, which needs the internet.`); setError(''); setOutput('');
    try {
      const rows = dataset ? datasetToCsv(dataset) : '';
      const result = language === 'python' ? await pythonSandbox.run(code, rows) : await runEngine(language, code, rows);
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
        `Write one ${about.name} program. The data is CSV: ${about.reading}. Columns: ${columns}. Print the results. Reply with the code only.`,
        wish,
      );
      setCode(codeIn(reply));
    } catch (e) {
      setError(String((e as Error)?.message ?? e));
    } finally { setBusy(''); }
  };

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" testID="hypothesis-code-tab">
      <Text style={styles.pageTitle}>Code on your data</Text>
      <View style={styles.row}>
        {(Object.keys(LANGUAGES) as CodeLanguage[]).map((id) => (
          <ActionButton key={id} label={LANGUAGES[id].name} primary={id === language} onPress={() => choose(id)} testID={`hypothesis-code-${id}`} />
        ))}
      </View>
      <Text style={styles.small}>
        {dataset ? `The ${dataset.rowCount} loaded rows go to the program as CSV.` : 'No data is loaded. Get some on the Data tab, or write a program that needs none.'} {about.about}
      </Text>
      <LabeledInput label="What should it do?" hint="Optional. A loaded model writes the program." value={wish} onChangeText={setWish} testID="hypothesis-code-wish" />
      <View style={styles.row}>
        <ActionButton label="Write the code for me" disabled={!!busy || !wish.trim()} onPress={() => { void write(); }} testID="hypothesis-code-write" />
      </View>
      <TextInput style={[styles.input, styles.multiline]} value={code} onChangeText={setCode} multiline autoCapitalize="none" autoCorrect={false}
        accessibilityLabel={`${about.name} code`} testID="hypothesis-code-text" />
      <View style={styles.row}>
        <ActionButton label="Run" primary disabled={!!busy || !code.trim()} onPress={() => { void run(); }} testID="hypothesis-code-run" />
        <ActionButton label="Starter code" onPress={() => setCode(about.starter)} testID="hypothesis-code-reset" />
      </View>
      <Notice text={busy} testID="hypothesis-code-busy" />
      <Notice text={error} tone="error" testID="hypothesis-code-error" />
      {!!output && <View style={styles.card}><Text style={styles.body} selectable testID="hypothesis-code-output">{output}</Text></View>}
    </ScrollView>
  );
};

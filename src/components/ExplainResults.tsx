/**
 * Asks the model to explain worked-out results or write them up as a report. The numbers are computed by the
 * app and handed to the model as text; the model explains them and is told not to add figures of its own.
 */
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';
import { generateStandalone, stopStandaloneGeneration } from '../services/engines';
import { saveMarkdown } from '../study/exportFiles';
import { logIgnored } from '../utils/logIgnored';
import { Button } from './Button';
import { MarkdownText } from './MarkdownText';
import { SendOnButton } from '../share/SendOnButton';

/** A small model reads only so much; the headline and first tables matter most. */
const MOST_CHARS = 6000;

const SYSTEM = 'You explain statistical and business analysis results to a small business owner in plain words. '
  + 'Use only the figures given to you. Never invent or recalculate a number. Say what the result means, how sure it is, '
  + 'what it does not show, and what to do next.';

const EXPLAIN = 'Explain what these results mean and what I should do about them.';
const REPORT = 'Write a short report with these headings: Summary, What was done, Findings, What it means, Limits, Next steps.';

interface Props {
  title: string;
  /** The results as text, read when a button is pressed. */
  results: () => string;
}

export const ExplainResults: React.FC<Props> = ({ title, results }) => {
  const { colors } = useTheme();
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const ask = async (request: string) => {
    setBusy(true); setError(''); setAnswer('');
    let written = '';
    try {
      const data = results().slice(0, MOST_CHARS);
      const full = await generateStandalone([
        { id: 'explain-system', role: 'system', content: SYSTEM, timestamp: 0 },
        { id: 'explain-user', role: 'user', content: `${request}\n\nResults of "${title}":\n\n${data}`, timestamp: Date.now() },
      ], (token) => { written += token; if (alive.current) setAnswer(written); });
      if (alive.current) setAnswer(full || written);
      if (alive.current && !(full || written).trim()) setError('The model returned nothing. Try again, or choose another model.');
    } catch (e) {
      if (alive.current) setError(`Could not ask the model: ${e instanceof Error ? e.message : String(e)}. Load a model, then try again.`);
    } finally {
      if (alive.current) setBusy(false);
    }
  };
  const save = () => {
    saveMarkdown(`${title.replace(/[^A-Za-z0-9]+/g, '-').toLowerCase()}-report.md`, `# ${title}\n\n${answer}\n\n---\n\n${results()}`)
      .catch(() => setError('Could not save the report.'));
  };

  return (
    <View style={[styles.box, { borderColor: colors.border }]} testID="explain-results">
      <Text style={[styles.title, { color: colors.text }]}>Ask the model</Text>
      <Text style={[styles.label, { color: colors.textSecondary }]}>Your question (optional)</Text>
      <TextInput value={question} onChangeText={setQuestion} placeholder="Your question about these results (optional)" placeholderTextColor={colors.textMuted}
        accessibilityLabel="Your question about these results" testID="explain-question"
        style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
      <View style={styles.row}>
        <Button title={question.trim() ? 'Ask' : 'Explain the results'} size="small" disabled={busy} testID="explain-ask"
          onPress={() => { void ask(question.trim() || EXPLAIN); }} />
        <Button title="Write a report" size="small" variant="outline" disabled={busy} testID="explain-report" onPress={() => { void ask(REPORT); }} />
        {busy && <Button title="Stop" size="small" variant="outline" testID="explain-stop" onPress={() => { stopStandaloneGeneration().catch(logIgnored('stop explaining')); }} />}
      </View>
      {busy && !answer && <Text style={[styles.note, { color: colors.textSecondary }]}>Reading the results...</Text>}
      {!!error && <Text style={[styles.note, { color: colors.error }]} testID="explain-error">{error}</Text>}
      {!!answer && <View testID="explain-answer"><MarkdownText>{answer}</MarkdownText></View>}
      {!!answer && !busy && <Button title="Save the report" size="small" variant="outline" onPress={save} testID="explain-save" />}
      {!busy && <SendOnButton text={[title, answer, results()].filter(Boolean).join('\n\n')} testID="explain-send" />}
    </View>
  );
};

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: 10, padding: SPACING.md, gap: SPACING.sm },
  title: { ...TYPOGRAPHY.h3 },
  label: { ...TYPOGRAPHY.label },
  note: { ...TYPOGRAPHY.bodySmall },
  input: { ...TYPOGRAPHY.body, borderWidth: 1, borderRadius: 8, paddingHorizontal: SPACING.md, minHeight: SIZES.touchTarget },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
});

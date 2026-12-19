import { logIgnored } from '../utils/logIgnored';
import React, { useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button } from './Button';
import { useTheme } from '../theme';
import { useAgentStore } from '../stores/agentStore';
import { useAppStore } from '../stores/appStore';
import { useAgentLabRunner } from '../learning/useAgentLabRunner';
import { summarizeGrades, gradeText } from '../learning/gradeSummary';
import { FONT_SIZE } from '../constants';

export function AgentLabPanel({ agentId }: { agentId: string }) {
  const { colors } = useTheme();
  const agent = useAgentStore(s => s.agents.find(a => a.id === agentId));
  const [question, setQuestion] = useState(agent?.labCase?.question ?? '');
  const [expected, setExpected] = useState(agent?.labCase?.expected ?? '');
  const { busy, run } = useAgentLabRunner(agentId);
  const current = useAppStore(s => s.activeModelId);
  const test = { question: question.trim(), expected: expected.trim() };
  if (!agent) return null;
  return <View style={styles.panel} testID="agent-testing-lab">
    <Text style={[styles.title, { color: colors.text }]}>Agent testing lab</Text>
    <Text style={{ color: colors.textSecondary }}>Local baseline: test the saved agent instructions using the local study engine (which may use the configured background model). No project retrieval or automatic memories. The grade checks expected facts, not all possible errors.</Text>
    <TextInput multiline value={question} maxLength={2000} onChangeText={setQuestion} placeholder="Repeatable question" placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border }]} testID="lab-question" />
    <TextInput multiline value={expected} maxLength={2000} onChangeText={setExpected} placeholder="Expected facts, one per line" placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border }]} testID="lab-facts" />
    <Button title={busy ? 'Testing…' : 'Save and run local test'} disabled={busy || !current || !test.question || !test.expected} onPress={() => run(test).catch(logIgnored('run(test)'))} testID="lab-run" />
    {!!agent.labRuns?.length && <View style={styles.panel} testID="lab-grades">
      <Text style={[styles.title, { color: colors.text }]}>Graded checks by model</Text>
      {summarizeGrades(agent.labRuns, agent.name).map(row => <Text key={row.model} testID={`lab-grade-${row.model}`} accessibilityLabel={`${row.model}: ${gradeText(row)}`} style={{ color: colors.textSecondary }}>
        {row.model} | {row.role} | {gradeText(row)}
      </Text>)}
    </View>}
    {(agent.labRuns ?? []).map(r => <View key={r.id} style={styles.panel}>
      <Text style={{ color: colors.text }}>{new Date(r.at).toLocaleString()} | {r.model} | {r.score === null ? 'Not graded' : `${Math.round(r.score * 100)}%`} | {(r.durationMs / 1000).toFixed(1)}s</Text>
      <Text style={{ color: colors.textSecondary }}>{r.test.question}</Text>
      <Text style={{ color: colors.textSecondary }}>Expected: {r.test.expected}</Text>
      <Text style={{ color: colors.textSecondary }}>Settings: {r.settings}</Text>
      <Text style={{ color: colors.textSecondary }}>Saved prompt: {r.prompt.slice(0, 300)}{r.prompt.length > 300 ? '…' : ''}</Text>
      <Text style={{ color: colors.text }}>{r.error ?? r.answer}</Text>
      {!!r.missing.length && <Text style={{ color: colors.error }}>Missing: {r.missing.join('; ')}</Text>}
    </View>)}
    {!!agent.labRuns?.length && <Button title="Clear test history" variant="outline" disabled={busy} onPress={() => Alert.alert('Clear test history?', 'The saved test question will remain.', [
      { text: 'Cancel', style: 'cancel' }, { text: 'Clear', style: 'destructive', onPress: () => useAgentStore.getState().updateAgent(agentId, { labRuns: [] }) },
    ])} />}
  </View>;
}
const styles = StyleSheet.create({
  panel: { gap: 8, paddingVertical: 8 },
  title: { fontSize: FONT_SIZE.subtitle, fontWeight: '400' },
  input: { borderWidth: 1, borderRadius: 8, padding: 8, minHeight: 48 },
});

import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, ActivityIndicator } from 'react-native';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors, ThemeShadows } from '../theme';
import { TYPOGRAPHY, SPACING } from '../constants';
import { useTeamStore } from '../teams/store';
import { runTeamInProject } from '../teams/runner';
import type { Team } from '../teams/types';
import { ErrorState } from '../components/ErrorState';

const KIND_LABEL: Record<string, string> = { draft: 'Draft', checks: 'Checks', review: 'Review', reply: 'Reply', revision: 'Revised draft' };

/** Run a team on a task, then show the open findings and the transcript. The transcript is also saved to the project. */
export const TeamRunPanel: React.FC<{ team: Team }> = ({ team }) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const run = useTeamStore((s) => s.runs[team.id]);
  const [task, setTask] = useState('');
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const start = async () => {
    const text = task.trim();
    if (!text || running) return;
    setRunning(true);
    setError(null);
    try {
      await runTeamInProject(team.id, text);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The run stopped.');
    } finally {
      setRunning(false);
    }
  };

  const verdict = !run
    ? null
    : run.status === 'error'
      ? `The run stopped: ${run.error ?? 'unknown error'}`
      : run.openFindings.length
        ? `${run.openFindings.length} open after ${run.rounds} round${run.rounds === 1 ? '' : 's'}. Open points are listed below.`
        : `Clean: no open findings after ${run.rounds} round${run.rounds === 1 ? '' : 's'}.`;

  return (
    <View>
      <Text style={styles.section}>Run</Text>
      <TextInput testID="team-task" style={[styles.input, styles.multi]} multiline value={task} onChangeText={setTask} placeholder="What should the writer produce?" placeholderTextColor={colors.textMuted} />
      <TouchableOpacity testID="team-run" onPress={start} disabled={running || !task.trim()} style={[styles.runBtn, (running || !task.trim()) && styles.disabled]}>
        {running ? <ActivityIndicator color={colors.primary} /> : <Text style={styles.runText}>Run team</Text>}
      </TouchableOpacity>
      {error && <ErrorState message={String(error)} />}

      {run && (
        <View testID="team-run-result">
          <Text style={styles.verdict}>{verdict}</Text>
          {run.conversationId ? <Text style={styles.meta}>Saved to a chat in the project.</Text> : <Text style={styles.meta}>Not saved to a chat: the project is locked. Unlock it and run again.</Text>}
          {run.openFindings.map((f) => (
            <View key={f.id} testID={`open-finding-${f.id}`} style={styles.card}>
              <Text style={styles.passage}>"{f.passage}"</Text>
              <Text style={styles.body}>{f.issue}</Text>
              <Text style={styles.meta}>{f.source === 'check' ? 'From a check' : 'From a reviewer'}</Text>
            </View>
          ))}
          <Text style={styles.section}>Transcript</Text>
          {run.transcript.map((e) => (
            <View key={e.id} testID={`transcript-${e.id}`} style={styles.card}>
              <Text style={styles.meta}>{e.speakerName} · {KIND_LABEL[e.kind] ?? e.kind} · round {e.round}</Text>
              <Text style={styles.body}>{e.text}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
};

const createStyles = (colors: ThemeColors, shadows: ThemeShadows) => ({
  section: { ...TYPOGRAPHY.h2, color: colors.text, marginTop: SPACING.lg, marginBottom: SPACING.sm },
  input: { ...TYPOGRAPHY.body, color: colors.text, backgroundColor: colors.surface, borderRadius: 8, borderWidth: 1, borderColor: colors.border, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, marginBottom: SPACING.sm },
  multi: { minHeight: 70, textAlignVertical: 'top' as const },
  runBtn: { backgroundColor: colors.primary, borderRadius: 8, alignItems: 'center' as const, paddingVertical: SPACING.md },
  disabled: { opacity: 0.5 },
  runText: { ...TYPOGRAPHY.body, color: colors.background },
  error: { ...TYPOGRAPHY.bodySmall, color: colors.error, marginTop: SPACING.sm },
  verdict: { ...TYPOGRAPHY.body, color: colors.text, marginTop: SPACING.md },
  card: { backgroundColor: colors.surface, borderRadius: 10, padding: SPACING.md, marginTop: SPACING.sm, ...shadows.small },
  passage: { ...TYPOGRAPHY.bodySmall, color: colors.text },
  body: { ...TYPOGRAPHY.bodySmall, color: colors.textSecondary, marginTop: 2 },
  meta: { ...TYPOGRAPHY.metaSmall, color: colors.textMuted, marginTop: 4 },
});

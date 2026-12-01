import React from 'react';
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ScreenHeader } from '../components/ScreenHeader';
import { Button } from '../components/Button';
import { useWideLayout } from '../hooks/useWideLayout';
import { documentService } from '../services/documentService';
import { cancelLongRun, pauseLongRun, removeLongRun, resumeLongRun, startLongRun } from './service';
import { useLongRuns } from './store';
import type { LongJob } from './types';

/** The most characters read from one document (about 140 pages). A longer one is cut at this point and the run says so. */
const MAX_CHARS = 280000;
const IDEAS = ['Summarize each in plain English, quoting the key clauses', 'List every obligation, deadline and penalty', 'Explain what changes for an ordinary person'];

const statusLine = (job: LongJob): string => {
  const done = job.units.filter((u) => job.results[u.id]).length;
  const word = job.status === 'running' ? 'Running' : job.status === 'paused' ? 'Paused' : job.status === 'done' ? 'Finished' : 'Cancelled';
  return `${word}: ${done} of ${job.units.length} documents`;
};

/** Start a long run over many documents, and see the runs: pause, resume, cancel, or open the chat where the results appear. The work lives in ./service. */
export const LongRunScreen: React.FC = () => {
  const { colors } = useTheme();
  const wide = useWideLayout(760);
  const navigation = useNavigation<any>();
  const jobs = useLongRuns((s) => s.jobs);
  const [docs, setDocs] = React.useState<Array<{ name: string; text: string }>>([]);
  const [instruction, setInstruction] = React.useState('');
  const [busy, setBusy] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const choose = async () => {
    setError(null);
    const { pick, types, isErrorWithCode, errorCodes } = require('@react-native-documents/picker');
    try {
      const files = await pick({ type: [types.allFiles], mode: 'import', allowMultiSelection: true });
      const read: Array<{ name: string; text: string }> = [];
      for (let i = 0; i < files.length; i += 1) {
        const name = files[i].name ?? `document ${i + 1}`;
        setBusy(`Opening ${i + 1} of ${files.length}: ${name}`);
        read.push({ name, text: await documentService.textFromPicked(files[i].uri, name, MAX_CHARS) });
      }
      setDocs((d) => [...d, ...read]);
    } catch (e: any) {
      if (!(isErrorWithCode?.(e) && e.code === errorCodes.OPERATION_CANCELED)) setError(String(e?.message || e));
    }
    setBusy(null);
  };

  const start = async () => {
    setError(null);
    try {
      const { conversationId } = await startLongRun(instruction, docs);
      setDocs([]); setInstruction('');
      navigation.navigate('Chat', { conversationId });
    } catch (e: any) { setError(String(e?.message || e)); }
  };

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']}>
      <ScreenHeader title="Long run" />
      <ScrollView contentContainerStyle={[styles.body, wide.column]} keyboardShouldPersistTaps="handled">
        <Text style={{ color: colors.textSecondary, ...TYPOGRAPHY.bodySmall }}>
          Give the AI many documents and one job, then leave it. It works through them one at a time on this phone and writes each result into a chat as it finishes. If the app is closed it stops where it was and carries on when you tap Resume. Keep the phone on charge: long runs use a lot of battery.
        </Text>
        <Button title={docs.length ? 'Add more documents' : 'Choose documents'} variant="outline" onPress={() => { void choose(); }} disabled={!!busy} testID="longrun-choose" />
        {!!busy && <Text style={{ color: colors.textMuted, ...TYPOGRAPHY.bodySmall }} testID="longrun-busy">{busy}</Text>}
        {docs.map((d, i) => <Text key={`${i}-${d.name}`} style={{ color: colors.text, ...TYPOGRAPHY.bodySmall }} testID={`longrun-doc-${i}`}>{`${d.name} (${Math.round(d.text.length / 1000)}k characters)`}</Text>)}
        <TextInput value={instruction} onChangeText={setInstruction} multiline testID="longrun-instruction" placeholder="What should be done with each document?" placeholderTextColor={colors.textMuted}
          style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]} />
        <View style={styles.chips}>
          {IDEAS.map((idea) => (
            <TouchableOpacity key={idea} onPress={() => setInstruction(idea)} style={[styles.chip, { borderColor: colors.border }]} accessibilityRole="button" accessibilityLabel={idea}>
              <Text style={{ color: colors.primary, ...TYPOGRAPHY.bodySmall }}>{idea}</Text>
            </TouchableOpacity>
          ))}
        </View>
        {!!error && <Text style={{ color: colors.error, ...TYPOGRAPHY.bodySmall }} testID="longrun-error">{error}</Text>}
        <Button title="Start long run" onPress={() => { void start(); }} disabled={!docs.length || !instruction.trim() || !!busy} testID="longrun-start" />
        {jobs.map((job) => (
          <View key={job.id} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]} testID={`longrun-job-${job.id}`}>
            <Text style={{ color: colors.text, ...TYPOGRAPHY.body }} numberOfLines={2}>{job.instruction}</Text>
            <Text style={{ color: colors.textSecondary, ...TYPOGRAPHY.bodySmall }} testID="longrun-status">{statusLine(job)}</Text>
            {!!job.note && <Text style={{ color: colors.textMuted, ...TYPOGRAPHY.bodySmall }}>{job.note}</Text>}
            <View style={styles.row}>
              <Button title="Open chat" size="small" variant="outline" onPress={() => navigation.navigate('Chat', { conversationId: job.conversationId })} testID="longrun-open" />
              {job.status === 'running' && <Button title="Pause" size="small" variant="outline" onPress={() => pauseLongRun(job.id)} testID="longrun-pause" />}
              {job.status === 'paused' && <Button title="Resume" size="small" onPress={() => resumeLongRun(job.id)} testID="longrun-resume" />}
              {(job.status === 'running' || job.status === 'paused') && <Button title="Cancel" size="small" variant="danger" onPress={() => cancelLongRun(job.id)} testID="longrun-cancel" />}
              {(job.status === 'done' || job.status === 'cancelled') && <Button title="Remove" size="small" variant="ghost" onPress={() => removeLongRun(job.id)} testID="longrun-remove" />}
            </View>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  body: { padding: SPACING.lg, gap: SPACING.md },
  input: { ...TYPOGRAPHY.body, borderWidth: 1, borderRadius: SPACING.sm, padding: SPACING.md, minHeight: 72, textAlignVertical: 'top' },
  card: { borderWidth: 1, borderRadius: SPACING.md, padding: SPACING.md, gap: SPACING.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  chip: { borderWidth: 1, borderRadius: SPACING.sm, paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
});

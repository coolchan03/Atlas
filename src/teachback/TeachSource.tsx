/** Where the words to learn from come from: paste them, upload documents, or have notes written for a topic. */
import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { Button } from '../components/Button';
import { SPACING, TYPOGRAPHY } from '../constants';
import { pickTextFiles } from '../documents/pickTextFile';
import { useTheme } from '../theme';

const MAX_SOURCE = 30000;

export const TeachSource: React.FC<{
  source: string;
  onSource: (text: string, name?: string) => void;
  onChange: (text: string) => void;
  writeNotes: (topic: string) => Promise<string>;
}> = ({ source, onSource, onChange, writeNotes }) => {
  const { colors } = useTheme();
  const [topic, setTopic] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const attempt = async (doing: string, task: () => Promise<void>) => {
    setBusy(true); setStatus(doing);
    try { await task(); } catch (e) { setStatus(e instanceof Error ? e.message : 'That did not work. Try again.'); }
    setBusy(false);
  };
  const upload = () => attempt('Reading the file…', async () => {
    const files = await pickTextFiles();
    if (!files.length) { setStatus(''); return; }
    const text = files.map((f) => f.text).join('\n\n');
    onSource(text.slice(0, MAX_SOURCE), files[0].name.replace(/\.[^.]+$/, ''));
    setStatus(text.length > MAX_SOURCE ? `Added the first ${MAX_SOURCE} characters of ${files.map((f) => f.name).join(', ')}.` : `Added ${files.map((f) => f.name).join(', ')}.`);
  });
  const write = () => attempt('Writing notes…', async () => {
    const notes = await writeNotes(topic.trim());
    onSource(notes, topic.trim());
    setStatus('These notes come from the AI\'s own knowledge. Check them before you rely on them.');
  });
  const field = { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface };

  return (
    <View style={styles.gap}>
      <TextInput value={source} onChangeText={(t) => onChange(t.slice(0, MAX_SOURCE))} multiline testID="teachback-source" placeholder="Paste the text you are learning from" placeholderTextColor={colors.textMuted} style={[styles.input, styles.tall, field]} />
      <Button title="Upload a document" variant="outline" size="small" disabled={busy} onPress={() => { void upload(); }} testID="teachback-upload" />
      <View style={styles.row}>
        <TextInput value={topic} onChangeText={setTopic} placeholder="Or name a topic" placeholderTextColor={colors.textMuted} accessibilityLabel="Topic to write notes about" testID="teachback-topic" style={[styles.input, styles.grow, field]} />
        <Button title="Write notes" variant="outline" size="small" disabled={busy || topic.trim().length < 3} onPress={() => { void write(); }} testID="teachback-write" />
      </View>
      {!!status && <Text style={[styles.meta, { color: colors.textSecondary }]} testID="teachback-source-status">{status}</Text>}
    </View>
  );
};

const styles = StyleSheet.create({
  gap: { gap: SPACING.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  grow: { flex: 1 },
  input: { ...TYPOGRAPHY.body, borderWidth: 1, borderRadius: SPACING.sm, padding: SPACING.md },
  tall: { minHeight: 120, textAlignVertical: 'top' },
  meta: { ...TYPOGRAPHY.meta },
});

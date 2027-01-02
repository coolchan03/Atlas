import React, { useRef, useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native';
import RNFS from 'react-native-fs';
import { pick, types, isErrorWithCode, errorCodes } from '@react-native-documents/picker';
import { useTheme } from '../../theme';
import { Button } from '../Button';
import { TYPOGRAPHY, SPACING } from '../../constants';
import { JOURNAL_FILE_LIMIT, parseJournal } from '../../journal/journalParse';
import { useJournalStore } from '../../stores/journalStore';
import { useAuthStore } from '../../stores/authStore';

/** Imports a journal file downloaded from the user's journal site, and chooses the words and phrases to track. */
export function JournalSection() {
  const { colors } = useTheme();
  const entries = useJournalStore(s => s.entries);
  const tracked = useJournalStore(s => s.tracked);
  const importEntries = useJournalStore(s => s.importEntries);
  const addTracked = useJournalStore(s => s.addTracked);
  const removeTracked = useJournalStore(s => s.removeTracked);
  const clear = useJournalStore(s => s.clear);
  const [term, setTerm] = useState('');
  const [busy, setBusy] = useState(false);
  const active = useRef(false);
  const locked = useAuthStore(s => s.isEnabled && s.isLocked);

  const choose = async () => {
    if (active.current) return;
    active.current = true; setBusy(true);
    try {
      const [file] = await pick({ mode: 'open', type: [types.plainText, types.allFiles], allowMultiSelection: false });
      if (!file) return;
      if (file.size != null && file.size > JOURNAL_FILE_LIMIT) throw new Error('That file is too large to be a journal.');
      const text = await RNFS.readFile(decodeURIComponent(file.uri).replace(/^file:\/\//, ''), 'utf8');
      const parsed = parseJournal(text);
      if (parsed.length === 0) throw new Error('No journal entries were found in that file. Use a plain text, Markdown or JSON export.');
      const added = importEntries(parsed);
      Alert.alert('Journal imported', `${added} new entries were added. ${parsed.length - added} were already here and were skipped.`);
    } catch (e) {
      if (isErrorWithCode(e) && e.code === errorCodes.OPERATION_CANCELED) return;
      Alert.alert('Could not import the journal', (e as Error).message);
    } finally {
      active.current = false; setBusy(false);
    }
  };

  const confirmClear = () => Alert.alert('Remove the journal?', 'All imported journal entries are removed from this phone. Your tracked terms are kept.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Remove', style: 'destructive', onPress: clear },
  ]);

  return (
    <View style={[s.card, { borderColor: colors.border }]} testID="journal-section">
      <Text style={[TYPOGRAPHY.h3, { color: colors.text }]}>Journal</Text>
      <Text style={[TYPOGRAPHY.bodySmall, { color: colors.textSecondary }]}>
        Import a journal file you downloaded (plain text, Markdown or JSON). Atlas keeps the full text on this phone and gives the model short daily summaries, plus any lines that mention what you track.
      </Text>
      <Text style={[TYPOGRAPHY.bodySmall, { color: colors.textSecondary }]} testID="journal-count">
        {entries.length === 0 ? 'No journal imported.' : `${entries.length} days imported.`}
      </Text>
      <Button title={busy ? 'Reading…' : 'Import a journal file'} disabled={busy || locked} onPress={() => { void choose(); }} testID="journal-pick" />
      <Text style={[TYPOGRAPHY.bodySmall, { color: colors.textSecondary }]}>Tracked words or phrases</Text>
      <View style={s.row}>
        <TextInput value={term} onChangeText={setTerm} placeholder="sleep, anxious, gym" placeholderTextColor={colors.textSecondary}
          style={[s.input, { color: colors.text, borderColor: colors.border }]} testID="journal-track-input" onSubmitEditing={() => { addTracked(term); setTerm(''); }}  accessibilityLabel="Tracked words or phrases" />
        <Button title="Track" disabled={!term.trim()} onPress={() => { addTracked(term); setTerm(''); }} testID="journal-track-add" />
      </View>
      {tracked.map(t => (
        <Button key={t} title={`Stop tracking “${t}”`} onPress={() => removeTracked(t)} testID={`journal-untrack-${t}`} />
      ))}
      {entries.length > 0 && <Button title="Remove the journal" onPress={confirmClear} testID="journal-clear" />}
    </View>
  );
}

const s = StyleSheet.create({
  card: { padding: SPACING.md, borderWidth: 1, borderRadius: 12, gap: SPACING.sm, marginVertical: SPACING.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  input: { flex: 1, borderWidth: 1, borderRadius: 8, paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs },
});

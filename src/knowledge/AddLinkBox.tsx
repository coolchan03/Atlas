import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { saveLinkToProject } from './saveLink';

/** A box on a project's knowledge base: paste a link, and the page is read and saved as a document. */
export const AddLinkBox: React.FC<{ projectId: string; onSaved: () => void }> = ({ projectId, onSaved }) => {
  const { colors } = useTheme();
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const save = async () => {
    setBusy(true);
    setNote('Reading the page...');
    try {
      const said = await saveLinkToProject(projectId, url);
      setNote(said);
      if (said.startsWith('Saved')) { setUrl(''); onSaved(); }
    } catch (error) {
      setNote(`Nothing was saved: ${error instanceof Error ? error.message : String(error)}`);
    } finally { setBusy(false); }
  };
  return (
    <View style={styles.wrap} testID="add-link">
      <View style={styles.row}>
        <TextInput value={url} onChangeText={setUrl} placeholder="Paste a link to save its page" placeholderTextColor={colors.textMuted}
          autoCapitalize="none" autoCorrect={false} keyboardType="url" editable={!busy}
          style={[styles.input, { color: colors.text, borderColor: colors.border }]} testID="add-link-url" />
        <Button title="Save" size="small" variant="outline" onPress={() => { void save(); }} disabled={busy || !url.trim()} testID="add-link-save" />
      </View>
      {note ? <Text style={[styles.note, { color: colors.textSecondary }]} testID="add-link-note">{note}</Text> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { gap: SPACING.xs, marginVertical: SPACING.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  input: { flex: 1, borderWidth: 1, borderRadius: 8, paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs, ...TYPOGRAPHY.bodySmall },
  note: { ...TYPOGRAPHY.meta },
});

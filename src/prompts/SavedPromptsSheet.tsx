import React, { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { AppSheet } from '../components/AppSheet';
import { useTheme } from '../theme';
import { MAX_PROMPT_TEXT, MAX_PROMPT_TITLE, STARTER_PROMPTS, type PromptDraft, type SavedPrompt } from './policy';
import { usePromptLibrary } from './store';
import { FONT_SIZE } from '../constants';

interface Props { onClose: () => void; onInsert: (text: string) => void }
function PromptEditor({ draft, onCancel, onSave }: { draft: PromptDraft; onCancel: () => void; onSave: (value: PromptDraft) => void }) {
  const { colors } = useTheme();
  const [title, setTitle] = useState(draft.title);
  const [text, setText] = useState(draft.text);
  const [error, setError] = useState('');
  const save = () => {
    try { onSave({ ...draft, title, text }); } catch (e) { setError((e as Error).message); }
  };
  return <View style={styles.form}>
    <Text style={[styles.note, { color: colors.textSecondary }]}>Saved prompts are ordinary app data, included in backups and nearby sync. Do not include passwords or private client details.</Text>
    <TextInput value={title} onChangeText={setTitle} maxLength={MAX_PROMPT_TITLE} placeholder="Prompt title" placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border }]} testID="prompt-title" />
    <TextInput value={text} onChangeText={setText} maxLength={MAX_PROMPT_TEXT} multiline textAlignVertical="top" placeholder="Reusable instructions" placeholderTextColor={colors.textMuted} style={[styles.input, styles.editor, { color: colors.text, borderColor: colors.border }]} testID="prompt-text" />
    {!!error && <Text style={{ color: colors.error }}>{error}</Text>}
    <View style={styles.actions}>
      <TouchableOpacity onPress={onCancel}><Text style={{ color: colors.textSecondary }}>Cancel</Text></TouchableOpacity>
      <TouchableOpacity onPress={save} testID="prompt-save"><Text style={{ color: colors.primary }}>Save prompt</Text></TouchableOpacity>
    </View>
  </View>;
}
function PromptCard({ prompt, onInsert, onEdit }: { prompt: SavedPrompt; onInsert: () => void; onEdit?: () => void }) {
  const { colors } = useTheme();
  const remove = () => Alert.alert('Remove saved prompt?', prompt.title, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Remove', style: 'destructive', onPress: () => usePromptLibrary.getState().remove(prompt.id) },
  ]);
  return <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]}>
    <Text style={[styles.title, { color: colors.text }]}>{prompt.title}</Text>
    <Text numberOfLines={3} style={{ color: colors.textSecondary }}>{prompt.text}</Text>
    <View style={styles.actions}>
      <TouchableOpacity onPress={onInsert} testID={`prompt-insert-${prompt.id}`}><Text style={{ color: colors.primary }}>Insert</Text></TouchableOpacity>
      {onEdit && <>
        <TouchableOpacity onPress={onEdit} testID={`prompt-edit-${prompt.id}`}><Text style={{ color: colors.text }}>Edit</Text></TouchableOpacity>
        <TouchableOpacity onPress={remove}><Text style={{ color: colors.error }}>Remove</Text></TouchableOpacity>
      </>}
    </View>
  </View>;
}
export function SavedPromptsSheet({ onClose, onInsert }: Props) {
  const { colors } = useTheme();
  const prompts = usePromptLibrary(s => s.prompts);
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState<PromptDraft | null>(null);
  const needle = query.trim().toLowerCase();
  const matches = (p: SavedPrompt) => `${p.title} ${p.text}`.toLowerCase().includes(needle);
  const insert = (p: SavedPrompt) => { onInsert(p.text); onClose(); };
  return <AppSheet visible onClose={onClose} title="Saved prompts" snapPoints={['85%']}>
    <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
      {draft ? <PromptEditor draft={draft} onCancel={() => setDraft(null)} onSave={value => { usePromptLibrary.getState().save(value); setDraft(null); }} /> : <>
        <Text style={[styles.note, { color: colors.textSecondary }]}>Insert reusable instructions into the message box. Review or edit them before sending.</Text>
        <TouchableOpacity onPress={() => setDraft({ title: '', text: '' })} testID="prompt-new"><Text style={{ color: colors.primary }}>New saved prompt</Text></TouchableOpacity>
        <TextInput value={query} onChangeText={setQuery} placeholder="Search prompts" placeholderTextColor={colors.textMuted} style={[styles.input, { borderColor: colors.border, color: colors.text }]} testID="prompt-search" />
        {prompts.filter(matches).map(p => <PromptCard key={p.id} prompt={p} onInsert={() => insert(p)} onEdit={() => setDraft(p)} />)}
        <Text style={[styles.title, { color: colors.text }]}>Starter prompts</Text>
        {STARTER_PROMPTS.filter(matches).map(p => <PromptCard key={p.id} prompt={p} onInsert={() => insert(p)} />)}
      </>}
    </ScrollView>
  </AppSheet>;
}
const styles = StyleSheet.create({
  body: { padding: 16, gap: 12, paddingBottom: 32 },
  form: { gap: 12 },
  note: { fontSize: FONT_SIZE.compact, lineHeight: 19 },
  input: { borderWidth: 1, borderRadius: 10, padding: 12 },
  editor: { minHeight: 140 },
  card: { borderWidth: 1, borderRadius: 10, padding: 12, gap: 8 },
  title: { fontWeight: '400', fontSize: FONT_SIZE.section },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 18 },
});

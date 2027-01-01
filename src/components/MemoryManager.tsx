import React, { useState } from 'react';
import { Alert, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme';
import { useAboutMe } from '../stores/aboutMeStore';
import type { MemoryMode, MemoryRule } from '../services/memorySelection';
import { EmptyState } from './EmptyState';
import { MemoryCompressor } from './MemoryCompressor';
import { FONT_SIZE } from '../constants';

const MODES: Array<{ id: MemoryMode; name: string }> = [
  { id: 'all', name: 'All (within budget)' }, { id: 'relevant', name: 'Relevant only' }, { id: 'off', name: 'Do not use' },
];
const RULES: Array<{ id?: MemoryRule; name: string }> = [
  { name: 'Default' }, { id: 'always', name: 'Always' }, { id: 'relevant', name: 'When relevant' }, { id: 'paused', name: 'Paused' },
];

function MemoryEntry({ fact }: { fact: string }) {
  const { colors } = useTheme();
  const rule = useAboutMe(s => s.memoryRules[fact]);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(fact);
  const save = () => {
    const state = useAboutMe.getState();
    if (!state.replaceMemory(state.memories.indexOf(fact), draft)) { Alert.alert('Cannot save', 'Use a nonempty, unique remembered fact.'); return; }
    setEditing(false);
  };
  const forget = () => Alert.alert('Forget this fact?', 'It will no longer be included in future prompts. Past chats may still contain it.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Forget', style: 'destructive', onPress: () => {
      const state = useAboutMe.getState();
      state.removeMemory(state.memories.indexOf(fact));
    } },
  ]);
  return <View style={[styles.item, { borderTopColor: colors.border }]}>
    {editing ? <>
      <TextInput accessibilityLabel="Edit this memory" value={draft} onChangeText={setDraft} multiline maxLength={600} style={[styles.input, { color: colors.text, borderColor: colors.border }]} testID="memory-edit-input" />
      <View style={styles.row}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Save this memory" onPress={save} testID="memory-edit-save"><Text style={{ color: colors.primary }}>Save</Text></TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Cancel editing this memory" onPress={() => setEditing(false)}><Text style={{ color: colors.textMuted }}>Cancel</Text></TouchableOpacity>
      </View>
    </> : <Text selectable style={{ color: colors.text }}>{fact}</Text>}
    <View style={styles.row}>
      {RULES.map(r => <TouchableOpacity key={r.name} onPress={() => useAboutMe.getState().setMemoryRule(fact, r.id)}
        style={[styles.chip, { borderColor: r.id === rule ? colors.primary : colors.border }]} accessibilityRole="radio" accessibilityLabel={`${r.name} for this fact`} accessibilityState={{ selected: r.id === rule }}>
        <Text style={{ color: colors.text }}>{r.name}</Text>
      </TouchableOpacity>)}
    </View>
    {!editing && <View style={styles.row}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Edit: ${fact}`} onPress={() => { setDraft(fact); setEditing(true); }}><Text style={{ color: colors.primary }}>Edit</Text></TouchableOpacity>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Forget: ${fact}`} onPress={forget}><Text style={{ color: colors.error }}>Forget</Text></TouchableOpacity>
    </View>}
  </View>;
}

export function MemoryManager() {
  const { colors } = useTheme();
  const facts = useAboutMe(s => s.memories);
  const mode = useAboutMe(s => s.memoryMode);
  const remote = useAboutMe(s => s.allowRemoteMemories);
  const [query, setQuery] = useState('');
  const shown = facts.filter(m => m.toLowerCase().includes(query.trim().toLowerCase()));
  return <View style={styles.container} testID="memory-manager">
    <MemoryCompressor />
    <Text style={[styles.heading, { color: colors.text }]}>Saved memory use</Text>
    <Text style={[styles.note, { color: colors.textSecondary }]}>Choose which saved facts the model sees. Relevant mode matches words in the request; it does not read other chats. Always facts have priority within the memory budget. Private and locked chats do not receive saved facts.</Text>
    <View style={styles.row}>
      {MODES.map(m => <TouchableOpacity key={m.id} onPress={() => useAboutMe.getState().setMemoryMode(m.id)}
        accessibilityRole="radio" accessibilityLabel={m.name} accessibilityState={{ selected: m.id === mode }} style={[styles.chip, { borderColor: m.id === mode ? colors.primary : colors.border }]} testID={`memory-mode-${m.id}`}>
        <Text style={{ color: colors.text }}>{m.name}</Text>
      </TouchableOpacity>)}
    </View>
    <View style={styles.row}>
      <Text style={[styles.flex, styles.note, { color: colors.text }]}>Allow remembered facts in connected-model prompts</Text>
      <Switch accessibilityLabel="Allow remembered facts in connected-model prompts" value={remote} onValueChange={allow => useAboutMe.getState().setAllowRemoteMemories(allow)} testID="memory-remote-use" />
    </View>
    <Text style={[styles.note, { color: colors.textMuted }]}>About You boxes and standing instructions are separate. Connected models can receive those and the current conversation.</Text>
    {!!facts.length && <TextInput value={query} onChangeText={setQuery} placeholder="Find a saved fact" placeholderTextColor={colors.textMuted} accessibilityLabel="Find a saved fact"
      style={[styles.input, { color: colors.text, borderColor: colors.border }]} testID="memory-filter" />}
    {shown.map(fact => <MemoryEntry key={fact} fact={fact} />)}
    {!shown.length && <EmptyState icon="search" title="No matching saved facts" body="Try a different search, or clear the filter." />}
  </View>;
}

const styles = StyleSheet.create({
  container: { gap: 10 },
  heading: { fontSize: FONT_SIZE.bodyLarge, fontWeight: '400' },
  note: { fontSize: FONT_SIZE.compact, lineHeight: 18 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  flex: { flex: 1 },
  chip: { borderWidth: 1, borderRadius: 8, padding: 7, minHeight: 44, justifyContent: 'center' as const },
  input: { borderWidth: 1, borderRadius: 8, padding: 9 },
  item: { borderTopWidth: 1, paddingTop: 10, gap: 8 },
});

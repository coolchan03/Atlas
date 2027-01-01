import React, { useEffect, useRef, useState } from 'react';
import { Alert, Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../../theme';
import { Button } from '../Button';
import { HISTORY_NAMES, type HistoryProvider, type HistoryPreview } from '../../imports/externalHistory';
import { pickExternalHistory, saveExternalHistory } from '../../imports/readExternalHistory';
import { useAuthStore } from '../../stores/authStore';
import { useChatStore } from '../../stores/chatStore';
import { FONT_SIZE } from '../../constants';

/** How many records one review page shows. The selection buttons still reach every page. */
export const HISTORY_PAGE_SIZE = 100;

export function HistoryImportSection() {
  const { colors } = useTheme();
  const [provider, setProvider] = useState<HistoryProvider>('chatgpt');
  const [preview, setPreview] = useState<HistoryPreview | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const active = useRef(false), live = useRef(true);
  const locked = useAuthStore(s => s.isEnabled && s.isLocked);
  const chats = useChatStore(s => s.conversations);
  const ids = new Set(chats.map(c => c.id));
  const close = () => { setPreview(null); setSelected([]); setQuery(''); setPage(0); };
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  useEffect(() => { if (locked) close(); }, [locked]);
  const pick = async () => {
    if (active.current) return;
    active.current = true; setBusy(true);
    try {
      const data = await pickExternalHistory(provider);
      const auth = useAuthStore.getState();
      if (data && live.current && !(auth.isEnabled && auth.isLocked)) {
        const existing = new Set(useChatStore.getState().conversations.map(c => c.id));
        setPreview(data); setSelected(data.chats.filter(c => !existing.has(c.key)).map(c => c.key)); setQuery(''); setPage(0);
      }
    } catch (e) { if (live.current) Alert.alert('Could not import history', (e as Error).message); }
    finally { active.current = false; if (live.current) setBusy(false); }
  };
  const save = () => {
    if (!preview || !selected.length) return;
    try {
      const count = saveExternalHistory(preview, new Set(selected));
      close(); Alert.alert('History imported', `${count} conversations added to Chats. Existing chats were not replaced.`);
    } catch (e) { Alert.alert('Could not save history', (e as Error).message); }
  };
  const filtered = preview?.chats.filter(c => c.title.toLowerCase().includes(query.toLowerCase())) ?? [];
  const allNew = preview?.chats.filter(c => !ids.has(c.key)).map(c => c.key) ?? [];
  const filteredNew = filtered.filter(c => !ids.has(c.key)).map(c => c.key);
  const pageCount = Math.max(1, Math.ceil(filtered.length / HISTORY_PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const pageRows = filtered.slice(safePage * HISTORY_PAGE_SIZE, (safePage + 1) * HISTORY_PAGE_SIZE);
  const firstOnPage = filtered.length ? safePage * HISTORY_PAGE_SIZE + 1 : 0;
  const lastOnPage = Math.min(filtered.length, (safePage + 1) * HISTORY_PAGE_SIZE);
  const changeQuery = (next: string) => { setQuery(next); setPage(0); };
  return <View style={[s.card, { borderColor: colors.border }]} testID="external-history">
    <Text style={[s.heading, { color: colors.text }]}>Import chat history</Text>
    <Text style={{ color: colors.textSecondary }}>Choose an extracted JSON file from your account export. Atlantis reads text on this phone. Imported messages become ordinary chats and may be included in your backup and sync settings. Files, images, hidden reasoning and tools are not imported.</Text>
    <View style={s.row}>{(Object.keys(HISTORY_NAMES) as HistoryProvider[]).map(id => <TouchableOpacity key={id} accessibilityRole="radio" accessibilityState={{ selected: id === provider }} disabled={busy} testID={`history-provider-${id}`} onPress={() => setProvider(id)} style={[s.choice, { borderColor: provider === id ? colors.primary : colors.border }]} accessibilityLabel={`Import from ${HISTORY_NAMES[id]}`}><Text style={{ color: colors.text }}>{HISTORY_NAMES[id]}</Text></TouchableOpacity>)}</View>
    <Text style={{ color: colors.textMuted }}>{provider === 'gemini' ? 'Choose the Gemini Apps My Activity JSON from Google Takeout. Each prompt and available reply is a separate chat. Original threads are not reconstructed.' : 'Choose the conversation JSON from the extracted account archive. ChatGPT imports the active branch. Claude imports visible text blocks.'}</Text>
    <Button title={busy ? 'Reading…' : 'Choose JSON'} disabled={busy || locked} onPress={() => { void pick(); }} testID="history-pick"/>
    <Modal visible={!!preview && !locked} animationType="slide" onRequestClose={close}>
      <SafeAreaView style={[s.fill, { backgroundColor: colors.background }]}>
        <View style={s.row}><Text style={[s.heading, s.grow, { color: colors.text }]}>Review import</Text><Button title="Cancel" size="small" variant="outline" onPress={close}/></View>
        <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
          <Text style={{ color: colors.textSecondary }}>{preview?.chats.length ?? 0} supported records, {preview?.skipped ?? 0} skipped, {preview?.omittedBlocks ?? 0} omitted or missing blocks. Exact repeats are skipped. Changed versions are kept separately.</Text>
          <View style={s.row}>
            <Button title="Select all new" size="small" disabled={!allNew.length} testID="history-select-all-new" onPress={() => setSelected(allNew)}/>
            <Button title="Select filtered" size="small" variant="outline" disabled={!filteredNew.length} testID="history-select-filtered" onPress={() => setSelected(filteredNew)}/>
            <Button title="Clear selection" size="small" variant="outline" testID="history-clear-selection" onPress={() => setSelected([])}/>
          </View>
          <TextInput value={query} onChangeText={changeQuery} placeholder="Filter by title" placeholderTextColor={colors.textMuted} style={[s.choice, { borderColor: colors.border, color: colors.text }]} testID="history-filter" accessibilityLabel="Filter by title"/>
          <View style={s.row}>
            <Button title="Previous" size="small" variant="outline" disabled={safePage <= 0} testID="history-page-prev" onPress={() => setPage(Math.max(0, safePage - 1))}/>
            <Text testID="history-page-label" style={{ color: colors.textSecondary }}>Page {safePage + 1} of {pageCount} · {filtered.length} record{filtered.length === 1 ? '' : 's'}{filtered.length ? ` (${firstOnPage}–${lastOnPage})` : ''}</Text>
            <Button title="Next" size="small" variant="outline" disabled={safePage >= pageCount - 1} testID="history-page-next" onPress={() => setPage(Math.min(pageCount - 1, safePage + 1))}/>
          </View>
          {pageRows.map(c => <TouchableOpacity key={c.key} accessibilityRole="checkbox" accessibilityState={{ checked: selected.includes(c.key), disabled: ids.has(c.key) }} disabled={ids.has(c.key)} onPress={() => setSelected(old => old.includes(c.key) ? old.filter(k => k !== c.key) : [...old, c.key])} testID={`history-select-${c.key}`} style={[s.choice, { borderColor: colors.border }]} accessibilityLabel={`${ids.has(c.key) ? "Already imported" : selected.includes(c.key) ? "Selected" : "Not selected"}: ${c.title}`}>
            <Text style={{ color: colors.text }}>{ids.has(c.key) ? 'Already imported: ' : selected.includes(c.key) ? 'Selected: ' : ''}{c.title}</Text>
            <Text style={{ color: colors.textMuted }}>{c.turns.length} messages. {c.createdAt.slice(0, 10)}</Text>
            <Text numberOfLines={3} style={{ color: colors.textSecondary }}>{c.turns[0]?.content}</Text>
          </TouchableOpacity>)}
          {!pageRows.length && <Text testID="history-no-matches" style={{ color: colors.textMuted }}>No records match this title filter.</Text>}
          {filtered.length > HISTORY_PAGE_SIZE && <Text style={{ color: colors.textMuted }}>Showing {firstOnPage}–{lastOnPage} of {filtered.length}. Select all new includes every new record on all pages. Select filtered selects the new records that match the title filter.</Text>}
          <Button title={`Import ${selected.length} selected`} disabled={!selected.length} onPress={() => Alert.alert('Add saved chats?', 'These copies stay in ordinary chat storage. Your existing history is preserved.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Import', onPress: save }])} testID="history-import"/>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  </View>;
}
const s = StyleSheet.create({ fill: { flex: 1, padding: 16 }, card: { padding: 12, borderWidth: 1, borderRadius: 12, gap: 10, marginVertical: 10 }, heading: { fontSize: FONT_SIZE.subtitle }, row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 }, choice: { borderWidth: 1, borderRadius: 8, padding: 10, gap: 4 }, grow: { flex: 1 }, content: { paddingVertical: 16, gap: 10 } });

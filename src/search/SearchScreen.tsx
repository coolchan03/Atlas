import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { useAppStore, useChatStore, useProjectStore } from '../stores';
import { canSearchChat, searchEverything, type SearchHit, type SearchKind, topPerKind } from './searchIndex';
import { commandHits } from './commandPalette';
import { useCommandPalette } from '../stores/commandPaletteStore';
import { askWhere } from './askWhere';
import { useFindOnPage } from './findOnPage';
import { searchDocuments } from './documentSearch';
import { useAgentStore } from '../stores/agentStore';
import { AVAILABLE_TOOLS } from '../services/tools/registry';
import { toolOfferedHere } from '../services/tools/shellTool';
import { FONT_SIZE } from '../constants';
import { ConnectButton } from '../connect/ConnectButton';
import { ICON_BUTTON } from '../constants/touch';

const HEADINGS: Record<SearchKind, string> = { screen: 'Pages', setting: 'Settings', chat: 'Chats', project: 'Projects', model: 'Models', document: 'Documents', agent: 'Agents', tool: 'Tools' };

/** One box that finds chats (and what was said in them), projects, models, every page, and every single setting. */
export const SearchScreen: React.FC = () => {
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const { width } = useWindowDimensions();
  const [query, setQuery] = useState('');
  const conversations = useChatStore((s) => s.conversations);
  const projects = useProjectStore((s) => s.projects);
  const models = useAppStore((s) => s.downloadedModels);
  const agents = useAgentStore((s) => s.agents);
  const favorites = useCommandPalette(s => s.favorites);
  const recent = useCommandPalette(s => s.recent);
  const commandMode = !query.trim() || query.trimStart().startsWith('>');
  // Everything that matches, so each heading can say how many there are beyond the ones listed.
  const found = useMemo(
    () => commandMode ? commandHits(query, favorites, recent) : [...searchEverything(query, { conversations, projects, agents, tools: AVAILABLE_TOOLS.filter(t => !t.hidden && toolOfferedHere(t)), models: models.map((m) => ({ id: m.id, name: m.name })) }, Number.MAX_SAFE_INTEGER), ...searchDocuments(query, projects)],
    [query, commandMode, favorites, recent, conversations, projects, models, agents],
  );
  const hits = useMemo(() => (commandMode ? found : topPerKind(found)), [found, commandMode]);
  const howMany = (k: SearchKind): string => {
    const listed = hits.filter((h) => h.kind === k).length;
    const all = found.filter((h) => h.kind === k).length;
    return all > listed ? `${listed} of ${all}` : String(listed);
  };
  const [suggested, setSuggested] = useState<{ query: string; hits: SearchHit[] } | null>(null);
  const [asking, setAsking] = useState(false);
  const [askError, setAskError] = useState<string | null>(null);
  const askAi = async () => {
    setAsking(true); setAskError(null);
    try { setSuggested({ query, hits: await askWhere(query) }); }
    catch (e) { setAskError(`Could not search by meaning: ${String((e as Error)?.message || e).slice(0, 120)}`); }
    setAsking(false);
  };
  const open = (h: SearchHit) => {
    if (h.kind === 'chat') {
      const chat = useChatStore.getState().conversations.find(c => c.id === h.id);
      if (!chat || !canSearchChat(chat, useProjectStore.getState().projects)) return;
      useChatStore.getState().setActiveConversation(h.id);
    }
    if (h.kind === 'screen') useCommandPalette.getState().visited(h.route);
    if (h.kind === 'setting') useFindOnPage.getState().show(h.title);
    navigation.navigate(h.route, h.params);
  };
  const kinds = (Object.keys(HEADINGS) as SearchKind[]).filter((k) => hits.some((h) => h.kind === k));
  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity style={ICON_BUTTON} onPress={() => navigation.goBack()} accessibilityLabel="Back"><Icon name="arrow-left" size={20} color={colors.text} /></TouchableOpacity>
        <TextInput value={query} onChangeText={setQuery} autoFocus={width < 720} placeholder="Search everything, or > for commands" placeholderTextColor={colors.textMuted}
          style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]} testID="search-input" returnKeyType="search" autoCorrect={false} />
        <ConnectButton />
      </View>
      <ScrollView style={styles.container} contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        {query.trim().length >= 2 && !hits.length && <Text style={[styles.empty, { color: colors.textMuted }]} testID="search-empty">Nothing found for "{query.trim()}".</Text>}
        {commandMode && <View style={styles.row}>
          <Text style={[styles.detail, styles.rowText, { color: colors.textSecondary }]}>Commands open app screens. Star a screen to pin it here. No chat history is saved by this palette.</Text>
          {!!recent.length && <TouchableOpacity onPress={() => useCommandPalette.getState().clearRecent()} accessibilityRole="button"><Text style={{ color: colors.primary }}>Clear recent</Text></TouchableOpacity>}
        </View>}
        {!commandMode && query.trim().length >= 4 && (
          <TouchableOpacity onPress={() => { void askAi(); }} disabled={asking} style={styles.row} accessibilityRole="button" testID="search-ask-ai">
            <Icon name="compass" size={18} color={colors.primary} />
            <View style={styles.rowText}>
              <Text style={[styles.title, { color: colors.primary }]}>{asking ? 'Looking…' : 'Find it by meaning'}</Text>
              <Text style={[styles.detail, { color: colors.textMuted }]}>Say what you want in your own words. It only points to a screen.</Text>
            </View>
          </TouchableOpacity>
        )}
        {!commandMode && !!askError && <Text style={[styles.empty, { color: colors.error }]} testID="search-ask-error">{askError}</Text>}
        {!commandMode && suggested && suggested.query === query && (
          <View>
            <Text style={[styles.heading, { color: colors.textMuted }]}>Closest by meaning</Text>
            {!suggested.hits.length && <Text style={[styles.detail, { color: colors.textMuted }]} testID="search-ask-none">No screen fits that.</Text>}
            {suggested.hits.map((h) => (
              <TouchableOpacity key={`ai-${h.id}`} style={styles.row} onPress={() => open(h)} testID={`search-ai-${h.id}`} accessibilityRole="button">
                <Icon name={h.icon} size={18} color={colors.primary} />
                <View style={styles.rowText}><Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>{h.title}</Text></View>
              </TouchableOpacity>
            ))}
          </View>
        )}
        {kinds.map((k) => (
          <View key={k}>
            <Text style={[styles.heading, { color: colors.textMuted }]} testID={`search-heading-${k}`}>{HEADINGS[k]} ({howMany(k)})</Text>
            {hits.filter((h) => h.kind === k).map((h) => (
              <View key={`${h.kind}-${h.id}`} style={styles.resultRow}>
                <TouchableOpacity style={[styles.row, styles.rowText]} onPress={() => open(h)} testID={`search-hit-${h.kind}-${h.id}`} accessibilityRole="button">
                  <Icon name={h.icon} size={18} color={colors.primary} />
                  <View style={styles.rowText}>
                    <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>{h.title}</Text>
                    {!!h.detail && <Text style={[styles.detail, { color: colors.textMuted }]} numberOfLines={2}>{h.detail}</Text>}
                  </View>
                </TouchableOpacity>
                {h.kind === 'screen' && <TouchableOpacity onPress={() => useCommandPalette.getState().toggle(h.route)} accessibilityRole="button" accessibilityLabel={`${favorites.includes(h.route) ? 'Unpin' : 'Pin'} ${h.title}`} testID={`command-pin-${h.route}`} style={styles.pin}>
                  <Icon name="star" size={19} color={favorites.includes(h.route) ? colors.primary : colors.textMuted} />
                </TouchableOpacity>}
              </View>
            ))}
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 },
  input: { flex: 1, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: FONT_SIZE.subtitle },
  list: { width: '100%', paddingHorizontal: 16, paddingBottom: 40 },
  heading: { fontSize: FONT_SIZE.small, marginTop: 16, marginBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12 },
  rowText: { flex: 1 },
  resultRow: { flexDirection: 'row', alignItems: 'center' },
  pin: { padding: 12 },
  title: { fontSize: FONT_SIZE.subtitle },
  detail: { fontSize: FONT_SIZE.small, marginTop: 2 },
  empty: { marginTop: 24, textAlign: 'center' },
});

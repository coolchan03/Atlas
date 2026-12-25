import React, { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme';
import { PROVIDERS, useSearchSettings, searchWeb } from '../services/tools/webSearchProviders';
import { DEFAULT_X_SEARCH_MODEL, useXSearchSettings } from '../services/tools/xSearch';
import { desktopExtrasAvailable } from '../windowsHost/host';
import { LocalSearxngPanel } from '../windowsHost/LocalSearxngPanel';
import { AgentReachCard } from './AgentReachCard';
import { ON_COLOR } from '../design/hues';
import { FONT_SIZE, SPACING } from '../constants';

const COLOR_FFF = ON_COLOR;


/** Tools screen: pick the web search provider and enter its address / key, with a test button. */
export function WebSearchSettings() {
  const { colors } = useTheme();
  const s = useSearchSettings();
  const [test, setTest] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const current = PROVIDERS.find((p) => p.id === s.provider)!;
  const x = useXSearchSettings();

  const runTest = async () => {
    setBusy(true);
    setTest(null);
    try {
      const r = await searchWeb('water purification boiling time', (q: string) => require('../services/tools/handlers').braveSearch(q));
      setTest(r.results.length
        ? `Working - ${r.results.length} results from ${r.provider}${r.provider !== s.provider ? ' (your choice failed: '.concat(String(r.notes.join('; ')), ')') : ''}.\nFirst: ${r.results[0].title}`
        : `No results. ${r.notes.join('; ')}`);
    } catch (e: any) {
      setTest(`Failed: ${String(e?.message || e)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
    <View style={[st.card, { backgroundColor: colors.surface }]}>
      <Text style={[st.h, { color: colors.text }]}>Web search provider</Text>
      <Text style={[st.p, { color: colors.textSecondary }]}>Used by the Web search tool. If your choice fails, the built-in metasearch, then DuckDuckGo, then Brave are tried.</Text>
      <View style={st.wrap}>
        {PROVIDERS.filter((p) => p.id !== 'local' || desktopExtrasAvailable()).map((p) => (
          <TouchableOpacity key={p.id} onPress={() => s.setProvider(p.id)} style={[st.pill, { backgroundColor: p.id === s.provider ? colors.primary : colors.background }]}>
            <Text style={[{ color: p.id === s.provider ? COLOR_FFF : colors.text }, st.optionLabel]}>{p.name}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <Text style={[st.p, [{ color: colors.textSecondary }, st.note]]}>{current.note}</Text>
      {current.id === 'local' && <LocalSearxngPanel />}
      {current.needs === 'url' && (
        <TextInput
          style={[st.input, { color: colors.text, backgroundColor: colors.background }]}
          value={s.searxngUrl}
          onChangeText={s.setSearxngUrl}
          placeholder="https://search.example.com"
          placeholderTextColor={colors.textMuted}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
        />
      )}
      {current.needs === 'key' && (
        <TextInput
          style={[st.input, { color: colors.text, backgroundColor: colors.background }]}
          value={s.keys[current.id] || ''}
          onChangeText={(k) => s.setKey(current.id, k)}
          placeholder="API key"
          placeholderTextColor={colors.textMuted}
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry
        />
      )}
      <View style={st.row}>
        <Text style={[{ color: colors.textSecondary }, st.optionLabel]}>Results per search</Text>
        {[3, 5, 8].map((n) => (
          <TouchableOpacity key={n} onPress={() => s.setResults(n)} style={[st.small, { backgroundColor: s.results === n ? colors.primary : colors.background }]}>
            <Text style={{ color: s.results === n ? COLOR_FFF : colors.text }}>{n}</Text>
          </TouchableOpacity>
        ))}
        <TouchableOpacity onPress={runTest} style={[st.test, { borderColor: colors.primary }]} disabled={busy}>
          {busy ? <ActivityIndicator size="small" color={colors.primary} /> : <Text style={{ color: colors.primary }}>Test</Text>}
        </TouchableOpacity>
      </View>
      {!!test && <Text style={[st.p, [{ color: colors.textSecondary }, st.note]]}>{test}</Text>}
    </View>
    <View style={[st.card, { backgroundColor: colors.surface }]}>
      <Text style={[st.h, { color: colors.text }]}>X search</Text>
      <Text style={[st.p, { color: colors.textSecondary }]}>Used by the x_search tool to find public posts on X. Needs an xAI API key. The key stays in this device&apos;s secure store.</Text>
      <TextInput
        style={[st.input, { color: colors.text, backgroundColor: colors.background }]}
        value={x.apiKey}
        onChangeText={x.setKey}
        placeholder="xAI API key"
        placeholderTextColor={colors.textMuted}
        autoCapitalize="none"
        autoCorrect={false}
        secureTextEntry
      />
      {x.keyStatus !== 'idle' && (
        <Text
          testID="x-search-key-status"
          style={[st.p, { color: x.keyError ? colors.error : colors.textSecondary }, st.note]}
        >
          {x.keyError || (x.keyStatus === 'saving' ? 'Saving the key...' : 'Key saved in the secure store.')}
        </Text>
      )}
      {!!x.keyError && (
        <TouchableOpacity
          testID="x-search-key-retry"
          accessibilityRole="button"
          accessibilityLabel="Save the X search key again"
          onPress={() => { void x.saveKey(); }}
          style={[st.retry, { borderColor: colors.primary }]}
        >
          <Text style={{ color: colors.primary }}>Save key again</Text>
        </TouchableOpacity>
      )}
      <TextInput
        style={[st.input, { color: colors.text, backgroundColor: colors.background }]}
        value={x.model}
        onChangeText={x.setModel}
        placeholder={DEFAULT_X_SEARCH_MODEL}
        placeholderTextColor={colors.textMuted}
        autoCapitalize="none"
        autoCorrect={false}
      />
    </View>
    <AgentReachCard />
    </>
  );
}

const st = StyleSheet.create({
  optionLabel: { fontSize: FONT_SIZE.compact },
  note: { marginTop: SPACING.sm },
  card: { borderRadius: 10, padding: 14, marginBottom: 14 },
  h: { fontSize: FONT_SIZE.bodyLarge, fontWeight: '400', marginBottom: 4 },
  p: { fontSize: FONT_SIZE.compact, lineHeight: 18 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  pill: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16 },
  input: { borderRadius: 8, padding: 10, marginTop: 10, fontSize: FONT_SIZE.body },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12, flexWrap: 'wrap' },
  small: { width: 34, height: 30, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  test: { marginLeft: 'auto', borderWidth: 1, borderRadius: 8, paddingHorizontal: 14, paddingVertical: 6 },
  retry: { alignSelf: 'flex-start', borderWidth: 1, borderRadius: 8, paddingHorizontal: 14, paddingVertical: 6, marginTop: 8 },
});

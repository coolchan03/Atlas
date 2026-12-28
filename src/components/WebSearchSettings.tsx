import React, { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { PROVIDERS, useSearchSettings, searchWeb, type SearchProvider, type SearchProviderInfo } from '../services/tools/webSearchProviders';
import { DEFAULT_X_SEARCH_MODEL, useXSearchSettings } from '../services/tools/xSearch';
import { XAI_KEY_URL } from '../services/tools/toolCredentials';
import { desktopExtrasAvailable } from '../windowsHost/host';
import { LocalSearxngPanel } from '../windowsHost/LocalSearxngPanel';
import { AgentReachCard } from './AgentReachCard';
import { FONT_SIZE, SPACING } from '../constants';
import { ExternalLinkFeedback, useExternalLink } from './ExternalLinkFeedback';

type Colors = ReturnType<typeof useTheme>['colors'];

/** Opens an outside key page in the phone or PC browser. Never logs or copies the key. */
function KeyLink({ url, label, colors, testID }: { url: string; label: string; colors: Colors; testID: string }) {
  const link = useExternalLink();
  return (
    <View>
      <TouchableOpacity
        onPress={() => { void link.open(url); }}
        style={st.keyLink}
        accessibilityRole="link"
        accessibilityLabel={label}
        testID={testID}
      >
        <Icon name="external-link" size={16} color={colors.primary} />
        <Text style={[st.linkText, { color: colors.primary }]}>{label}</Text>
      </TouchableOpacity>
      <ExternalLinkFeedback link={link} url={url} testID={testID} />
    </View>
  );
}

function KeyPanel({ provider, colors, testID }: { provider: SearchProviderInfo; colors: Colors; testID?: string }) {
  const s = useSearchSettings();
  const key = s.keys[provider.id as SearchProvider] ?? '';
  const selected = s.provider === provider.id;
  return (
    <View style={st.keyPanel} testID={testID ?? `web-key-panel-${provider.id}`}>
      <Text style={[st.p, { color: colors.textSecondary }]}>
        {selected ? `${provider.name} is in use.` : `Add a key to use ${provider.name}.`} The key is stored in this device's secure store.
      </Text>
      {!!provider.keyUrl && !!provider.keyLabel && (
        <KeyLink url={provider.keyUrl} label={provider.keyLabel} colors={colors} testID={`web-key-link-${provider.id}`} />
      )}
      <TextInput
        style={[st.input, { color: colors.text, backgroundColor: colors.background, borderColor: colors.border }]}
        value={key}
        onChangeText={(value) => s.setKey(provider.id as SearchProvider, value)}
        placeholder={`${provider.name} API key`}
        placeholderTextColor={colors.textMuted}
        accessibilityLabel={`${provider.name} API key`}
        autoCapitalize="none"
        autoCorrect={false}
        secureTextEntry
        testID={`web-key-input-${provider.id}`}
      />
      {!selected && !!key.trim() && (
        <TouchableOpacity
          onPress={() => s.setProvider(provider.id as SearchProvider)}
          style={[st.useButton, { backgroundColor: colors.primary }]}
          accessibilityRole="button"
          accessibilityLabel={`Use ${provider.name}`}
          testID={`web-key-use-${provider.id}`}
        >
          <Text style={[st.useText, { color: colors.onPrimary }]}>Use {provider.name}</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

/** Tools screen: pick the web search provider and enter its address / key, with a test button. */
export function WebSearchSettings() {
  const { colors } = useTheme();
  const s = useSearchSettings();
  const [test, setTest] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [keyTarget, setKeyTarget] = useState<SearchProvider | null>(null);
  const current = PROVIDERS.find((p) => p.id === s.provider)!;
  const x = useXSearchSettings();

  const chooseProvider = (provider: SearchProviderInfo) => {
    if (provider.needs === 'key' && !s.keys[provider.id]?.trim()) {
      setKeyTarget(provider.id as SearchProvider);
      setTest(`${provider.name} needs an API key first. Use the link below to get one.`);
      return;
    }
    if (s.setProvider(provider.id as SearchProvider)) setKeyTarget(null);
  };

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

  const keyPanel = keyTarget ? PROVIDERS.find((p) => p.id === keyTarget) : undefined;

  return (
    <>
      <View style={[st.card, { backgroundColor: colors.surface }]}>
        <Text style={[st.h, { color: colors.text }]}>Web search provider</Text>
        <Text style={[st.p, { color: colors.textSecondary }]}>Used by the Web search tool. If your choice fails, the built-in metasearch, then DuckDuckGo, then Brave are tried.</Text>
        <View style={st.wrap}>
          {PROVIDERS.filter((p) => p.id !== 'local' || desktopExtrasAvailable()).map((p) => {
            const on = p.id === s.provider;
            const locked = p.needs === 'key' && !s.keys[p.id]?.trim();
            return (
              <TouchableOpacity
                key={p.id}
                onPress={() => chooseProvider(p)}
                style={[st.pill, { backgroundColor: on ? colors.primary : colors.background, borderColor: colors.border }]}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`${p.name}${locked ? ', needs API key' : ''}`}
                testID={`web-provider-${p.id}`}
              >
                {locked && <Icon name="lock" size={13} color={on ? colors.onPrimary : colors.textMuted} />}
                <Text style={[{ color: on ? colors.onPrimary : colors.text }, st.optionLabel]}>{p.name}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
        <Text style={[st.p, [{ color: colors.textSecondary }, st.note]]}>{current.note}</Text>
        {keyPanel && <KeyPanel provider={keyPanel} colors={colors} />}
        {current.id === 'local' && <LocalSearxngPanel />}
        {current.needs === 'url' && (
          <TextInput
            style={[st.input, { color: colors.text, backgroundColor: colors.background, borderColor: colors.border }]}
            value={s.searxngUrl}
            onChangeText={s.setSearxngUrl}
            placeholder="https://search.example.com"
            placeholderTextColor={colors.textMuted}
            accessibilityLabel="SearXNG server address"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
          />
        )}
        {current.needs === 'key' && !keyPanel && <KeyPanel provider={current} colors={colors} />}
        <View style={st.row}>
          <Text style={[{ color: colors.textSecondary }, st.optionLabel]}>Results per search</Text>
          {[3, 5, 8].map((n) => (
            <TouchableOpacity
              key={n}
              onPress={() => s.setResults(n)}
              style={[st.small, { backgroundColor: s.results === n ? colors.primary : colors.background, borderColor: colors.border }]}
              accessibilityRole="button"
              accessibilityLabel={`${n} results per search`}
              accessibilityState={{ selected: s.results === n }}
              testID={`web-results-${n}`}
            >
              <Text style={{ color: s.results === n ? colors.onPrimary : colors.text }}>{n}</Text>
            </TouchableOpacity>
          ))}
          <TouchableOpacity
            onPress={runTest}
            style={[st.test, { borderColor: colors.primary }]}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel="Test web search"
            testID="web-search-test"
          >
            {busy ? <ActivityIndicator size="small" color={colors.primary} /> : <Text style={{ color: colors.primary }}>Test</Text>}
          </TouchableOpacity>
        </View>
        {!!test && <Text style={[st.p, [{ color: colors.textSecondary }, st.note]]} testID="web-search-test-note">{test}</Text>}
      </View>
      <View style={[st.card, { backgroundColor: colors.surface }]}>
        <Text style={[st.h, { color: colors.text }]}>X search</Text>
        <Text style={[st.p, { color: colors.textSecondary }]}>Used by the x_search tool to find public posts on X. Needs an xAI API key. The key stays in this device's secure store.</Text>
        <KeyLink url={XAI_KEY_URL} label="Get xAI API key" colors={colors} testID="x-search-get-key" />
        <TextInput
          style={[st.input, { color: colors.text, backgroundColor: colors.background, borderColor: colors.border }]}
          value={x.apiKey}
          onChangeText={x.setKey}
          placeholder="xAI API key"
          placeholderTextColor={colors.textMuted}
          accessibilityLabel="xAI API key"
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry
          testID="x-search-key-input"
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
          style={[st.input, { color: colors.text, backgroundColor: colors.background, borderColor: colors.border }]}
          value={x.model}
          onChangeText={x.setModel}
          placeholder={DEFAULT_X_SEARCH_MODEL}
          placeholderTextColor={colors.textMuted}
          accessibilityLabel="xAI model name"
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
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, minHeight: 48, borderRadius: 16, borderWidth: 1 },
  input: { borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, marginTop: 10, minHeight: 48, fontSize: FONT_SIZE.body, borderWidth: 1 },
  keyPanel: { marginTop: SPACING.sm, gap: SPACING.xs },
  keyLink: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 6, minHeight: 48, paddingRight: SPACING.sm },
  linkText: { fontSize: FONT_SIZE.compact },
  useButton: { minHeight: 48, borderRadius: 8, paddingHorizontal: SPACING.md, alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start' },
  useText: { fontSize: FONT_SIZE.compact },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12, flexWrap: 'wrap' },
  small: { width: 48, height: 48, borderRadius: 8, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  test: { marginLeft: 'auto', minHeight: 48, minWidth: 72, borderWidth: 1, borderRadius: 8, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  retry: { alignSelf: 'flex-start', minHeight: 48, borderWidth: 1, borderRadius: 8, paddingHorizontal: 14, marginTop: 8, alignItems: 'center', justifyContent: 'center' },
});

/**
 * Settings screen for the Windows local API server. Other programs on the same PC can use the active model through
 * http://127.0.0.1:<port>/v1 (OpenAI-compatible) and ACP, with the bearer token shown here. The server listens only on
 * 127.0.0.1 and the token is kept in the encrypted secrets store of the Windows app.
 */
import React, { useEffect, useState } from 'react';
import { Clipboard, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ScreenHeader } from '../components/ScreenHeader';
import { Button } from '../components/Button';

interface LocalApiResult {
  ok?: boolean;
  running?: boolean;
  host?: string;
  port?: number;
  url?: string;
  token?: string;
  error?: string;
}

interface LocalApiHost {
  status?: () => Promise<LocalApiResult>;
  start?: () => Promise<LocalApiResult>;
  stop?: () => Promise<LocalApiResult>;
}

const apiHost = (): LocalApiHost | undefined =>
  (globalThis as { atlasHost?: { api?: LocalApiHost } }).atlasHost?.api;

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error || 'Unknown error'));

/** Settings screen for the local API server (Windows app only). */
export const LocalApiScreen: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => {
  const { colors } = useTheme();
  const host = apiHost();
  const supported = typeof host?.status === 'function' && typeof host?.start === 'function' && typeof host?.stop === 'function';
  const [state, setState] = useState<LocalApiResult | null>(null);
  const [showToken, setShowToken] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');

  const refresh = async () => {
    if (!supported) return;
    try {
      const result = await host!.status!();
      setState(result);
      setNote(result.error ? result.error : '');
    } catch (error) {
      setNote(messageOf(error));
    }
  };

  useEffect(() => {
    void refresh();
    // Only once when the screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const run = async (action: 'start' | 'stop') => {
    if (!supported || busy) return;
    setBusy(true);
    setNote('');
    try {
      const result = action === 'start' ? await host!.start!() : await host!.stop!();
      setState((prev) => ({ ...(prev ?? {}), ...result }));
      if (result.ok === false) setNote(result.error || 'The local API server did not change. Try again.');
      else setNote(action === 'start' ? 'The local API server is on. Only this PC can reach it.' : 'The local API server is off.');
    } catch (error) {
      setNote(messageOf(error));
    } finally {
      setBusy(false);
    }
  };

  const token = state?.token ?? '';
  const url = state?.url ?? '';
  const inputStyle = [styles.input, { borderColor: colors.border }];

  if (!supported) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={embedded ? [] : ['top', 'bottom']} testID="local-api-screen">
        {!embedded && <ScreenHeader title="Local API" />}
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={[styles.title, { color: colors.text }]} testID="local-api-needs-windows">The local API needs the Windows desktop app.</Text>
          <Text style={[styles.note, { color: colors.textSecondary }]}>
            In Atlantis for Windows, other programs on this PC can use the active model through an OpenAI-compatible
            address on 127.0.0.1 and through ACP. Android and web builds do not run a local server, so there is nothing to start here.
          </Text>
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={embedded ? [] : ['top', 'bottom']} testID="local-api-screen">
      {!embedded && <ScreenHeader title="Local API" />}
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={[styles.note, { color: colors.textSecondary }]}>
          Let other programs on this Windows PC use the active model through an OpenAI-compatible address and ACP.
          The server listens only on 127.0.0.1. Any program on this PC with the token can use the active model, so
          keep the token private.
        </Text>
        <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]}>
          <Text style={[styles.title, { color: colors.text }]} testID="local-api-status">Server: {state?.running ? 'On' : 'Off'}</Text>
          {url ? (
            <>
              <Text style={[styles.label, { color: colors.textSecondary }]}>Address</Text>
              <Text style={[styles.value, inputStyle, { color: colors.text }]} selectable testID="local-api-url">{url}</Text>
            </>
          ) : null}
          {token ? (
            <>
              <Text style={[styles.label, { color: colors.textSecondary }]}>Bearer token</Text>
              <Text style={[styles.value, inputStyle, { color: colors.text }]} selectable testID="local-api-token">
                {showToken ? token : 'Hidden. Tap Show token to see it.'}
              </Text>
              <View style={styles.buttons}>
                <Button title={showToken ? 'Hide token' : 'Show token'} variant="outline" size="small" onPress={() => setShowToken((v) => !v)} testID="local-api-show-token" />
                <Button title="Copy token" variant="outline" size="small"
                  onPress={() => { Clipboard.setString(token); setNote('Token copied.'); }} testID="local-api-copy-token" />
                <Button title="Copy address" variant="outline" size="small"
                  onPress={() => { Clipboard.setString(url); setNote('Address copied.'); }} testID="local-api-copy-url" />
              </View>
            </>
          ) : null}
          <View style={styles.buttons}>
            <Button
              title={state?.running ? 'Stop server' : 'Start server'}
              onPress={() => { void run(state?.running ? 'stop' : 'start'); }}
              loading={busy}
              testID="local-api-toggle"
            />
            <Button title="Refresh" variant="outline" onPress={() => { void refresh(); }} disabled={busy} testID="local-api-refresh" />
          </View>
          {note ? <Text style={[styles.note, { color: colors.textSecondary }]} testID="local-api-note">{note}</Text> : null}
        </View>
        <Text style={[styles.note, { color: colors.textSecondary }]}>
          For chat completions, send a POST to the address with /chat/completions added, and send the token in the
          Authorization header as &quot;Bearer &lt;token&gt;&quot;. The server uses whichever model is active in Atlantis
          (a loaded on-device model or the active remote model, with backup servers and key pools).
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: SPACING.lg, paddingBottom: SPACING.xxl * 2, gap: SPACING.sm },
  card: { borderWidth: 1, borderRadius: 10, padding: SPACING.md, gap: SPACING.sm },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  title: { ...TYPOGRAPHY.body },
  label: { ...TYPOGRAPHY.bodySmall },
  value: { ...TYPOGRAPHY.bodySmall, borderWidth: 1, borderRadius: 8, padding: SPACING.sm },
  note: { ...TYPOGRAPHY.bodySmall },
  input: { borderWidth: 1 },
});

import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { callDesktop, desktopExtrasAvailable, onDesktopEvent } from './host';

type Status = { installed: boolean; running: boolean; installing: boolean; url: string; log: string[] };

/** Windows app: set up, start and stop the local SearXNG server, with the last lines of its log. Hidden elsewhere. */
export const LocalSearxngPanel: React.FC = () => {
  const { colors } = useTheme();
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(() => {
    callDesktop<Status>('searxng:status').then(setStatus).catch((e) => setError(String(e?.message || e)));
  }, []);
  useEffect(() => {
    if (!desktopExtrasAvailable()) return undefined;
    refresh();
    return onDesktopEvent((ev) => {
      if (ev.kind !== 'searxng' || !ev.line) return;
      setStatus((s) => (s ? { ...s, log: [...s.log, ev.line as string].slice(-40) } : s));
    });
  }, [refresh]);
  if (!desktopExtrasAvailable()) return null;
  const act = (name: string) => {
    setBusy(true);
    setError(null);
    callDesktop<Status>(name).then(refresh).catch((e) => setError(String(e?.message || e))).finally(() => setBusy(false));
  };
  const state = !status ? 'Checking.' : status.running ? `Running at ${status.url}.` : status.installing ? 'Setting up local SearXNG.' : status.installed ? 'Set up, not running. It starts on the next search.' : 'Not set up yet.';
  return (
    <View style={styles.wrap} testID="local-searxng">
      <Text style={[styles.meta, { color: colors.textSecondary }]} testID="local-searxng-state">{state}</Text>
      {!!status && !status.installed && (
        <Text style={[styles.meta, { color: colors.textSecondary }]}>
          The Windows app sets this up by itself on first run: it downloads uv (a Python installer, MIT licence), a private copy of Python and SearXNG (AGPL-3.0) into the Atlas data folder, about 300 MB. It runs on 127.0.0.1 only.
        </Text>
      )}
      {!!status && !status.installed && <Button title={busy ? 'Setting up' : 'Set up local SearXNG'} disabled={busy} onPress={() => act('searxng:install')} testID="local-searxng-install" />}
      {!!status?.installed && !status.running && <Button title="Start now" disabled={busy} onPress={() => act('searxng:start')} testID="local-searxng-start" />}
      {!!status?.running && <Button title="Stop" disabled={busy} onPress={() => act('searxng:stop')} testID="local-searxng-stop" />}
      {!!error && <Text style={[styles.meta, { color: colors.error }]}>{error}</Text>}
      {!!status?.log.length && <Text style={[styles.log, { color: colors.textMuted }]} testID="local-searxng-log">{status.log.slice(-8).join('\n')}</Text>}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { gap: SPACING.sm, marginTop: SPACING.sm },
  meta: { ...TYPOGRAPHY.bodySmall },
  log: { ...TYPOGRAPHY.meta },
});

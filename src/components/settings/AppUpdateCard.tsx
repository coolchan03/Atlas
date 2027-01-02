import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Switch, Text, TouchableOpacity, View } from 'react-native';
import { useTheme, useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';
import { useAppStore } from '../../stores';
import { offGridOn } from '../../atlasTools/offGrid';
import { checkForUpdate, downloadAndInstall, installedBuild, platformUpdateAvailable, UpdateCancelled, type UpdateInfo } from '../../services/appUpdate';
import { appVersionLabel } from '../../utils/appVersion';
import { FONT_SIZE } from '../../constants';
import { currentTarget } from '../../platform/featureSupport';

// Android checks the releases itself; the Windows and web apps update through their own updater when they have one.
const canUpdateHere = (): boolean => currentTarget() === 'android' || platformUpdateAvailable();

const mb = (n: number) => `${Math.max(1, Math.round(n / 1e6))} MB`;

/** Settings card: this build, whether a newer one is published, and a button that downloads and installs it. */
export function AppUpdateCard() {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const auto = useAppStore((s) => (s.settings as any)?.checkUpdates !== false);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const [state, setState] = useState<'idle' | 'checking' | 'latest' | 'available' | 'downloading' | 'error'>('idle');
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [fraction, setFraction] = useState(0);
  const [message, setMessage] = useState('');
  const [showNotes, setShowNotes] = useState(false);
  const cancelRef = useRef<() => void>(() => undefined);
  const build = installedBuild();

  const check = async () => {
    setState('checking'); setMessage('');
    try {
      const r = await checkForUpdate();
      setUpdate(r.update);
      setState(r.update ? 'available' : 'latest');
    } catch (e: any) { setState('error'); setMessage(String(e?.message || e)); }
  };
  // Looking by itself contacts GitHub, so it is skipped in off-grid mode (the button still works when asked).
  // Leaving the screen aborts the check so its answer is never applied late.
  useEffect(() => {
    if (state !== 'idle' || !auto || offGridOn()) return undefined;
    const controller = new AbortController();
    let active = true;
    setState('checking'); setMessage('');
    checkForUpdate(controller.signal)
      .then((r) => { if (!active) return; setUpdate(r.update); setState(r.update ? 'available' : 'latest'); })
      .catch((e: any) => { if (!active) return; setState('error'); setMessage(String(e?.message || e)); });
    return () => { active = false; controller.abort(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const install = async () => {
    if (!update) return;
    setState('downloading'); setFraction(0);
    try {
      const r = await downloadAndInstall(update, setFraction, (c) => { cancelRef.current = c; });
      setState('available');
      if (r === 'needs-permission') Alert.alert('One setting first', 'Android needs you to allow installs from Atlantis. Turn it on in the screen that just opened, come back, and press Download and install again.');
    } catch (e: any) {
      if (e instanceof UpdateCancelled) { setState('available'); return; }
      setState('error'); setMessage(String(e?.message || e));
    }
  };

  const size = update?.size ? ` (${mb(update.size)})` : '';
  const label = state === 'checking' ? 'Checking…' : state === 'latest' ? 'You have the latest build.' : state === 'available' && update ? `${update.name} is available${size}.` : state === 'downloading' ? `Downloading ${Math.round(fraction * 100)}%` : state === 'error' ? message : 'Not checked yet.';
  const buildText = build ? `This is build ${build}.` : platformUpdateAvailable() ? `This is version ${appVersionLabel()}.` : 'This build did not come from the release workflow, so it cannot tell if it is out of date.';
  if (!canUpdateHere()) return null;
  return (
    <View style={styles.card} testID="app-update-card">
      <Text style={styles.title}>App updates</Text>
      <Text style={styles.body}>{buildText}</Text>
      <Text style={state === 'error' ? styles.statusError : styles.status} testID="app-update-status">{label}</Text>
      <View style={styles.buttons}>
        {state === 'available' && update ? (
          <TouchableOpacity onPress={install} testID="app-update-install" accessibilityRole="button" style={styles.primaryButton} accessibilityLabel="Download and install update">
            <Text style={styles.primaryButtonText}>Download and install</Text>
          </TouchableOpacity>
        ) : state === 'downloading' ? (
          <>
            <ActivityIndicator color={colors.primary} />
            <TouchableOpacity onPress={() => cancelRef.current()} testID="app-update-cancel" accessibilityRole="button" style={styles.cancelButton} accessibilityLabel="Cancel update download">
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
          </>
        ) : state === 'checking' ? <ActivityIndicator color={colors.primary} /> : (
          <TouchableOpacity onPress={check} testID="app-update-check" accessibilityRole="button" style={styles.checkButton} accessibilityLabel="Check for updates">
            <Text style={styles.link}>Check for updates</Text>
          </TouchableOpacity>
        )}
      </View>
      {state === 'available' && !!update?.notes && (
        <View style={styles.notes}>
          <TouchableOpacity onPress={() => setShowNotes((v) => !v)} testID="app-update-notes-toggle" accessibilityRole="button" accessibilityLabel="Show or hide what is new">
            <Text style={styles.notesToggle}>{showNotes ? 'Hide what is new' : 'What is new'}</Text>
          </TouchableOpacity>
          {showNotes && <Text selectable style={styles.notesText} testID="app-update-notes">{update.notes}</Text>}
        </View>
      )}
      <View style={styles.autoRow}>
        <Text style={styles.autoText}>Check when the app opens (contacts GitHub; skipped in off-grid mode)</Text>
        <Switch accessibilityLabel="Check for updates when the app opens" value={auto} onValueChange={(v) => updateSettings({ checkUpdates: v } as any)} testID="app-update-auto" />
      </View>
    </View>
  );
}

const makeStyles = (colors: ThemeColors) => {
  const button = { borderRadius: 8, paddingHorizontal: 14, paddingVertical: 8 };
  return {
    card: { backgroundColor: colors.surface, borderRadius: 10, padding: 14, marginBottom: 12 },
    title: { color: colors.text, fontSize: FONT_SIZE.bodyLarge, fontWeight: '400' as const },
    body: { color: colors.textSecondary, fontSize: FONT_SIZE.compact, marginTop: 4 },
    status: { color: colors.text, fontSize: FONT_SIZE.compact, marginTop: 6 },
    statusError: { color: colors.error, fontSize: FONT_SIZE.compact, marginTop: 6 },
    buttons: { flexDirection: 'row' as const, gap: 8, marginTop: 8, alignItems: 'center' as const },
    primaryButton: { ...button, backgroundColor: colors.primary },
    primaryButtonText: { color: colors.background, fontWeight: '400' as const },
    cancelButton: { ...button, borderWidth: 1, borderColor: colors.border },
    cancelText: { color: colors.text },
    checkButton: { ...button, borderWidth: 1, borderColor: colors.primary },
    link: { color: colors.primary },
    notes: { marginTop: 8 },
    notesToggle: { color: colors.primary, fontSize: FONT_SIZE.compact },
    notesText: { color: colors.textMuted, fontSize: FONT_SIZE.small, marginTop: 6 },
    autoRow: { flexDirection: 'row' as const, alignItems: 'center' as const, marginTop: 10 },
    autoText: { flex: 1, color: colors.textSecondary, fontSize: FONT_SIZE.small, paddingRight: 8 },
  };
};

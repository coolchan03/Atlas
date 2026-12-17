/**
 * Picks what a tap on a canvas widget layer (or on the rest of the widget) does: quick choices for the common kinds, a list of
 * the phone's apps, and a box for anything else TAP_HELP allows. The store keeps only taps that tapTarget accepts, so the line
 * under the box says whether what is typed will work.
 */
import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { Button } from '../../components/Button';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { useTheme } from '../../theme';
import { tapTarget } from './canvasTaps';
import { launchableApps, type LaunchableApp } from './canvasApps';

/** Starting text for each quick choice; the person finishes the ones that need a name or an address. */
export const QUICK_TAPS: Array<{ label: string; value: string }> = [
  { label: 'Website', value: 'https://' },
  { label: 'Ask Atlantis', value: 'ask:' },
  { label: 'Run a task', value: 'run:' },
  { label: 'Torch', value: 'system:torch' },
  { label: 'Play or pause', value: 'system:play_pause' },
  { label: 'Camera', value: 'system:camera' },
  { label: 'Shuffle a playlist', value: 'shuffle:https://music.youtube.com/playlist?list=' },
  { label: 'Latest news', value: 'atlas://app/news' },
  { label: 'Next track', value: 'system:next_track' },
  { label: 'Volume up', value: 'system:volume_up' },
  { label: 'Flip a switch', value: 'toggle:' },
  { label: 'Settings page', value: 'intent:android.settings.' },
  { label: 'Tasker or broadcast', value: 'broadcast:' },
  { label: 'Update data', value: 'update' },
  { label: 'Redraw', value: 'refresh' },
  { label: 'Block taps', value: 'none' },
];

/** The line under the box: what the tap will do, or why it will not be kept. */
export function tapNote(typed: string): string {
  if (!typed.trim()) return 'No tap: tapping here opens the widget page in Atlantis.';
  return tapTarget(typed) ? 'This tap will work.' : 'Not a tap the widget can do yet. Finish it, or see the quick choices.';
}

interface Props {
  value?: string;
  testID: string;
  onChange: (tap: string | undefined) => void;
}

export const TapPicker: React.FC<Props> = ({ value, testID, onChange }) => {
  const { colors } = useTheme();
  const [typed, setTyped] = useState(value ?? '');
  const [apps, setApps] = useState<LaunchableApp[] | null>(null);
  const [filter, setFilter] = useState('');
  const field = [styles.input, { color: colors.text, borderColor: colors.border }];
  const muted = [styles.meta, { color: colors.textMuted }];
  const set = (t: string): void => { setTyped(t); onChange(tapTarget(t)); };
  const showApps = (): void => { launchableApps().then(setApps).catch(() => setApps([])); };
  const shown = (apps ?? []).filter((a) => a.label.toLowerCase().includes(filter.toLowerCase())).slice(0, 30);

  return (
    <View style={styles.box}>
      <Text style={muted}>Tap does</Text>
      <TextInput value={typed} onChangeText={set} autoCapitalize="none" autoCorrect={false} placeholder="https://, ask:, run:, app:, system:, toggle:, shuffle:"
        placeholderTextColor={colors.textMuted} style={field} testID={testID} />
      <Text style={muted} testID={`${testID}-note`}>{tapNote(typed)}</Text>
      <View style={styles.row}>
        {QUICK_TAPS.map((q) => <Button key={q.value} title={q.label} variant="outline" size="small" onPress={() => set(q.value)} testID={`${testID}-quick-${q.value}`} />)}
        <Button title="Open an app" variant="outline" size="small" onPress={showApps} testID={`${testID}-apps`} />
        <Button title="No tap" variant="outline" size="small" onPress={() => set('')} testID={`${testID}-none`} />
      </View>
      {apps !== null && (
        <View style={styles.box} testID={`${testID}-app-list`}>
          {apps.length === 0 ? <Text style={muted}>This device cannot list its apps. Type app: and the app's package name.</Text> : (
            <>
              <TextInput value={filter} onChangeText={setFilter} placeholder="Find an app" placeholderTextColor={colors.textMuted} style={field} />
              {shown.map((a) => (
                <Button key={a.package} title={a.label} variant="outline" size="small" onPress={() => { set(`app:${a.package}`); setApps(null); }} />
              ))}
            </>
          )}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  box: { gap: SPACING.xs },
  meta: { ...TYPOGRAPHY.meta },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
  input: { borderWidth: 1, borderRadius: 6, paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs, ...TYPOGRAPHY.body },
});

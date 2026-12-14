import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY, FONTS } from '../constants';
import { Button } from '../components/Button';
import { useLiveShell } from '../services/tools/liveShell';
import { stopLiveShell } from '../services/tools/shellTool';

/** How a finished command ended, in words. */
export function endText(c: { running: boolean; code?: number; stopped?: boolean }): string {
  if (c.running) return 'Running';
  if (c.stopped) return 'Stopped';
  return c.code === 0 ? 'Finished' : `Ended with exit code ${c.code ?? -1}`;
}

/**
 * The live command view in a coding chat on Windows: the command that runs, its folder, the end of its output as it arrives, and a
 * Stop button. Shows nothing when no command has run, and closes once a finished command is dismissed.
 */
export const LiveShellCard: React.FC = () => {
  const { colors } = useTheme();
  const current = useLiveShell((s) => s.current);
  if (!current) return null;
  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="live-shell">
      <View style={styles.top}>
        <Text style={[styles.meta, { color: current.running ? colors.primary : colors.textSecondary }]} testID="live-shell-state">{endText(current)}</Text>
        {current.running
          ? <Button title="Stop" size="small" variant="outline" onPress={() => { void stopLiveShell(); }} testID="live-shell-stop" />
          : <Button title="Close" size="small" variant="outline" onPress={() => useLiveShell.getState().dismiss()} testID="live-shell-close" />}
      </View>
      <Text style={[styles.command, { color: colors.text }]} numberOfLines={2}>{current.command}</Text>
      <Text style={[styles.meta, { color: colors.textMuted }]} numberOfLines={1}>{current.folder}</Text>
      <ScrollView style={styles.output} nestedScrollEnabled>
        <Text style={[styles.mono, { color: colors.textSecondary }]} selectable testID="live-shell-output">{current.output.slice(-2000) || 'No output yet.'}</Text>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 8, padding: SPACING.sm, gap: SPACING.xs, marginHorizontal: SPACING.md, marginBottom: SPACING.xs },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  command: { ...TYPOGRAPHY.bodySmall, fontFamily: FONTS.mono },
  meta: { ...TYPOGRAPHY.meta },
  output: { maxHeight: 140 },
  mono: { ...TYPOGRAPHY.meta, fontFamily: FONTS.mono },
});

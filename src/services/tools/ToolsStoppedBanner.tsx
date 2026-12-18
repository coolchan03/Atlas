import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { useThemedStyles } from '../../theme/useThemedStyles';
import type { ThemeColors } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { useToolKillSwitch } from './killSwitch';

/** Shown in the chat while the stop-all-tools switch is on, so a coding or tool run is never blocked without a visible reason. */
export const ToolsStoppedBanner: React.FC = () => {
  const styles = useThemedStyles(makeStyles);
  const engaged = useToolKillSwitch((s) => s.engaged);
  const release = useToolKillSwitch((s) => s.release);
  if (!engaged) return null;
  return (
    <View style={styles.row} testID="tools-stopped-banner">
      <Text style={styles.text}>Tools are stopped, so coding and other tool runs will not start.</Text>
      <TouchableOpacity onPress={release} accessibilityRole="button" testID="tools-stopped-release" style={styles.button}>
        <Text style={styles.buttonText}>Release</Text>
      </TouchableOpacity>
    </View>
  );
};

const makeStyles = (colors: ThemeColors) => ({
  row: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.sm, padding: SPACING.sm, borderWidth: 1, borderColor: colors.border, borderRadius: 6 },
  text: { ...TYPOGRAPHY.meta, color: colors.text, flex: 1 },
  button: { paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs, borderWidth: 1, borderColor: colors.border, borderRadius: 6 },
  buttonText: { ...TYPOGRAPHY.meta, color: colors.text },
});

/** A short welcome card that tells the person who Shelly is and that Atlantis is the app. */
import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors, ThemeShadows } from '../theme';
import { ShellyArt } from './ShellyArt';

interface Props {
  onDismiss: () => void;
  onOpenHelp: () => void;
}

export const ShellyIntroCard: React.FC<Props> = ({ onDismiss, onOpenHelp }) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.card} testID="shelly-intro-card">
      <View style={styles.art}><ShellyArt size={60} variant="mascot" testID="shelly-intro-art" /></View>
      <View style={styles.text}>
        <Text style={[styles.title, { color: colors.text }]}>Meet Shelly</Text>
        <Text style={[styles.body, { color: colors.textSecondary }]}>
          Atlantis is the app. Shelly is your assistant inside it: ask Shelly to answer, write, code, plan, study or use tools on this device.
        </Text>
        <View style={styles.actions}>
          <TouchableOpacity style={styles.button} onPress={onOpenHelp} testID="shelly-intro-help" accessibilityRole="button" accessibilityLabel="Open Help and Meet Shelly">
            <Text style={[styles.buttonText, { color: colors.primary }]}>Open Help</Text>
            <Icon name="chevron-right" size={14} color={colors.primary} />
          </TouchableOpacity>
          <TouchableOpacity style={styles.button} onPress={onDismiss} testID="shelly-intro-dismiss" accessibilityRole="button" accessibilityLabel="Dismiss Meet Shelly">
            <Text style={[styles.buttonText, { color: colors.textSecondary }]}>Got it</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
};

const createStyles = (colors: ThemeColors, shadows: ThemeShadows) => ({
  card: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: SPACING.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: SPACING.md,
    marginBottom: SPACING.md,
    backgroundColor: colors.surface,
    ...shadows.small,
  },
  art: { alignItems: 'center' as const, justifyContent: 'center' as const },
  text: { flex: 1, gap: SPACING.xs },
  title: { ...TYPOGRAPHY.h3 },
  body: { ...TYPOGRAPHY.bodySmall },
  actions: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.md, paddingTop: SPACING.xs },
  button: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 4, paddingVertical: SPACING.xs },
  buttonText: { ...TYPOGRAPHY.bodySmall },
});

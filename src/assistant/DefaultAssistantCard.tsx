import React from 'react';
import { Linking, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ShellyArt } from './ShellyArt';

/** Opens Android's Default apps page, where the person picks the digital assistant app. Falls back to Atlas's own app page. */
export async function openDefaultAppsSettings(send = Linking.sendIntent, settings = Linking.openSettings): Promise<void> {
  try {
    await send('android.settings.MANAGE_DEFAULT_APPS_SETTINGS');
  } catch {
    await settings();
  }
}

/**
 * Explains how to make Atlas the phone's assistant and opens the right settings page. Android does not let an app make itself
 * the assistant, so the choice stays with the person. Android only.
 */
export const DefaultAssistantCard: React.FC = () => {
  const { colors } = useTheme();
  if (Platform.OS !== 'android') return null;
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]} testID="default-assistant-card">
      <View style={styles.headRow}>
        <ShellyArt size={44} testID="shelly-assistant-art" />
        <Text style={[styles.title, { color: colors.text }]}>Use Shelly as your phone's assistant</Text>
      </View>
      <Text style={[styles.body, { color: colors.textSecondary }]}>
        Pick Atlantis under Digital assistant app. Then holding the home button, or swiping up from a bottom corner, opens a new chat with Shelly.
      </Text>
      <TouchableOpacity accessibilityRole="button" onPress={() => { openDefaultAppsSettings().catch(() => undefined); }} testID="default-assistant-open">
        <Text style={[styles.link, { color: colors.primary }]}>Open Default apps</Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 8, padding: SPACING.md, marginBottom: SPACING.lg, gap: SPACING.sm },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  title: { ...TYPOGRAPHY.h3 },
  body: { ...TYPOGRAPHY.body },
  link: { ...TYPOGRAPHY.body },
});

import React from 'react';
import { Linking, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ShellyArt } from './ShellyArt';

/** Opens Android's assistant settings, then Default apps, then Atlas's own app page as fallbacks. */
export async function openDefaultAppsSettings(send = Linking.sendIntent, settings = Linking.openSettings): Promise<void> {
  for (const action of ['android.settings.VOICE_INPUT_SETTINGS', 'android.settings.MANAGE_DEFAULT_APPS_SETTINGS']) {
    try {
      await send(action);
      return;
    } catch {
      // Try the next page.
    }
  }
  await settings();
}

/**
 * Explains how to make Atlantis the phone's assistant and opens the right settings page. Android does not let an app make itself
 * the assistant, so the choice stays with the person. Android only.
 */
export const DefaultAssistantCard: React.FC<{ onOpenLookUp?: () => void }> = ({ onOpenLookUp }) => {
  const { colors } = useTheme();
  if (Platform.OS !== 'android') return null;
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]} testID="default-assistant-card">
      <View style={styles.headRow}>
        <ShellyArt size={44} testID="shelly-assistant-art" />
        <Text style={[styles.title, { color: colors.text }]}>Use Shelly as your phone's assistant</Text>
      </View>
      <Text style={[styles.body, { color: colors.textSecondary }]}>
        Pick Atlantis under Digital assistant app. Then holding the home button, or swiping up from a bottom corner,
        opens a new chat with Shelly. To search words on the screen, take a screenshot and share it to Atlantis, or open Look up.
      </Text>
      <View style={styles.actions}>
        <TouchableOpacity accessibilityRole="button" onPress={() => { openDefaultAppsSettings().catch(() => undefined); }} testID="default-assistant-open" style={styles.action}>
          <Text style={[styles.link, { color: colors.primary }]}>Open assistant settings</Text>
        </TouchableOpacity>
        {onOpenLookUp && (
          <TouchableOpacity accessibilityRole="button" onPress={onOpenLookUp} testID="default-assistant-lookup" style={styles.action}>
            <Text style={[styles.link, { color: colors.primary }]}>Look up something on screen</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 8, padding: SPACING.md, marginBottom: SPACING.lg, gap: SPACING.sm },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  title: { ...TYPOGRAPHY.h3, flex: 1 },
  body: { ...TYPOGRAPHY.body },
  actions: { gap: SPACING.xs },
  action: { minHeight: 44, justifyContent: 'center' },
  link: { ...TYPOGRAPHY.body },
});

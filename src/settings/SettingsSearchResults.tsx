/** What the Settings search found: whole pages first, then single settings with the page each one is on. */
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SIZES, SPACING, TYPOGRAPHY } from '../design/tokens';
import { SETTINGS_INDEX } from '../search/settingsIndex.generated';
import { isScreenShown } from '../platform/featureSupport';
import { searchSettings, settingsPageTitle } from './settingsCategories';

export const SettingsSearchResults: React.FC<{ query: string; onOpen: (screen: string, params?: object) => void }> = ({ query, onOpen }) => {
  const { colors } = useTheme();
  const { pages, settings } = searchSettings(query, SETTINGS_INDEX, settingsPageTitle);
  const shownPages = pages.filter((p) => isScreenShown(p.screen));
  const shownSettings = settings.filter((s) => isScreenShown(s.route));
  if (!shownPages.length && !shownSettings.length) {
    return <Text testID="settings-no-match" style={[styles.empty, { color: colors.textSecondary }]}>No setting matches. Try another word.</Text>;
  }
  const row = ({ key, icon, title, sub, onPress }: { key: string; icon: string; title: string; sub: string; onPress: () => void }) => (
    <Pressable key={key} testID={`settings-result-${key}`} accessibilityRole="button" accessibilityLabel={title} accessibilityHint={sub} onPress={onPress}
      style={({ pressed }) => [styles.row, { borderColor: colors.border }, pressed && { backgroundColor: colors.surfaceHover }]}>
      <Icon name={icon} size={SIZES.icon.sm} color={colors.textSecondary} />
      <View style={styles.text}>
        <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
        <Text style={[styles.sub, { color: colors.textSecondary }]}>{sub}</Text>
      </View>
      <Icon name="chevron-right" size={SIZES.icon.sm} color={colors.textMuted} />
    </Pressable>
  );
  return (
    <View testID="settings-results" style={styles.wrap}>
      {shownPages.map((p) => row({ key: `page-${p.screen}-${p.title}`, icon: p.icon, title: p.title, sub: p.desc, onPress: () => onOpen(p.screen, p.params) }))}
      {shownSettings.map((s) => row({ key: `setting-${s.route}-${s.label}`, icon: 'toggle-right', title: s.label, sub: `On ${s.page}`, onPress: () => (s.params ? onOpen(s.route, s.params) : onOpen(s.route)) }))}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { gap: SPACING.xs },
  empty: { ...TYPOGRAPHY.bodySmall, padding: SPACING.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, paddingHorizontal: SPACING.md, minHeight: SIZES.touchTarget, paddingVertical: SPACING.sm, borderBottomWidth: StyleSheet.hairlineWidth },
  text: { flex: 1 },
  title: { ...TYPOGRAPHY.body },
  sub: { ...TYPOGRAPHY.meta },
});

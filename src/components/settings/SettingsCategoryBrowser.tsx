/**
 * Settings category views (W01-03): the desktop rail and detail pane, plus the category body shared by wide and
 * narrow layouts. Pure layout; SettingsScreen owns search, navigation and the selected category id.
 */
import React from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme, useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { SIZES } from '../../design/tokens';
import { shownOnly } from '../../platform/featureSupport';
import { AnimatedListItem } from '../AnimatedListItem';
import { LowPowerCard } from '../LowPowerCard';
import { PerformanceDashboardCard } from '../PerformanceDashboardCard';
import type { SettingsCategory } from '../../settings/settingsCategories';

type SettingsNavigation = { navigate: (screen: string, params?: object) => void };

export interface SettingsCategorySectionProps {
  category: SettingsCategory;
  navigation: SettingsNavigation;
  focusTrigger: number;
  themeMode: string;
  onThemeMode: (mode: 'system' | 'light' | 'dark') => void;
  userName: string;
  onUserNameChange: (name: string) => void;
  testID: string;
  showBreadcrumb?: boolean;
}

const THEME_MODES: Array<{ mode: 'system' | 'light' | 'dark'; icon: string; label: string }> = [
  { mode: 'system', icon: 'monitor', label: 'Theme: match device' },
  { mode: 'light', icon: 'sun', label: 'Theme: light' },
  { mode: 'dark', icon: 'moon', label: 'Theme: dark' },
];

const ThemeQuickPicker: React.FC<{ themeMode: string; onThemeMode: (mode: 'system' | 'light' | 'dark') => void }> = ({ themeMode, onThemeMode }) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.themeToggleRow}>
      <Text style={styles.themeToggleLabel}>Theme</Text>
      <View style={styles.themeSelector}>
        {THEME_MODES.map(({ mode, icon, label }) => (
          <TouchableOpacity
            key={mode}
            testID={`theme-option-${mode}`}
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={{ selected: themeMode === mode }}
            style={[styles.themeSelectorOption, themeMode === mode && styles.themeSelectorOptionActive]}
            onPress={() => onThemeMode(mode)}
          >
            <Icon name={icon} size={16} color={themeMode === mode ? colors.background : colors.textMuted} />
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
};

export const SettingsCategorySection: React.FC<SettingsCategorySectionProps> = ({
  category, navigation, focusTrigger, themeMode, onThemeMode, userName, onUserNameChange, testID, showBreadcrumb = false,
}) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const items = shownOnly(category.items, (item) => String(item.screen));
  return (
    <View style={styles.section} testID={testID}>
      {showBreadcrumb && <Text testID="settings-breadcrumb" style={styles.breadcrumb}>Settings / {category.label}</Text>}
      <View style={styles.groupHead}>
        <View style={styles.groupIcon}>
          <Icon name={category.icon} size={SIZES.icon.sm} color={colors.primary} />
        </View>
        <View style={styles.groupHeadText}>
          <Text style={styles.groupLabel} accessibilityRole="header">{category.label}</Text>
          <Text style={styles.groupDesc}>{category.description}</Text>
        </View>
      </View>
      {category.themeToggle && <ThemeQuickPicker themeMode={themeMode} onThemeMode={onThemeMode} />}
      {category.nameField && (
        <View style={styles.themeToggleRow}>
          <Text style={styles.themeToggleLabel}>Your name</Text>
          <TextInput
            value={userName}
            onChangeText={onUserNameChange}
            placeholder="What agents call you"
            placeholderTextColor={colors.textMuted}
            accessibilityLabel="Your name, used by agents"
            style={[styles.nameInput, { color: colors.text }]}
          />
        </View>
      )}
      {category.performanceCards && (
        <>
          <LowPowerCard />
          <PerformanceDashboardCard />
        </>
      )}
      <View style={styles.navSection}>
        {items.map((item, index) => (
          <AnimatedListItem
            key={`${item.screen}-${item.title}`}
            index={index + 1}
            staggerMs={40}
            trigger={focusTrigger}
            style={[styles.navItem, index === items.length - 1 && styles.navItemLast]}
            accessibilityRole="button"
            accessibilityLabel={`${item.title}. ${item.desc}`}
            onPress={() => (item.params ? navigation.navigate(item.screen, item.params) : navigation.navigate(item.screen))}
          >
            <View style={styles.navItemIcon}>
              <Icon name={item.icon} size={16} color={colors.textSecondary} />
            </View>
            <View style={styles.navItemContent}>
              <Text style={styles.navItemTitle}>{item.title}</Text>
              <Text style={styles.navItemDesc}>{item.desc}</Text>
            </View>
            <Icon name="chevron-right" size={16} color={colors.textMuted} />
          </AnimatedListItem>
        ))}
      </View>
    </View>
  );
};

export interface SettingsCategoryBrowserProps {
  categories: SettingsCategory[];
  selectedId: string;
  onSelect: (id: string) => void;
  renderCategory: (category: SettingsCategory) => React.ReactNode;
}

/** Wide Settings view: a vertical category rail on the left, the selected category detail pane on the right. */
export const SettingsCategoryBrowser: React.FC<SettingsCategoryBrowserProps> = ({ categories, selectedId, onSelect, renderCategory }) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const active = categories.find((category) => category.id === selectedId) ?? categories[0];
  if (!active) return null;
  return (
    <View style={styles.browser} testID="settings-category-browser">
      <View
        style={[styles.rail, { backgroundColor: colors.surface, borderColor: colors.border }]}
        testID="settings-category-rail"
      >
        {categories.map((category) => {
          const on = category.id === active.id;
          return (
            <TouchableOpacity
              key={category.id}
              testID={`settings-rail-${category.id}`}
              accessibilityRole="button"
              accessibilityLabel={`${category.label}. ${category.description}`}
              accessibilityState={{ selected: on }}
              onPress={() => onSelect(category.id)}
              style={[styles.railItem, on && { backgroundColor: colors.surfaceLight, borderColor: colors.primary }]}
            >
              <Icon name={category.icon} size={SIZES.icon.sm} color={on ? colors.primary : colors.textSecondary} />
              <Text style={[styles.railLabel, { color: on ? colors.primary : colors.text }]} numberOfLines={2}>{category.label}</Text>
              {on && <Icon name="chevron-right" size={14} color={colors.primary} />}
            </TouchableOpacity>
          );
        })}
      </View>
      <View style={styles.detail} testID="settings-detail">
        {renderCategory(active)}
      </View>
    </View>
  );
};

const createStyles = (colors: ThemeColors) => ({
  browser: { flexDirection: 'row' as const, alignItems: 'flex-start' as const, gap: SPACING.lg },
  rail: { width: 250, borderWidth: 1, borderRadius: 10, padding: SPACING.xs, gap: 2 },
  railItem: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.sm, minHeight: SIZES.touchTarget, paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs, borderWidth: 1, borderColor: 'transparent', borderRadius: 8 },
  railLabel: { ...TYPOGRAPHY.bodySmall, flex: 1, flexShrink: 1 },
  detail: { flex: 1, minWidth: 0 },
  section: { marginBottom: SPACING.lg },
  breadcrumb: { ...TYPOGRAPHY.meta, color: colors.textMuted, marginBottom: SPACING.sm },
  groupHead: { flexDirection: 'row' as const, alignItems: 'flex-start' as const, gap: SPACING.sm, marginBottom: SPACING.sm },
  groupIcon: { width: 32, height: 32, borderRadius: 8, backgroundColor: colors.surface, alignItems: 'center' as const, justifyContent: 'center' as const },
  groupHeadText: { flex: 1 },
  groupLabel: { ...TYPOGRAPHY.h3, color: colors.text },
  groupDesc: { ...TYPOGRAPHY.bodySmall, color: colors.textSecondary, marginTop: 2 },
  themeToggleRow: { flexDirection: 'row' as const, justifyContent: 'space-between' as const, alignItems: 'center' as const, backgroundColor: colors.surface, borderRadius: 8, padding: SPACING.md, marginBottom: SPACING.lg, borderWidth: 1, borderColor: colors.border },
  themeToggleLabel: { ...TYPOGRAPHY.body, color: colors.text },
  themeSelector: { flexDirection: 'row' as const, backgroundColor: colors.surfaceLight, borderRadius: 8, padding: 3, gap: 2 },
  themeSelectorOption: { width: SIZES.touchTarget, height: SIZES.touchTarget, borderRadius: 6, alignItems: 'center' as const, justifyContent: 'center' as const },
  themeSelectorOptionActive: { backgroundColor: colors.primary },
  nameInput: { ...TYPOGRAPHY.body, minWidth: 150, minHeight: SIZES.touchTarget, textAlign: 'right' as const, paddingVertical: SPACING.xs },
  navSection: { backgroundColor: colors.surface, borderRadius: 8, marginBottom: SPACING.lg, overflow: 'hidden' as const, borderWidth: 1, borderColor: colors.border },
  navItem: { flexDirection: 'row' as const, alignItems: 'center' as const, minHeight: SIZES.touchTarget, padding: SPACING.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  navItemLast: { borderBottomWidth: 0 },
  navItemIcon: { width: 28, height: 28, borderRadius: 6, backgroundColor: 'transparent', alignItems: 'center' as const, justifyContent: 'center' as const, marginRight: SPACING.md },
  navItemContent: { flex: 1 },
  navItemTitle: { ...TYPOGRAPHY.body, fontWeight: '400' as const, color: colors.text },
  navItemDesc: { ...TYPOGRAPHY.bodySmall, color: colors.textMuted, marginTop: 2 },
});

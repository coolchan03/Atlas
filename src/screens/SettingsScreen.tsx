import React, { useEffect, useState } from 'react';
import { LowPowerCard } from '../components/LowPowerCard';
import { useWideLayout } from '../hooks/useWideLayout';
import { shownOnly } from '../platform/featureSupport';
import { TileGrid } from '../components/TileGrid';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  TextInput,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreenBackground } from '../components/ScreenBackground';
import Icon from 'react-native-vector-icons/Feather';
import { AttachStep } from 'react-native-spotlight-tour';
import { useNavigation, CommonActions, CompositeNavigationProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { AnimatedEntry } from '../components/AnimatedEntry';
import { AnimatedListItem } from '../components/AnimatedListItem';
import { DebugLogsScreen } from '../components/DebugLogsScreen';
import { useSettingsSections } from '../components/settings/sectionRegistry';
import { useFocusTrigger } from '../hooks/useFocusTrigger';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors, ThemeShadows } from '../theme';
import { TYPOGRAPHY, SPACING } from '../constants';
import { useAppStore } from '../stores';
import { RootStackParamList, MainTabParamList } from '../navigation/types';
import { appVersionLabel } from '../utils/appVersion';
import { SETTINGS_CATEGORIES } from '../settings/settingsCategories';
import { SettingsSearchResults } from '../settings/SettingsSearchResults';
import { SettingsPresetsCard } from '../components/SettingsPresetsCard';
import { ON_COLOR } from '../design/hues';
import { useInWideFrame } from '../components/WideFrameContext';
import { useShellNav } from '../design/useShellNav';
import { tabTopEdges } from '../phone/tabTopEdges';

type NavigationProp = CompositeNavigationProp<
  BottomTabNavigationProp<MainTabParamList, 'SettingsTab'>,
  NativeStackNavigationProp<RootStackParamList>
>;

export const SettingsScreen: React.FC = () => {
  const navigation = useNavigation<NavigationProp>();
  const focusTrigger = useFocusTrigger();
  const { colors } = useTheme();
  const shell = useShellNav();
  const wide = useWideLayout(1180);
  const inWideFrame = useInWideFrame();
  const styles = useThemedStyles(createStyles);
  // Reactive: Sections registered at runtime show up live without an app restart.
  const settingsSections = useSettingsSections();
  const setOnboardingComplete = useAppStore((s) => s.setOnboardingComplete);
  const themeMode = useAppStore((s) => s.themeMode);
  const userName = useAppStore((s) => s.settings?.userName ?? '');
  const updateSettings = useAppStore((s) => s.updateSettings);
  const setThemeMode = useAppStore((s) => s.setThemeMode);
  const completeChecklistStep = useAppStore((s) => s.completeChecklistStep);
  const resetChecklist = useAppStore((s) => s.resetChecklist);
  const [showDebugLogs, setShowDebugLogs] = useState(false);
  const [query, setQuery] = useState('');
  const [hideAdvanced, setHideAdvanced] = useState(false);
  const advancedIds = ['performance', 'advanced', 'diagnostics'];
  const visibleCategories = hideAdvanced ? SETTINGS_CATEGORIES.filter((cat) => !advancedIds.includes(cat.id)) : SETTINGS_CATEGORIES;

  useEffect(() => {
    completeChecklistStep('exploredSettings');
  }, [completeChecklistStep]);

  const handleResetOnboarding = () => {
    setOnboardingComplete(false);
    useAppStore.setState({ shellyIntroDismissed: false });
    // Navigate to root stack and reset to Onboarding
    // getParent() reaches the RootStack from inside the Tab navigator
    navigation.getParent()?.dispatch(
      CommonActions.reset({
        index: 0,
        routes: [{ name: 'Onboarding' }],
      })
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={tabTopEdges(shell.kind)}>
      <ScreenBackground screenKey="Settings" />
      {!inWideFrame && (
        <View style={styles.header}>
          <Text style={styles.title}>Settings</Text>
        </View>
      )}
      <ScrollView style={styles.scrollView} contentContainerStyle={[styles.content, wide.column]}>
        <TileGrid wide={wide.isWide}>
        <TextInput
          testID="settings-search"
          value={query}
          onChangeText={setQuery}
          placeholder="Search settings"
          placeholderTextColor={colors.textMuted}
          accessibilityLabel="Search settings"
          style={[styles.search, { color: colors.text, borderColor: colors.border }]}
        />
        {!query.trim() && <SettingsPresetsCard />}
        {!query.trim() && (
          <TouchableOpacity
            testID="settings-toggle-advanced"
            accessibilityRole="button"
            accessibilityLabel={hideAdvanced ? 'Show advanced settings groups' : 'Hide advanced settings groups'}
            accessibilityState={{ expanded: !hideAdvanced }}
            onPress={() => setHideAdvanced((v) => !v)}
            style={[styles.advancedToggle, { borderColor: colors.border, backgroundColor: colors.surface }]}
          >
            <Icon name={hideAdvanced ? 'chevron-down' : 'chevron-up'} size={14} color={colors.textSecondary} />
            <Text style={[styles.advancedToggleText, { color: colors.textSecondary }]}>
              {hideAdvanced ? 'Show advanced groups (performance, backup, diagnostics)' : 'Hide advanced groups'}
            </Text>
          </TouchableOpacity>
        )}
        {query.trim() ? <SettingsSearchResults query={query} onOpen={(screen, params) => (navigation as any).navigate(screen, params)} /> : visibleCategories.map((cat, catIndex) => {
            const section = (
            <View key={cat.id} style={styles.section} testID={`settings-cat-${cat.id}`}>
              <Text style={styles.groupLabel} accessibilityRole="header">{cat.label}</Text>
              {cat.id === 'appearance' && (
          <View style={styles.themeToggleRow}>
            <Text style={styles.themeToggleLabel}>Theme</Text>
            <View style={styles.themeSelector}>
              {([
                { mode: 'system' as const, icon: 'monitor', label: 'Theme: match device' },
                { mode: 'light' as const, icon: 'sun', label: 'Theme: light' },
                { mode: 'dark' as const, icon: 'moon', label: 'Theme: dark' },
              ]).map(({ mode, icon, label }) => (
                <TouchableOpacity
                  key={mode}
                  testID={`theme-option-${mode}`}
                  accessibilityRole="button"
                  accessibilityLabel={label}
                  accessibilityState={{ selected: themeMode === mode }}
                  style={[
                    styles.themeSelectorOption,
                    themeMode === mode && styles.themeSelectorOptionActive,
                  ]}
                  onPress={() => setThemeMode(mode)}
                >
                  <Icon
                    name={icon}
                    size={16}
                    color={themeMode === mode ? colors.background : colors.textMuted}
                  />
                </TouchableOpacity>
              ))}
            </View>
          </View>
              )}
              {cat.id === 'memory' && (
        <View style={styles.themeToggleRow}>
          <Text style={styles.themeToggleLabel}>Your name</Text>
          <TextInput
            value={userName}
            onChangeText={(v) => updateSettings({ userName: v.slice(0, 40) } as any)}
            placeholder="What agents call you"
            placeholderTextColor={colors.textMuted}
            accessibilityLabel="Your name, used by agents"
            style={[styles.nameInput, { color: colors.text }]}
          />
        </View>
              )}
              {cat.id === 'performance' && <LowPowerCard />}
              <View style={styles.navSection}>
                {shownOnly(cat.items, (i) => String(i.screen)).map((item, index, arr) => (
                  <AnimatedListItem
                    key={item.title}
                    index={index + 1}
                    staggerMs={40}
                    trigger={focusTrigger}
                    style={[styles.navItem, index === arr.length - 1 && styles.navItemLast]}
                    accessibilityRole="button"
                    accessibilityLabel={`${item.title}. ${item.desc}`}
                    onPress={() => (item.params ? (navigation as any).navigate(item.screen, item.params) : (navigation as any).navigate(item.screen))}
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
            // The spotlight tour anchors to the first group only.
            return catIndex === 0 ? <AttachStep key={cat.id} index={5} fill>{section}</AttachStep> : section;
          })}

        {/* About */}
        <AnimatedEntry index={9} staggerMs={40} trigger={focusTrigger}>
          <View style={styles.navSection}>
            <TouchableOpacity style={[styles.navItem, styles.navItemLast]} onPress={() => navigation.navigate('About')} accessibilityRole="button" accessibilityLabel={`About. Version ${appVersionLabel()}`}>
              <View style={styles.navItemIcon}>
                <Icon name="info" size={16} color={colors.textSecondary} />
              </View>
              <View style={styles.navItemContent}>
                <Text style={styles.navItemTitle}>About</Text>
                <Text style={styles.navItemDesc}>Version {appVersionLabel()}</Text>
              </View>
              <Icon name="chevron-right" size={16} color={colors.textMuted} />
            </TouchableOpacity>
          </View>
        </AnimatedEntry>

        {/* Sections registered at runtime through the settings section registry */}
        {settingsSections.map((Section, i) => <Section key={Section.displayName ?? String(i)} />)}

        {/* Dev-only tooling - stripped from release builds */}
        {__DEV__ && (
          <AnimatedEntry index={11} staggerMs={40} trigger={focusTrigger}>
            <View style={styles.devButtonGroup}>
              <TouchableOpacity style={styles.devButton} onPress={handleResetOnboarding}>
                <Icon name="rotate-ccw" size={14} color={colors.textMuted} />
                <Text style={styles.devButtonText}>Reset Onboarding</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.devButton} onPress={resetChecklist}>
                <Icon name="list" size={14} color={colors.textMuted} />
                <Text style={styles.devButtonText}>Reset Onboarding Checklist</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.devButton} onPress={() => setShowDebugLogs(true)}>
                <Icon name="terminal" size={14} color={colors.textMuted} />
                <Text style={styles.devButtonText}>Debug Logs</Text>
              </TouchableOpacity>
            </View>
          </AnimatedEntry>
        )}

        </TileGrid>
        {__DEV__ && <DebugLogsScreen visible={showDebugLogs} onClose={() => setShowDebugLogs(false)} />}
      </ScrollView>
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors, shadows: ThemeShadows) => ({
  container: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row' as const, justifyContent: 'space-between' as const, alignItems: 'center' as const,
    paddingHorizontal: SPACING.lg, paddingVertical: SPACING.md, minHeight: 60,
    borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface, ...shadows.small, zIndex: 1,
  },
  title: { ...TYPOGRAPHY.h2, color: colors.text },
  scrollView: { flex: 1 },
  content: { paddingHorizontal: SPACING.lg, paddingTop: SPACING.lg, paddingBottom: SPACING.xxl },
  themeToggleRow: {
    flexDirection: 'row' as const, justifyContent: 'space-between' as const, alignItems: 'center' as const,
    backgroundColor: colors.surface, borderRadius: 8, padding: SPACING.md, marginBottom: SPACING.lg, ...shadows.small,
  },
  themeToggleLabel: { ...TYPOGRAPHY.body, color: colors.text },
  themeSelector: { flexDirection: 'row' as const, backgroundColor: colors.surfaceLight, borderRadius: 8, padding: 3, gap: 2 },
  themeSelectorOption: { width: 44, height: 44, borderRadius: 6, alignItems: 'center' as const, justifyContent: 'center' as const },
  themeSelectorOptionActive: { backgroundColor: colors.primary },
  search: { ...TYPOGRAPHY.body, borderWidth: 1, borderRadius: 8, paddingHorizontal: SPACING.md, minHeight: 48, marginBottom: SPACING.md },
  groupLabel: { ...TYPOGRAPHY.meta, color: colors.textSecondary, marginBottom: SPACING.xs },
  nameInput: { ...TYPOGRAPHY.body, minWidth: 150, textAlign: 'right' as const, paddingVertical: SPACING.xs },
  navSection: {
    backgroundColor: colors.surface,
    borderRadius: 8,
    marginBottom: SPACING.lg,
    overflow: 'hidden' as const,
    ...shadows.small,
  },
  navItem: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    padding: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  navItemLast: { borderBottomWidth: 0 },
  navItemIcon: {
    width: 28, height: 28, borderRadius: 6, backgroundColor: 'transparent',
    alignItems: 'center' as const, justifyContent: 'center' as const, marginRight: SPACING.md,
  },
  navItemContent: { flex: 1 },
  navItemTitle: { ...TYPOGRAPHY.body, fontWeight: '400' as const, color: colors.text },
  navItemDesc: { ...TYPOGRAPHY.bodySmall, color: colors.textMuted, marginTop: 2 },
  followSection: {
    backgroundColor: colors.surface,
    borderRadius: 8,
    marginBottom: SPACING.lg,
    overflow: 'hidden' as const,
    borderWidth: 1,
    borderColor: `${colors.primary}40`, // emerald accent so it stands out above About
    ...shadows.small,
  },
  followHeader: { padding: SPACING.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  followHeaderTitle: { ...TYPOGRAPHY.body, fontWeight: '400' as const, color: colors.primary },
  followHeaderDesc: { ...TYPOGRAPHY.bodySmall, color: colors.textMuted, marginTop: 4, lineHeight: 18 },
  followItemIcon: {
    width: 28, height: 28, borderRadius: 6, backgroundColor: `${colors.primary}1A`,
    alignItems: 'center' as const, justifyContent: 'center' as const, marginRight: SPACING.md,
  },
  section: { marginBottom: SPACING.lg },
  advancedToggle: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.xs, borderWidth: 1, borderRadius: 8, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, marginBottom: SPACING.md, minHeight: 36 },
  advancedToggleText: { ...TYPOGRAPHY.meta },
  aboutRow: {
    flexDirection: 'row' as const, justifyContent: 'space-between' as const,
    alignItems: 'center' as const, marginBottom: SPACING.sm,
  },
  aboutLabel: { ...TYPOGRAPHY.body, color: colors.textSecondary },
  aboutValue: { ...TYPOGRAPHY.body, fontWeight: '400' as const, color: colors.text },
  aboutText: { ...TYPOGRAPHY.bodySmall, color: colors.textMuted, lineHeight: 18 },
  privacyCard: { alignItems: 'center' as const, backgroundColor: colors.surface },
  privacyIconContainer: {
    width: 36, height: 36, borderRadius: 18, backgroundColor: 'transparent',
    alignItems: 'center' as const, justifyContent: 'center' as const, marginBottom: SPACING.md,
  },
  privacyTitle: { ...TYPOGRAPHY.h3, color: colors.text, marginBottom: SPACING.sm },
  privacyText: { ...TYPOGRAPHY.body, color: colors.textSecondary, textAlign: 'center' as const, lineHeight: 20 },
  devButton: {
    flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'center' as const,
    gap: SPACING.sm, paddingVertical: SPACING.md, marginTop: SPACING.lg,
    borderWidth: 1, borderColor: colors.border, borderStyle: 'dashed' as const, borderRadius: 6,
  },
  devButtonGroup: { gap: 12 },
  devButtonText: { ...TYPOGRAPHY.bodySmall, color: colors.textMuted },
  proCardText: { flex: 1 },
  proTitleRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.sm, marginBottom: 2 },
  proBadge: { backgroundColor: colors.primary, borderRadius: 20, paddingHorizontal: SPACING.sm, paddingVertical: 2 },
  proBadgeText: { ...TYPOGRAPHY.labelSmall, color: ON_COLOR, letterSpacing: 0.5 },
  proDesc: { ...TYPOGRAPHY.bodySmall, color: colors.textSecondary },
  proIconContainer: { width: 44, height: 44, borderRadius: 22, backgroundColor: `${colors.primary}1A`, alignItems: 'center' as const, justifyContent: 'center' as const },
  proNavButton: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    backgroundColor: colors.surface,
    borderRadius: 8,
    padding: SPACING.md,
    gap: SPACING.md,
    marginBottom: SPACING.lg,
    ...shadows.small,
  },
  proNavTitle: {
    ...TYPOGRAPHY.body,
    color: colors.text,
  },
});

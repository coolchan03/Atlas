import React, { useEffect, useState } from 'react';
import { useWideLayout } from '../hooks/useWideLayout';
import { View, Text, ScrollView, TouchableOpacity, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreenBackground } from '../components/ScreenBackground';
import Icon from 'react-native-vector-icons/Feather';
import { AttachStep } from 'react-native-spotlight-tour';
import { useNavigation, CommonActions, CompositeNavigationProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { AnimatedEntry } from '../components/AnimatedEntry';
import { DebugLogsScreen } from '../components/DebugLogsScreen';
import { useSettingsSections } from '../components/settings/sectionRegistry';
import { SettingsCategoryBrowser, SettingsCategorySection } from '../components/settings/SettingsCategoryBrowser';
import { useFocusTrigger } from '../hooks/useFocusTrigger';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors, ThemeShadows } from '../theme';
import { TYPOGRAPHY, SPACING } from '../constants';
import { SIZES } from '../design/tokens';
import { useAppStore } from '../stores';
import { RootStackParamList, MainTabParamList } from '../navigation/types';
import { appVersionLabel } from '../utils/appVersion';
import { SETTINGS_CATEGORIES } from '../settings/settingsCategories';
import { SettingsSearchResults } from '../settings/SettingsSearchResults';
import { SettingsPresetsCard } from '../components/SettingsPresetsCard';
import { useInWideFrame } from '../components/WideFrameContext';
import { useShellNav } from '../design/useShellNav';
import { tabTopEdges } from '../phone/tabTopEdges';
import { ConnectButton } from '../connect/ConnectButton';

type NavigationProp = CompositeNavigationProp<
  BottomTabNavigationProp<MainTabParamList, 'SettingsTab'>,
  NativeStackNavigationProp<RootStackParamList>
>;

const ADVANCED_IDS = ['desktop', 'advanced'];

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
  const [selectedCategoryId, setSelectedCategoryId] = useState(SETTINGS_CATEGORIES[0].id);
  const visibleCategories = hideAdvanced ? SETTINGS_CATEGORIES.filter((cat) => !ADVANCED_IDS.includes(cat.id)) : SETTINGS_CATEGORIES;
  const activeCategory = visibleCategories.find((cat) => cat.id === selectedCategoryId) ?? visibleCategories[0];

  useEffect(() => {
    completeChecklistStep('exploredSettings');
  }, [completeChecklistStep]);

  const handleResetOnboarding = () => {
    setOnboardingComplete(false);
    useAppStore.setState({ shellyIntroDismissed: false });
    // Navigate to root stack and reset to Onboarding.
    navigation.getParent()?.dispatch(
      CommonActions.reset({
        index: 0,
        routes: [{ name: 'Onboarding' }],
      })
    );
  };

  const openScreen = (screen: string, params?: object) => (params ? (navigation as any).navigate(screen, params) : (navigation as any).navigate(screen));
  const toggleAdvanced = () => {
    const next = !hideAdvanced;
    setHideAdvanced(next);
    if (next && ADVANCED_IDS.includes(selectedCategoryId)) {
      const first = SETTINGS_CATEGORIES.find((category) => !ADVANCED_IDS.includes(category.id));
      if (first) setSelectedCategoryId(first.id);
    }
  };
  const sectionFor = (category: typeof SETTINGS_CATEGORIES[number], showBreadcrumb: boolean) => (
    <SettingsCategorySection
      key={category.id}
      category={category}
      navigation={{ navigate: openScreen }}
      focusTrigger={focusTrigger}
      themeMode={themeMode}
      onThemeMode={(mode) => setThemeMode(mode)}
      userName={userName}
      onUserNameChange={(name) => updateSettings({ userName: name.slice(0, 40) } as any)}
      testID={`settings-cat-${category.id}`}
      showBreadcrumb={showBreadcrumb}
    />
  );
  const searching = !!query.trim();

  return (
    <SafeAreaView style={styles.container} edges={tabTopEdges(shell.kind)}>
      <ScreenBackground screenKey="Settings" />
      {!inWideFrame && (
        <View style={styles.header}>
          <Text style={styles.title}>Settings</Text>
          <ConnectButton />
        </View>
      )}
      <ScrollView keyboardShouldPersistTaps="handled" style={styles.scrollView} contentContainerStyle={[styles.content, wide.column]}>
        <View style={styles.searchWrap}>
          <TextInput
            testID="settings-search"
            value={query}
            onChangeText={setQuery}
            placeholder="Search settings"
            placeholderTextColor={colors.textMuted}
            accessibilityLabel="Search settings"
            returnKeyType="search"
            autoCorrect={false}
            style={[styles.search, { color: colors.text, borderColor: colors.border }]}
          />
          {!!query && (
            <TouchableOpacity
              testID="settings-search-clear"
              accessibilityRole="button"
              accessibilityLabel="Clear settings search"
              onPress={() => setQuery('')}
              style={styles.searchClear}
            >
              <Icon name="x" size={16} color={colors.textSecondary} />
            </TouchableOpacity>
          )}
        </View>
        {!searching && <SettingsPresetsCard />}
        {!searching && (
          <TouchableOpacity
            testID="settings-toggle-advanced"
            accessibilityRole="button"
            accessibilityLabel={hideAdvanced ? 'Show advanced settings groups' : 'Hide advanced settings groups'}
            accessibilityState={{ expanded: !hideAdvanced }}
            onPress={toggleAdvanced}
            style={[styles.advancedToggle, { borderColor: colors.border, backgroundColor: colors.surface }]}
          >
            <Icon name={hideAdvanced ? 'chevron-down' : 'chevron-up'} size={14} color={colors.textSecondary} />
            <Text style={[styles.advancedToggleText, { color: colors.textSecondary }]}>
              {hideAdvanced ? 'Show advanced groups (desktop and diagnostics)' : 'Hide advanced groups'}
            </Text>
          </TouchableOpacity>
        )}

        {searching ? (
          <View testID="settings-search-view">
            <SettingsSearchResults query={query} onOpen={openScreen} />
          </View>
        ) : wide.isWide && activeCategory ? (
          <AttachStep index={5} fill>
            <SettingsCategoryBrowser
              categories={visibleCategories}
              selectedId={activeCategory.id}
              onSelect={setSelectedCategoryId}
              renderCategory={(category) => sectionFor(category, true)}
            />
          </AttachStep>
        ) : (
          visibleCategories.map((category, index) => {
            const section = sectionFor(category, false);
            // The spotlight tour anchors to the first group only on narrow screens.
            return index === 0 ? <AttachStep key={category.id} index={5} fill>{section}</AttachStep> : section;
          })
        )}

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
        {settingsSections.map((Section, index) => <Section key={Section.displayName ?? String(index)} />)}

        {/* Dev-only tooling - stripped from release builds */}
        {__DEV__ && (
          <AnimatedEntry index={11} staggerMs={40} trigger={focusTrigger}>
            <View style={styles.devButtonGroup}>
              <TouchableOpacity style={styles.devButton} onPress={handleResetOnboarding} accessibilityRole="button" accessibilityLabel="Reset onboarding" testID="settings-dev-reset-onboarding">
                <Icon name="rotate-ccw" size={14} color={colors.textMuted} />
                <Text style={styles.devButtonText}>Reset Onboarding</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.devButton} onPress={resetChecklist} accessibilityRole="button" accessibilityLabel="Reset onboarding checklist" testID="settings-dev-reset-checklist">
                <Icon name="list" size={14} color={colors.textMuted} />
                <Text style={styles.devButtonText}>Reset Onboarding Checklist</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.devButton} onPress={() => setShowDebugLogs(true)} accessibilityRole="button" accessibilityLabel="Open debug logs" testID="settings-dev-debug-logs">
                <Icon name="terminal" size={14} color={colors.textMuted} />
                <Text style={styles.devButtonText}>Debug Logs</Text>
              </TouchableOpacity>
            </View>
          </AnimatedEntry>
        )}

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
  searchWrap: { position: 'relative' as const, marginBottom: SPACING.md },
  search: { ...TYPOGRAPHY.body, borderWidth: 1, borderRadius: 8, paddingHorizontal: SPACING.md, paddingRight: SPACING.xxl, minHeight: SIZES.touchTarget },
  searchClear: { position: 'absolute' as const, right: 0, top: 0, bottom: 0, width: SIZES.touchTarget, alignItems: 'center' as const, justifyContent: 'center' as const },
  advancedToggle: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.xs, borderWidth: 1, borderRadius: 8, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, marginBottom: SPACING.md, minHeight: 48 },
  advancedToggleText: { ...TYPOGRAPHY.meta },
  navSection: {
    backgroundColor: colors.surface,
    borderRadius: 8,
    marginBottom: SPACING.lg,
    overflow: 'hidden' as const,
    borderWidth: 1,
    borderColor: colors.border,
  },
  navItem: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    padding: SPACING.md,
    minHeight: SIZES.touchTarget,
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
  navItemDesc: { ...TYPOGRAPHY.bodySmall, color: colors.textMuted, marginTop: SPACING.xxs },
  devButton: {
    flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'center' as const,
    gap: SPACING.sm, paddingVertical: SPACING.md, marginTop: SPACING.lg, minHeight: 48,
    borderWidth: 1, borderColor: colors.border, borderStyle: 'dashed' as const, borderRadius: 6,
  },
  devButtonGroup: { gap: SPACING.md },
  devButtonText: { ...TYPOGRAPHY.bodySmall, color: colors.textMuted },
});

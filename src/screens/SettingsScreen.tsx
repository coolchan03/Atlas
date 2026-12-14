import React, { useEffect, useState } from 'react';
import { LowPowerCard } from '../components/LowPowerCard';
import { useWideLayout } from '../hooks/useWideLayout';
import { shownOnly } from '../platform/featureSupport';
import { TileGrid } from '../components/TileGrid';
import {
  StyleSheet, View,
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
const literalStyles = StyleSheet.create({
  s1: { minWidth: 150, textAlign: 'right', paddingVertical: 4 },
});

type NavigationProp = CompositeNavigationProp<
  BottomTabNavigationProp<MainTabParamList, 'SettingsTab'>,
  NativeStackNavigationProp<RootStackParamList>
>;

export const SettingsScreen: React.FC = () => {
  const navigation = useNavigation<NavigationProp>();
  const focusTrigger = useFocusTrigger();
  const { colors } = useTheme();
  const wide = useWideLayout(1180);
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

  useEffect(() => {
    completeChecklistStep('exploredSettings');
  }, [completeChecklistStep]);

  const handleResetOnboarding = () => {
    setOnboardingComplete(false);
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
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScreenBackground screenKey="Settings" />
      <View style={styles.header}>
        <Text style={styles.title}>Settings</Text>
      </View>
      <ScrollView style={styles.scrollView} contentContainerStyle={[styles.content, wide.column]}>
        <TileGrid wide={wide.isWide}>
        {/* Theme Selector */}
        <AnimatedEntry index={0} staggerMs={40} trigger={focusTrigger}>
          <View style={styles.themeToggleRow}>
            <Text style={styles.themeToggleLabel}>Appearance</Text>
            <View style={styles.themeSelector}>
              {([
                { mode: 'system' as const, icon: 'monitor' },
                { mode: 'light' as const, icon: 'sun' },
                { mode: 'dark' as const, icon: 'moon' },
              ]).map(({ mode, icon }) => (
                <TouchableOpacity
                  key={mode}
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
        </AnimatedEntry>

        <View style={styles.themeToggleRow}>
          <Text style={styles.themeToggleLabel}>Your name</Text>
          <TextInput
            value={userName}
            onChangeText={(v) => updateSettings({ userName: v.slice(0, 40) } as any)}
            placeholder="What agents call you"
            placeholderTextColor={colors.textMuted}
            accessibilityLabel="Your name, used by agents"
            style={[{ color: colors.text }, literalStyles.s1]}
          />
        </View>

        {/* Navigation Items - grouped */}
        {([
            {
              label: 'Models & AI',
              items: [
                { icon: 'cpu', title: 'Models', desc: 'Browse, download and load text, image and voice models', screen: 'ModelsTab' as any },
                { icon: 'package', title: 'My models', desc: 'Delete models, move them to an SD card, add vision files', screen: 'MyModels' as const },
                { icon: 'sliders', title: 'Model Settings', desc: 'System prompt, generation, and performance', screen: 'ModelSettings' as const },
                { icon: 'wifi', title: 'Remote Servers', desc: 'Use models running on a computer on your Wi-Fi (Ollama, LM Studio...)', screen: 'RemoteServers' as const },
                { icon: 'zap', title: 'Skills', desc: 'Reusable instructions in the SKILL.md format (the one Claude uses): import, switch on or off, call with /name', screen: 'Skills' as const },
                { icon: 'search', title: 'Tools & Web Search', desc: 'Search provider (SearXNG, DuckDuckGo, Exa, Parallel, Tavily) and tools', screen: 'Tools' as const },
              ],
            },
            {
              label: 'Features',
              items: [
                { icon: 'droplet', title: 'Appearance & AI style', desc: 'Theme, colors, font, text size, bottom bar, and how talkative the AI is', screen: 'Appearance' as const },
                { icon: 'image', title: 'Background images', desc: 'Set a background photo for any screen', screen: 'BackgroundSettings' as const },
                { icon: 'monitor', title: 'Presentation Studio', desc: 'Create PowerPoint decks with templates and export PDF, offline', screen: 'Presentations' as const },
                { icon: 'bookmark', title: 'Pinned', desc: 'Answers you pinned from any chat, in one place', screen: 'Pins' as const },
                { icon: 'check-square', title: 'Approvals', desc: 'Drafts Atlas prepared for you. One tap opens the share sheet, nothing is sent before that', screen: 'Approvals' as const },
                { icon: 'user', title: 'About you', desc: 'What Atlas knows about you: your details, standing instructions, saved memories, and web form autofill', screen: 'AboutYou' as const },
                { icon: 'github', title: 'GitHub', desc: 'Let Atlas read your repos and make changes on its own branches, with your yes for each change', screen: 'GitHub' as const },
                { icon: 'send', title: 'Telegram', desc: 'Message Atlas from your phone and approve commands and file changes from there', screen: 'Telegram' as any },
                { icon: 'briefcase', title: 'Job applications', desc: 'Save postings, research the company, tailor your resume, draft cover letters and practise interviews', screen: 'Jobs' as any },
                { icon: 'briefcase', title: 'My practice', desc: 'Your consulting, bookkeeping and tax clients: deadlines, time and invoices, intake, letters, pricing and setup', screen: 'MyPractice' as any },
                { icon: 'users', title: 'People', desc: 'People to keep in touch with, next steps and check-in reminders', screen: 'People' as const },
                { icon: 'eye', title: 'Watchers', desc: 'Everything Atlas watches: web pages, GitHub repos, YouTube channels, company results and news', screen: 'Watchers' as any },
                { icon: 'share-2', title: 'People, projects and places', desc: 'Who and what comes up across your chats, and how they connect', screen: 'Ontology' as any },
                { icon: 'book-open', title: 'Literature reviews', desc: 'Papers side by side, what each still lacks, and APA references from your entries', screen: 'LiteratureReview' as any },
                { icon: 'folder', title: 'Folder helper', desc: 'Ask about a folder of files, or tidy it into folders', screen: 'FolderHelper' as any },
                { icon: 'zap', title: 'Quick answer', desc: 'A short answer from a web search, with its sources', screen: 'QuickAnswer' as any },
                { icon: 'search', title: 'Look up', desc: 'Box part of a screenshot or photo to look it up, or select its text and copy it', screen: 'LookUp' as any },
                { icon: 'layout', title: 'Canvas widget', desc: 'A free-form home-screen widget: shapes, text, icons, pictures, rings and live values', screen: 'CanvasWidget' as any },
                { icon: 'file-text', title: 'PDF forms', desc: 'Fill in a PDF form and save a filled copy; signatures stay yours to add', screen: 'PdfForms' as any },
                { icon: 'shield', title: 'Game sheets', desc: 'Character sheets for games with the AI game master, and a dice tray', screen: 'GameSheets' as any },
                { icon: 'database', title: 'Database browser', desc: 'Open a SQLite file: browse tables, ask in plain English or write SQL. Read only unless you turn on changes', screen: 'Database' as const },
              ],
            },
            {
              label: 'Off-grid',
              items: [
                { icon: 'compass', title: 'Atlas', desc: 'Emergency cards, Survival Manual, offline maps, phrases, off-grid mode', screen: 'AtlasHub' as const },
                { icon: 'book', title: 'Offline Library', desc: 'Download the Atlas library and offline encyclopedias (WikiMed, Wikipedia, iFixit, Wikivoyage)', screen: 'OfflineLibrary' as const },
              ],
            },
            {
              label: 'System',
              items: [
                { icon: 'lock', title: 'Security', desc: 'Passphrase and app lock', screen: 'SecuritySettings' as const },
                { icon: 'hard-drive', title: 'Storage', desc: 'Models and data usage', screen: 'StorageSettings' as const },
                { icon: 'activity', title: 'Self-check', desc: 'Test what works on this phone, and see backup, sync, waiting messages, storage and model fit', screen: 'SelfCheck' as const },
                { icon: 'smartphone', title: 'Device Information', desc: 'Hardware and compatibility', screen: 'DeviceInfo' as const },
                { icon: 'save', title: 'Backup & sync', desc: 'Back up and restore; sync with nearby devices', screen: 'Backup' as const },
                { icon: 'users', title: 'Assistant settings', desc: 'Reminders and tips, requested Android permissions and assistant device access', screen: 'AssistantAccess' as const },
                { icon: 'list', title: 'Tasks', desc: 'Scheduled tasks, and running, waiting and failed jobs you can cancel or retry', screen: 'TaskCenter' as const },
              ],
            },
          ] as Array<{ label: string; items: { icon: string; title: string; desc: string; screen: any }[] }>).map((group, groupIndex) => {
            const section = (
            <View key={group.label} style={styles.section}>
              <Text style={styles.groupLabel}>{group.label}</Text>
              <View style={styles.navSection}>
                {shownOnly(group.items, (i) => String(i.screen)).map((item, index, arr) => (
                  <AnimatedListItem
                    key={item.screen}
                    index={index + 1}
                    staggerMs={40}
                    trigger={focusTrigger}
                    style={[styles.navItem, index === arr.length - 1 && styles.navItemLast]}
                    onPress={() => navigation.navigate(item.screen)}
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
            return groupIndex === 0 ? <AttachStep key={group.label} index={5} fill>{section}</AttachStep> : section;
          })}

        {/* Atlas: low-battery mode */}
        <LowPowerCard />

        {/* About */}
        <AnimatedEntry index={9} staggerMs={40} trigger={focusTrigger}>
          <View style={styles.navSection}>
            <TouchableOpacity style={[styles.navItem, styles.navItemLast]} onPress={() => navigation.navigate('About')}>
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
  themeSelectorOption: { width: 34, height: 30, borderRadius: 6, alignItems: 'center' as const, justifyContent: 'center' as const },
  themeSelectorOptionActive: { backgroundColor: colors.primary },
  groupLabel: { ...TYPOGRAPHY.meta, color: colors.textSecondary, marginBottom: SPACING.xs, marginLeft: 2 },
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
  proBadgeText: { ...TYPOGRAPHY.labelSmall, color: '#FFFFFF', letterSpacing: 0.5 },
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

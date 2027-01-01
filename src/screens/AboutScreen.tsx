import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, Linking, ScrollView, StyleSheet, Clipboard } from 'react-native';
import { AtlantisMark } from '../design/AtlantisMark';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors, ThemeShadows } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { AnimatedListItem } from '../components/AnimatedListItem';
import { useFocusTrigger } from '../hooks/useFocusTrigger';
import packageJson from '../../package.json';
import { appVersionLabel } from '../utils/appVersion';
import { formatBuildStampLines, getBuildStamp } from '../utils/buildStamp';

import { gatherDiagnostics } from '../atlasTools/diagnostics';
import { gatherSupportReport, shareSupportReport } from '../atlasTools/supportReport';
import { BuildInfo, getBackendDevicesInfo } from 'llama.rn';
import { ModelGpuTest } from '../components/ModelGpuTest';
import { AppUpdateCard } from '../components/settings/AppUpdateCard';
import { isScreenShown } from '../platform/featureSupport';


let versionTapCount = 0;
let versionTapLast = 0;
let diagTapCount = 0;
let diagTapLast = 0;

export const AboutScreen: React.FC = () => {
  const navigation = useNavigation();
  // Ten quick taps open the hidden feature tests. Voice Lab is no longer opened from here;
  // it stays reachable from Tools and Search.
  const onVersionTap = () => {
    const now = Date.now();
    if (now - versionTapLast > 1500) {
      versionTapCount = 1;
    } else {
      versionTapCount += 1;
    }
    versionTapLast = now;
    if (versionTapCount >= 10 && isScreenShown('QualityChecklist')) {
      (navigation as unknown as { navigate: (name: string) => void }).navigate('QualityChecklist');
      versionTapCount = 0;
      versionTapLast = 0;
    }
  };
  const onDiagnosticsTap = () => {
    const now = Date.now();
    if (now - diagTapLast > 1500) {
      diagTapCount = 1;
    } else {
      diagTapCount += 1;
    }
    diagTapLast = now;
    if (diagTapCount >= 10 && isScreenShown('QualityChecklist')) {
      (navigation as unknown as { navigate: (name: string) => void }).navigate('QualityChecklist');
      diagTapCount = 0;
      diagTapLast = 0;
    }
  };
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const focusTrigger = useFocusTrigger();
  const [buildStamp] = useState(() => getBuildStamp());
  const stampLines = formatBuildStampLines(buildStamp);
  const [llamaRuntimeStatus, setLlamaRuntimeStatus] = useState('Checking native runtime…');
  const [copied, setCopied] = useState<string | null>(null);
  const shareLogs = () => {
    shareSupportReport().then((ok) => setCopied(ok ? 'Logs ready to share.' : 'Could not share the logs.')).catch(() => setCopied('Could not share the logs.'));
  };
  const copyLogs = () => {
    gatherSupportReport().then((text) => { Clipboard.setString(text); setCopied('All logs copied. Paste them into a message.'); })
      .catch(() => setCopied('Could not read the logs.'));
  };
  const copyDiagnostics = () => {
    gatherDiagnostics().then((text) => { Clipboard.setString(text); setCopied('Copied. Paste it into a message.'); })
      .catch(() => setCopied('Could not read the diagnostics.'));
  };

  useEffect(() => {
    let active = true;
    getBackendDevicesInfo()
      .then(devices => {
        if (!active) return;
        setLlamaRuntimeStatus(`Available (${devices.length} backend${devices.length === 1 ? '' : 's'} detected)`);
      })
      .catch(error => {
        if (!active) return;
        const message = error instanceof Error ? error.message : String(error);
        setLlamaRuntimeStatus(`Unavailable: ${message}`);
      });
    return () => { active = false; };
  }, []);

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={() => navigation.goBack()} style={styles.backButton}>
          <Icon name="arrow-left" size={20} color={colors.text} />
        </TouchableOpacity>
        <Text accessibilityRole="header" style={styles.headerTitle}>About</Text>
        <View style={styles.backButton} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <View style={staticStyles.diag}>
          <TouchableOpacity onPress={copyDiagnostics} testID="copy-diagnostics" accessibilityRole="button" accessibilityLabel="Copy diagnostics" style={styles.backButton}>
            <Icon name="copy" size={18} color={colors.primary} />
          </TouchableOpacity>
          <TouchableOpacity onPress={shareLogs} testID="share-logs" accessibilityRole="button" accessibilityLabel="Share all logs" style={styles.backButton}>
            <Icon name="share-2" size={18} color={colors.primary} />
          </TouchableOpacity>
          <TouchableOpacity onPress={copyLogs} testID="copy-logs" accessibilityRole="button" accessibilityLabel="Copy all logs" style={styles.backButton}>
            <Icon name="file-text" size={18} color={colors.primary} />
          </TouchableOpacity>
          <Text style={styles.runtimeInfo} testID="copy-diagnostics-note" onPress={onDiagnosticsTap}>{copied ?? 'Copy diagnostics: a summary of this phone and its speeds, with nothing personal in it. Share all logs (the arrow) or copy them (the page) sends everything the app wrote down about what went wrong; it can name files and topics.'}</Text>
        </View>
        <ModelGpuTest />

        {/* App identity */}
        <View style={styles.heroSection}>
          <View style={staticStyles.appIcon}><AtlantisMark size={72} variant="tile" /></View>
          <Text style={styles.appName}>Atlantis</Text>
          <TouchableOpacity activeOpacity={1} onPress={onVersionTap} accessible={false} testID="about-version-tap" accessibilityLabel={"Version"} >
            <Text style={styles.version} testID="about-version">Version {appVersionLabel()}</Text>
          </TouchableOpacity>
          <Text style={styles.runtimeInfo}>llama.rn {packageJson.dependencies['llama.rn']} · llama.rn build {BuildInfo.number}</Text>
          <Text style={styles.runtimeInfo}>LLM runtime: {llamaRuntimeStatus}</Text>
          <View style={styles.stampSection} testID="about-build-stamp">
            <View style={styles.stampHeader}>
              <Icon name="git-commit" size={14} color={colors.textSecondary} />
              <Text style={styles.stampTitle}>Build provenance</Text>
            </View>
            {stampLines.map((line, index) => (
              <Text key={line} style={styles.stampLine} testID={`about-build-stamp-line-${index}`}>{line}</Text>
            ))}
          </View>
          <Text style={styles.description}>
            A local-first AI workspace with on-device models, connected tools and the built-in Atlas emergency agent.{' '}
            Shelly is your assistant inside Atlantis.
          </Text>
        </View>

        {/* Open Source row */}
        <View style={styles.navSection}>
          <AnimatedListItem
            index={0}
            staggerMs={40}
            trigger={focusTrigger}
            style={[styles.navItem, styles.navItemLast]}
            onPress={() => Linking.openURL('https://github.com/coolchan03/Atlas')}
          >
            <View style={styles.navItemIcon}>
              <Icon name="github" size={16} color={colors.textSecondary} />
            </View>
            <View style={styles.navItemContent}>
              <Text style={styles.navItemTitle}>Open Source</Text>
              <Text style={styles.navItemDesc}>View the source on GitHub</Text>
            </View>
            <Icon name="external-link" size={14} color={colors.textMuted} />
          </AnimatedListItem>
        </View>

        <AppUpdateCard />
      </ScrollView>


    </SafeAreaView>
  );
};

const staticStyles = StyleSheet.create({
  appIcon: { width: 72, height: 72, marginBottom: SPACING.md },
  diag: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, paddingHorizontal: SPACING.lg },
});

const createStyles = (colors: ThemeColors, shadows: ThemeShadows) => ({
  container: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    minHeight: 60,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
    ...shadows.small,
    zIndex: 1,
  },
  backButton: { width: 48, height: 48, alignItems: 'center' as const, justifyContent: 'center' as const },
  headerTitle: { ...TYPOGRAPHY.h2, color: colors.text },
  content: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.lg,
    paddingBottom: SPACING.xxl,
    width: '100%' as const,
    maxWidth: 920,
    alignSelf: 'center' as const,
  },
  heroSection: {
    alignItems: 'center' as const,
    paddingVertical: SPACING.xxl,
    marginBottom: SPACING.xl,
  },
  appName: {
    ...TYPOGRAPHY.h1,
    color: colors.text,
    marginBottom: SPACING.xs,
  },
  version: {
    ...TYPOGRAPHY.meta,
    color: colors.textMuted,
    marginBottom: SPACING.xs,
  },
  runtimeInfo: {
    ...TYPOGRAPHY.meta,
    color: colors.textMuted,
    textAlign: 'center' as const,
    marginBottom: SPACING.xs,
  },
  description: {
    ...TYPOGRAPHY.body,
    color: colors.textSecondary,
    textAlign: 'center' as const,
    lineHeight: 22,
    paddingHorizontal: SPACING.md,
  },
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
    width: 28,
    height: 28,
    borderRadius: 6,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    marginRight: SPACING.md,
  },
  navItemContent: { flex: 1 },
  navItemTitle: { ...TYPOGRAPHY.body, color: colors.text },
  navItemDesc: { ...TYPOGRAPHY.bodySmall, color: colors.textMuted, marginTop: SPACING.xxs },
  stampSection: {
    width: '100%' as const,
    marginTop: SPACING.md,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    gap: SPACING.xxs,
  },
  stampHeader: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.xs, marginBottom: SPACING.xs },
  stampTitle: { ...TYPOGRAPHY.bodySmall, color: colors.text },
  stampLine: { ...TYPOGRAPHY.meta, color: colors.textMuted },
});

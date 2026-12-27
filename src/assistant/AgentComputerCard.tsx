import React, { useState } from 'react';
import { Platform, Switch, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useNavigation } from '@react-navigation/native';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { desktopExtrasAvailable } from '../windowsHost/host';
import { useDesktopSettings } from '../windowsHost/desktopSettings';
import { shellAvailable } from '../services/tools/shellTool';
import { useShellPolicy } from '../services/tools/shellPolicy';
import { agentModeScope } from '../platform/agentScope';
import { androidHandoffFor, openAndroidShareHandoff, withHandoffContent } from '../goals/agentHandoff';

const SHELL_LABEL: Record<string, string> = { deny: 'Off', ask: 'Ask before each command', allowlist: 'Allow list only', full: 'Full' };

/**
 * Windows app, Agent mode: the two switches that let Shelly work this computer, in the chat where they are needed.
 * Screen control is off until turned on; shell commands ask by default. Coding rules holds the full shell settings.
 */
export const AgentComputerCard: React.FC<{ text?: string }> = ({ text = '' }) => {
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const screenOn = useDesktopSettings((s) => s.screenControl);
  const setScreenOn = useDesktopSettings((s) => s.setScreenControl);
  const shellMode = useShellPolicy((s) => s.mode);
  const [handoffNote, setHandoffNote] = useState<string | null>(null);
  const hasScreen = desktopExtrasAvailable();
  const hasShell = shellAvailable();
  if (Platform.OS === 'android') {
    const scope = agentModeScope('android');
    const handoff = androidHandoffFor(text, 'android');
    const share = async () => {
      if (!handoff) return;
      const result = await openAndroidShareHandoff(withHandoffContent(handoff, text));
      setHandoffNote(result.message);
    };
    return (
      <View style={styles.wrap} testID="agent-android-scope">
        <View style={styles.head}>
          <Icon name="shield" size={16} color={colors.primary} />
          <Text style={[styles.title, { color: colors.text }]}>Agent mode on Android</Text>
        </View>
        <Text style={[styles.meta, { color: colors.textSecondary }]}>{scope.summary}</Text>
        {handoff && (
          <>
            <Text style={[styles.meta, { color: colors.textSecondary }]} testID="agent-handoff-note">{handoff.note}</Text>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={handoff.label} onPress={share} style={styles.link} testID="agent-handoff-share">
              <Icon name="share-2" size={16} color={colors.primary} />
              <Text style={[styles.linkText, { color: colors.primary }]}>{handoff.label}</Text>
            </TouchableOpacity>
            {!!handoffNote && <Text style={[styles.meta, { color: colors.textSecondary }]} testID="agent-handoff-result">{handoffNote}</Text>}
          </>
        )}
      </View>
    );
  }
  if (!hasScreen && !hasShell) return null;
  return (
    <View style={styles.wrap} testID="agent-computer-card">
      <View style={styles.head}>
        <Icon name="monitor" size={16} color={colors.primary} />
        <Text style={[styles.title, { color: colors.text }]}>Computer access</Text>
      </View>
      {hasScreen && (
        <View style={styles.row}>
          <View style={styles.grow}>
            <Text style={[styles.label, { color: colors.text }]}>Screen control</Text>
            <Text style={[styles.meta, { color: colors.textSecondary }]}>
              {screenOn ? 'On. Shelly can look at the screen, click, type and press keys, and asks before each action.' : 'Off. Turn it on to let Shelly look at desktop apps such as your email and use them.'}
            </Text>
          </View>
          <Switch value={screenOn} onValueChange={setScreenOn} accessibilityLabel="Screen control" testID="agent-screen-control-switch" trackColor={{ false: colors.border, true: `${colors.primary}80` }} thumbColor={screenOn ? colors.primary : colors.textMuted} />
        </View>
      )}
      {hasShell && <Text style={[styles.meta, { color: colors.textSecondary }]}>{`Commands: ${SHELL_LABEL[shellMode] ?? shellMode}. PowerShell can organize files and diagnose this PC; commands that wipe drives or shut down are refused.`}</Text>}
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Open Coding rules for computer settings" onPress={() => navigation.navigate('CodingRules')} style={styles.link} testID="agent-computer-settings">
        <Text style={[styles.linkText, { color: colors.primary }]}>Open Coding rules for folders and command modes</Text>
        <Icon name="chevron-right" size={16} color={colors.primary} />
      </TouchableOpacity>
    </View>
  );
};

const createStyles = (colors: ThemeColors) => ({
  wrap: { marginHorizontal: SPACING.md, marginTop: SPACING.xs, padding: SPACING.sm, borderRadius: SPACING.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, gap: SPACING.xs },
  head: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.xs },
  title: { ...TYPOGRAPHY.h3 },
  row: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.sm },
  grow: { flex: 1, gap: 2 },
  label: { ...TYPOGRAPHY.bodySmall },
  meta: { ...TYPOGRAPHY.meta },
  link: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.xs, paddingVertical: SPACING.xs },
  linkText: { ...TYPOGRAPHY.bodySmall },
});

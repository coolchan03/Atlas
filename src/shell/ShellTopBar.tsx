/**
 * The phone top bar: the Atlantis mark, the place you are in (a project or page), the active agent under it,
 * the emergency shortcut and up to two actions of the page. Tablets and Windows use the rail or sidebar instead.
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';
import { AtlantisMark } from '../design/AtlantisMark';
import { useAgentStore } from '../stores/agentStore';
import { EmergencyShortcut } from './EmergencyShortcut';

interface Props {
  /** The place: a project's name, or the page's name. Defaults to Atlantis. */
  title?: string;
  /** Under the title. Defaults to the active agent's name, if one is on. */
  subtitle?: string;
  /** Up to two page actions, already sized to a 48dp target. */
  actions?: React.ReactNode;
  /** Pass false where the page itself is the emergency page. */
  emergency?: boolean;
  safeTop?: boolean;
}

export const ShellTopBar: React.FC<Props> = ({ title = 'Atlantis', subtitle, actions, emergency = true, safeTop = true }) => {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const agentName = useAgentStore((s) => s.agents.find((a) => a.id === s.activeAgentId)?.name);
  const sub = subtitle ?? agentName;
  const frame = { paddingTop: safeTop ? insets.top : 0, backgroundColor: colors.surface, borderBottomColor: colors.border };
  return (
    <View
      testID="shell-top-bar"
      accessibilityRole="header"
      style={[styles.bar, frame]}
    >
      <AtlantisMark size={SIZES.icon.lg} color={colors.text} accessibilityLabel="" />
      <View style={styles.place}>
        <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>{title}</Text>
        {sub ? <Text style={[styles.sub, { color: colors.textSecondary }]} numberOfLines={1}>{sub}</Text> : null}
      </View>
      {actions}
      {emergency ? <EmergencyShortcut /> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, minHeight: SIZES.topBar, paddingHorizontal: SPACING.md, borderBottomWidth: StyleSheet.hairlineWidth },
  place: { flex: 1, minWidth: 0 },
  title: { ...TYPOGRAPHY.h3 },
  sub: { ...TYPOGRAPHY.metaSmall },
});

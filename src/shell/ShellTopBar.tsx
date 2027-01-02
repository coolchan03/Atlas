/**
 * The phone top bar: the Atlantis mark, the place you are in (a project or page), an optional subtitle the page chooses,
 * the emergency shortcut and the page's actions. It does not show the active agent: an agent picked in one chat is not a
 * mode for every page. Tablets and Windows use the rail or sidebar instead.
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';
import { AtlantisMark } from '../design/AtlantisMark';
import { aeroGlass } from '../theme/themeMood';
import { EmergencyShortcut } from './EmergencyShortcut';

interface Props {
  /** The place: a project's name, or the page's name. Defaults to Atlantis. */
  title?: string;
  /** Under the title, when the page has something to add. No default. */
  subtitle?: string;
  /** Up to two page actions, already sized to a touch target. */
  actions?: React.ReactNode;
  /** Pass false where the page itself is the emergency page. */
  emergency?: boolean;
  safeTop?: boolean;
  /** Show the app name Atlantis before the page name on the same row (the main phone pages). */
  brand?: boolean;
  /** Long press on the page name, such as the long press that opens locked chats. */
  onTitleLongPress?: () => void;
  /** Screen-reader hint for the title long press. Also used as the label of the screen-reader long-press action. */
  titleLongPressHint?: string;
}

export const ShellTopBar: React.FC<Props> = ({ title, subtitle, actions, emergency = true, safeTop = true, brand = false, onTitleLongPress, titleLongPressHint }) => {
  const { colors, mood } = useTheme();
  const insets = useSafeAreaInsets();
  const sub = subtitle;
  const longPressHint = titleLongPressHint ?? 'Shows more options';
  // A long press alone is invisible to a screen reader, so the title also becomes a button with a named
  // long-press action. Activating that action (VoiceOver/TalkBack) runs the same handler as the touch gesture.
  const titleLongPressProps = onTitleLongPress ? {
    onLongPress: onTitleLongPress,
    accessible: true,
    accessibilityRole: 'button' as const,
    accessibilityHint: longPressHint,
    accessibilityActions: [{ name: 'longpress', label: longPressHint }],
    onAccessibilityAction: (event: { nativeEvent: { actionName: string } }) => {
      if (event.nativeEvent.actionName === 'longpress') onTitleLongPress();
    },
  } : {};
  const frame = { paddingTop: safeTop ? insets.top : 0, backgroundColor: colors.surface, borderBottomColor: colors.border };
  const glass = aeroGlass(colors, mood);
  return (
    <View
      testID="shell-top-bar"
      accessibilityRole="header"
      style={[styles.bar, frame, glass.style]}
      {...(glass.dataSet ? { dataSet: glass.dataSet } as object : {})}
    >
      <AtlantisMark size={SIZES.icon.lg} color={colors.text} accessibilityLabel="" />
      {brand ? (
        <View style={styles.inline}>
          <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>Atlantis</Text>
          {title ? (
            <Text style={[styles.page, { color: colors.textSecondary }]} numberOfLines={1} {...titleLongPressProps}>{title}</Text>
          ) : null}
        </View>
      ) : (
        <View style={styles.place}>
          <Text style={[styles.title, { color: colors.text }]} numberOfLines={1} {...titleLongPressProps}>{title || 'Atlantis'}</Text>
          {sub ? <Text style={[styles.sub, { color: colors.textSecondary }]} numberOfLines={1}>{sub}</Text> : null}
        </View>
      )}
      {actions}
      {emergency ? <EmergencyShortcut /> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, minHeight: SIZES.topBar, paddingHorizontal: SPACING.md, borderBottomWidth: StyleSheet.hairlineWidth },
  place: { flex: 1, minWidth: 0 },
  inline: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'baseline', gap: SPACING.xs },
  title: { ...TYPOGRAPHY.h3 },
  page: { ...TYPOGRAPHY.body, flexShrink: 1 },
  sub: { ...TYPOGRAPHY.metaSmall },
});

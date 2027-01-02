/** One phone header for a main page: the shared top bar with the Atlantis name, the page name and the page's actions on one row, plus the emergency shortcut. On a wide window it is a plain page header, since the rail carries navigation there. */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';
import { AtlantisMark } from '../design/AtlantisMark';
import { aeroGlass } from '../theme/themeMood';
import { ShellTopBar } from '../shell/ShellTopBar';

interface Props {
  /** The page name shown after Atlantis. Leave empty on Home, where the name is Atlantis itself. */
  title?: string;
  /** The page's actions on the right. */
  actions?: React.ReactNode;
  /** Long press on the page name, such as the long press that opens locked chats. */
  onTitleLongPress?: () => void;
  /** Screen-reader hint for the title long press. */
  titleLongPressHint?: string;
  /** True for the phone's shared top bar. False on a wide window, where the page keeps a plain header without the emergency shortcut. */
  phone?: boolean;
  /** The page already keeps clear of the status bar, so the bar adds no top inset of its own. */
  safeTop?: boolean;
  testID?: string;
}

export const AppTopHeader: React.FC<Props> = ({ title, actions, onTitleLongPress, titleLongPressHint, phone = true, safeTop = true, testID }) => {
  if (phone) {
    return (
      <View testID={testID}>
        <ShellTopBar brand title={title} actions={actions} onTitleLongPress={onTitleLongPress} titleLongPressHint={titleLongPressHint} safeTop={safeTop} />
      </View>
    );
  }
  return <WideTopHeader title={title} actions={actions} testID={testID} />;
};

const WideTopHeader: React.FC<{ title?: string; actions?: React.ReactNode; testID?: string }> = ({ title, actions, testID }) => {
  const { colors, mood } = useTheme();
  const glass = aeroGlass(colors, mood);
  return (
    <View style={[styles.header, { borderBottomColor: colors.border, backgroundColor: colors.surface }, glass.style]} testID={testID} {...(glass.dataSet ? { dataSet: glass.dataSet } as object : {})}>
      <View style={styles.brand}>
        <AtlantisMark size={SIZES.icon.lg} color={colors.text} accessibilityLabel="" />
        <View style={styles.titles}>
          <Text style={[styles.atlantis, { color: colors.text }]} accessibilityRole="header">Atlantis</Text>
          {title ? <Text style={[styles.page, { color: colors.textSecondary }]} numberOfLines={1}>{title}</Text> : null}
        </View>
      </View>
      <View style={styles.actions}>{actions}</View>
    </View>
  );
};

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: SPACING.lg, paddingVertical: SPACING.sm, borderBottomWidth: 1, zIndex: 1 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, flexShrink: 1, minWidth: 0 },
  titles: { flexDirection: 'row', alignItems: 'baseline', gap: SPACING.xs, flexShrink: 1, minWidth: 0 },
  atlantis: { ...TYPOGRAPHY.h3 },
  page: { ...TYPOGRAPHY.body },
  actions: { flexDirection: 'row', alignItems: 'center' },
});

/** One phone header for a main page: the Atlantis mark and name, the page name, and the page's actions, all on one row. */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';
import { AtlantisMark } from '../design/AtlantisMark';

interface Props {
  /** The page name shown after Atlantis. Leave empty on Home, where the name is Atlantis itself. */
  title?: string;
  /** The page's actions on the right. */
  actions?: React.ReactNode;
  /** Optional title press handler, such as the long press that opens locked chats. */
  onTitlePress?: () => void;
  onTitleLongPress?: () => void;
  testID?: string;
}

export const AppTopHeader: React.FC<Props> = ({ title, actions, onTitleLongPress, testID }) => {
  const { colors } = useTheme();
  return (
    <View style={[styles.header, { borderBottomColor: colors.border, backgroundColor: colors.surface }]} testID={testID}>
      <View style={styles.brand}>
        <AtlantisMark size={SIZES.icon.lg} color={colors.text} accessibilityLabel="" />
        <View style={styles.titles}>
          <Text style={[styles.atlantis, { color: colors.text }]} accessibilityRole="header">Atlantis</Text>
          {title ? <Text style={[styles.page, { color: colors.textSecondary }]} numberOfLines={1} onLongPress={onTitleLongPress}>{title}</Text> : null}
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

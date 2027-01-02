/** Always-visible row that opens Sync conflicts in Storage, with the current conflict count. */
import React, { useEffect } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { useSyncConflictCount } from './syncConflictCount';

export const SyncConflictsEntry: React.FC<{
  onPress: () => void;
  expanded?: boolean;
  testID?: string;
}> = ({ onPress, expanded = false, testID = 'sync-conflicts-entry' }) => {
  const { colors } = useTheme();
  const count = useSyncConflictCount((s) => s.count);
  const loaded = useSyncConflictCount((s) => s.loaded);
  const refresh = useSyncConflictCount((s) => s.refresh);
  useEffect(() => { void refresh(); }, [refresh]);
  const summary = !loaded
    ? 'Checking for conflicts kept by sync…'
    : count === 0
      ? 'No conflicts. When two devices change the same thing, sync keeps both versions here.'
      : count === 1
        ? '1 conflict needs your choice. Keep one version or keep both.'
        : `${count} conflicts need your choice. Keep one version or keep both.`;
  return (
    <TouchableOpacity
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Sync conflicts. ${summary}`}
      accessibilityState={{ expanded }}
      style={styles.row}
    >
      <View style={[styles.iconWrap, { backgroundColor: colors.surfaceLight }]}>
        <Icon name="git-merge" size={18} color={colors.primary} />
      </View>
      <View style={styles.text}>
        <Text style={[styles.title, { color: colors.text }]}>Sync conflicts</Text>
        <Text style={[styles.desc, { color: colors.textSecondary }]}>{summary}</Text>
      </View>
      {count > 0 && (
        <View style={[styles.badge, { backgroundColor: colors.primary }]}>
          <Text testID="sync-conflicts-entry-badge" style={[styles.badgeText, { color: colors.background }]}>
            {count}
          </Text>
        </View>
      )}
      <Icon name={expanded ? 'chevron-up' : 'chevron-right'} size={18} color={colors.textMuted} />
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, minHeight: 56, paddingVertical: SPACING.xs },
  iconWrap: { width: 36, height: 36, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1 },
  title: { ...TYPOGRAPHY.body },
  desc: { ...TYPOGRAPHY.bodySmall, marginTop: SPACING.xxs },
  badge: { minWidth: 26, height: 26, borderRadius: 13, paddingHorizontal: SPACING.xs, alignItems: 'center', justifyContent: 'center' },
  badgeText: { ...TYPOGRAPHY.label },
});

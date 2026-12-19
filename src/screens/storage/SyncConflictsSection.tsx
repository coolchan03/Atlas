import React, { useCallback, useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { Card } from '../../components';
import { useTheme } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';
import {
  dismissStoreConflict,
  listItemConflicts,
  listStoreConflicts,
  resolveItemConflict,
  restoreStoreConflict,
  type ConflictChoice,
  type ItemConflict,
  type StoreConflict,
} from '../../services/nearbySync/conflicts';

const KIND_TEXT: Record<ItemConflict['kind'], { label: string; icon: string }> = {
  chat: { label: 'Chat', icon: 'message-circle' },
  project: { label: 'Project', icon: 'folder' },
  agent: { label: 'Agent', icon: 'users' },
};

/**
 * Every conflict nearby sync left behind, with a way to settle each one: a chat, project or agent that changed on both
 * devices (keep the original, use the copy, or keep both), and a store that was replaced by the other device's newer
 * copy (put it back or dismiss it). Hidden when there is nothing to resolve.
 */
export const SyncConflictsSection: React.FC = () => {
  const { colors } = useTheme();
  const [itemConflicts, setItemConflicts] = useState<ItemConflict[]>([]);
  const [storeConflicts, setStoreConflicts] = useState<StoreConflict[]>([]);
  const load = useCallback(async () => {
    setItemConflicts(listItemConflicts());
    setStoreConflicts(await listStoreConflicts());
  }, []);
  useEffect(() => { void load(); }, [load]);
  if (!itemConflicts.length && !storeConflicts.length) return null;

  const resolve = (conflict: ItemConflict, choice: ConflictChoice) => {
    resolveItemConflict(conflict.kind, conflict.id, { choice });
    void load();
  };
  const putBack = (conflict: StoreConflict) => Alert.alert(
    'Put this version back?',
    'The version from the other device is kept here instead, so you can switch back.',
    [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Put back', onPress: async () => { await restoreStoreConflict(conflict.id); await load(); } },
    ],
  );
  const dismiss = (conflict: StoreConflict) => { void dismissStoreConflict(conflict.id).then(load); };

  return (
    <Card style={styles.card} testID="sync-conflicts">
      <Text style={[styles.title, { color: colors.text }]}>Sync conflicts</Text>
      <Text style={[styles.note, { color: colors.textSecondary }]}>
        When the same thing changed on two devices, sync keeps both versions so nothing is lost. Choose what to keep.
      </Text>

      {itemConflicts.map((conflict) => {
        const kind = KIND_TEXT[conflict.kind];
        return (
          <View key={`${conflict.kind}:${conflict.id}`} style={[styles.group, { borderColor: colors.border }]} testID={`sync-conflict-${conflict.kind}-${conflict.id}`}>
            <View style={styles.head}>
              <Icon name={kind.icon} size={16} color={colors.textSecondary} />
              <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>{`${kind.label}: ${conflict.label}`}</Text>
            </View>
            <Text style={[styles.note, { color: colors.textSecondary }]}>
              {conflict.hasOriginal
                ? `Two versions are kept: the original, and a copy named "${conflict.label} (sync conflict)".`
                : `Only the copy from the other device is left, named "${conflict.label} (sync conflict)".`}
            </Text>
            <View style={styles.actions}>
              {conflict.hasOriginal && (
                <TouchableOpacity style={styles.button} accessibilityRole="button" accessibilityLabel={`Keep the original ${kind.label.toLowerCase()}`}
                  onPress={() => resolve(conflict, 'original')} testID={`conflict-keep-original-${conflict.id}`}>
                  <Text style={[styles.action, { color: colors.primary }]}>Keep original</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity style={styles.button} accessibilityRole="button" accessibilityLabel={conflict.hasOriginal ? 'Use the copy instead' : 'Keep the copy'}
                onPress={() => resolve(conflict, 'fork')} testID={`conflict-keep-fork-${conflict.id}`}>
                <Text style={[styles.action, { color: colors.primary }]}>{conflict.hasOriginal ? 'Use the copy instead' : 'Keep the copy'}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.button} accessibilityRole="button" accessibilityLabel="Keep both versions"
                onPress={() => resolve(conflict, 'both')} testID={`conflict-keep-both-${conflict.id}`}>
                <Text style={[styles.action, { color: colors.primary }]}>Keep both</Text>
              </TouchableOpacity>
            </View>
          </View>
        );
      })}

      {storeConflicts.length > 0 && (
        <Text style={[styles.subhead, { color: colors.textSecondary }]}>Replaced by sync</Text>
      )}
      {storeConflicts.map((conflict) => (
        <View key={conflict.id} style={styles.row} testID={`sync-conflict-store-${conflict.id}`}>
          <Text style={[styles.grow, { color: colors.text }]} numberOfLines={1}>
            {conflict.name}, {new Date(conflict.replacedAt).toLocaleDateString()}
          </Text>
          <TouchableOpacity style={styles.button} accessibilityRole="button" accessibilityLabel={`Put back this device's earlier version of ${conflict.name}`}
            onPress={() => putBack(conflict)} testID={`conflict-restore-${conflict.id}`}>
            <Text style={[styles.action, { color: colors.primary }]}>Put back</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.button} accessibilityRole="button" accessibilityLabel={`Dismiss this conflict for ${conflict.name}`}
            onPress={() => dismiss(conflict)} testID={`conflict-dismiss-${conflict.id}`}>
            <Text style={[styles.action, { color: colors.textMuted }]}>Dismiss</Text>
          </TouchableOpacity>
        </View>
      ))}
    </Card>
  );
};

const styles = StyleSheet.create({
  card: { marginHorizontal: SPACING.lg, marginBottom: SPACING.md },
  title: { ...TYPOGRAPHY.h3 },
  note: { ...TYPOGRAPHY.meta, marginTop: SPACING.xs },
  subhead: { ...TYPOGRAPHY.label, marginTop: SPACING.md, marginBottom: SPACING.xs },
  group: { borderTopWidth: StyleSheet.hairlineWidth, marginTop: SPACING.sm, paddingTop: SPACING.sm, gap: SPACING.xs },
  head: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, minHeight: 32 },
  name: { ...TYPOGRAPHY.body },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs, marginTop: SPACING.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, minHeight: 48 },
  grow: { flex: 1 },
  button: { minHeight: 44, minWidth: 44, justifyContent: 'center', paddingHorizontal: SPACING.sm },
  action: { ...TYPOGRAPHY.bodySmall },
});

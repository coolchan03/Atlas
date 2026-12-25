import React, { useCallback, useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { Card } from '../../components';
import { useTheme } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';
import {
  dismissAllStoreConflicts,
  dismissStoreConflict,
  listItemConflicts,
  listStoreConflicts,
  resolveAllItemConflicts,
  resolveItemConflict,
  restoreAllStoreConflicts,
  restoreStoreConflict,
  type ConflictChoice,
  type ItemConflict,
  type StoreConflict,
} from '../../services/nearbySync/conflicts';
import { useSyncConflictCount } from './syncConflictCount';

const KIND_TEXT: Record<ItemConflict['kind'], { label: string; icon: string }> = {
  chat: { label: 'Chat', icon: 'message-circle' },
  project: { label: 'Project', icon: 'folder' },
  agent: { label: 'Agent', icon: 'users' },
};

const BULK_LABELS: Record<ConflictChoice, { button: string; confirmTitle: string; confirmText: string; confirm: string }> = {
  original: {
    button: 'Keep all originals',
    confirmTitle: 'Keep all originals?',
    confirmText: 'Every copy marked "sync conflict" is removed. The original versions stay as they are.',
    confirm: 'Keep originals',
  },
  fork: {
    button: 'Use all copies',
    confirmTitle: 'Use all copies?',
    confirmText: 'Every copy marked "sync conflict" replaces its original version.',
    confirm: 'Use copies',
  },
  both: {
    button: 'Keep both for all',
    confirmTitle: 'Keep both for all?',
    confirmText: 'Every copy gets its plain name back and stays beside the original.',
    confirm: 'Keep both',
  },
};

function shortDate(value?: string | number): string {
  if (typeof value === 'number') return new Date(value).toLocaleDateString();
  if (!value) return '';
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toLocaleDateString() : '';
}

/**
 * Every conflict nearby sync left behind, with a way to settle each one: a chat, project or agent that changed on both
 * devices (keep the original, use the copy, or keep both), and a store that was replaced by the other device's newer
 * copy (put it back or dismiss it). When there are several conflicts, bulk actions settle them all at once. Hidden
 * when there is nothing to resolve, unless a deep link or the Storage entry asks to show the empty state.
 */
export const SyncConflictsSection: React.FC<{ alwaysShow?: boolean; highlight?: boolean }> = ({ alwaysShow = false, highlight = false }) => {
  const { colors } = useTheme();
  const [itemConflicts, setItemConflicts] = useState<ItemConflict[]>([]);
  const [storeConflicts, setStoreConflicts] = useState<StoreConflict[]>([]);
  const [busy, setBusy] = useState(false);
  const report = useSyncConflictCount((s) => s.report);
  const load = useCallback(async () => {
    const items = listItemConflicts();
    const stores = await listStoreConflicts();
    setItemConflicts(items);
    setStoreConflicts(stores);
    report(items.length + stores.length);
  }, [report]);
  useEffect(() => { void load(); }, [load]);
  const total = itemConflicts.length + storeConflicts.length;
  if (!total && !alwaysShow) return null;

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

  const runBulkItems = async (choice: ConflictChoice) => {
    setBusy(true);
    try {
      resolveAllItemConflicts(choice);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const confirmBulkItems = (choice: ConflictChoice) => {
    const text = BULK_LABELS[choice];
    Alert.alert(text.confirmTitle, text.confirmText, [
      { text: 'Cancel', style: 'cancel' },
      { text: text.confirm, style: choice === 'both' ? 'default' : 'destructive', onPress: () => { void runBulkItems(choice); } },
    ]);
  };

  const countLead = total === 0
    ? 'No sync conflicts. Choose which version to keep here when the same thing changed on two devices.'
    : total === 1
      ? '1 conflict needs your choice.'
      : `${total} conflicts need your choice.`;

  const restoreEveryStore = () => Alert.alert(
    'Put all versions back?',
    'Each version from the other device is kept here instead, so you can switch back one by one.',
    [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Put all back', onPress: async () => { setBusy(true); try { await restoreAllStoreConflicts(); await load(); } finally { setBusy(false); } } },
    ],
  );

  const dismissEveryStore = () => Alert.alert(
    'Dismiss all replaced versions?',
    'These kept copies are removed. The versions now on this phone stay as they are.',
    [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Dismiss all', style: 'destructive', onPress: async () => { setBusy(true); try { await dismissAllStoreConflicts(); await load(); } finally { setBusy(false); } } },
    ],
  );

  return (
    <Card style={{ ...styles.card, borderColor: highlight ? colors.primary : colors.border }} testID="sync-conflicts">
      <View style={styles.titleRow}>
        <Text style={[styles.title, { color: colors.text }]}>Sync conflicts</Text>
        {total > 0 && (
          <View style={[styles.badge, { backgroundColor: colors.primary }]}>
            <Text testID="sync-conflicts-badge" style={[styles.badgeText, { color: colors.background }]}>{total}</Text>
          </View>
        )}
      </View>
      <Text testID="sync-conflict-count" style={[styles.note, { color: colors.textSecondary }]}>
        {countLead}
        {total > 0 ? ' When the same thing changed on two devices, sync keeps both versions so nothing is lost.' : ''}
      </Text>
      {total === 0 && (
        <Text style={[styles.note, { color: colors.textMuted }]} testID="sync-conflicts-empty">
          Nothing needs a choice now. Keep using two devices as usual; any future conflict appears here.
        </Text>
      )}

      {itemConflicts.length > 0 && (
        <View style={styles.bulk} testID="conflicts-bulk-items">
          <Text style={[styles.subhead, { color: colors.textSecondary }]}>Both devices changed these</Text>
          <View style={styles.actions}>
            {itemConflicts.length > 1 && (['original', 'fork', 'both'] as ConflictChoice[]).map((choice) => (
              <TouchableOpacity key={choice} disabled={busy} accessibilityRole="button" accessibilityState={{ disabled: busy }}
                accessibilityLabel={BULK_LABELS[choice].button} onPress={() => confirmBulkItems(choice)} testID={`conflicts-all-${choice}`}
                style={[styles.bulkButton, { borderColor: colors.primary }]}>
                <Text style={[styles.action, { color: colors.primary }]}>{BULK_LABELS[choice].button}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      )}

      {itemConflicts.map((conflict) => {
        const kind = KIND_TEXT[conflict.kind];
        const when = shortDate(conflict.updatedAt);
        return (
          <View key={`${conflict.kind}:${conflict.id}`} style={[styles.group, { borderColor: colors.border }]} testID={`sync-conflict-${conflict.kind}-${conflict.id}`}>
            <View style={styles.head}>
              <Icon name={kind.icon} size={16} color={colors.textSecondary} />
              <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>{`${kind.label}: ${conflict.label}`}</Text>
              {when ? <Text style={[styles.date, { color: colors.textMuted }]}>{when}</Text> : null}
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
        <View style={styles.bulk} testID="conflicts-bulk-stores">
          <Text style={[styles.subhead, { color: colors.textSecondary }]}>Replaced by sync</Text>
          {storeConflicts.length > 1 && (
            <View style={styles.actions}>
              <TouchableOpacity style={[styles.bulkButton, { borderColor: colors.primary }]} disabled={busy} accessibilityRole="button"
                accessibilityLabel="Put all replaced versions back" onPress={restoreEveryStore} testID="store-conflicts-restore-all">
                <Text style={[styles.action, { color: colors.primary }]}>Put back all</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.bulkButton, { borderColor: colors.border }]} disabled={busy} accessibilityRole="button"
                accessibilityLabel="Dismiss all replaced versions" onPress={dismissEveryStore} testID="store-conflicts-dismiss-all">
                <Text style={[styles.action, { color: colors.textMuted }]}>Dismiss all</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      )}
      {storeConflicts.map((conflict) => (
        <View key={conflict.id} style={styles.row} testID={`sync-conflict-store-${conflict.id}`}>
          <Text style={[styles.grow, { color: colors.text }]} numberOfLines={1}>
            {conflict.name}, {shortDate(conflict.replacedAt)}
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
  card: { marginHorizontal: SPACING.lg, marginBottom: SPACING.md, borderWidth: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  title: { ...TYPOGRAPHY.h3 },
  badge: { minWidth: 26, height: 26, borderRadius: 13, paddingHorizontal: SPACING.xs, alignItems: 'center', justifyContent: 'center' },
  badgeText: { ...TYPOGRAPHY.label },
  note: { ...TYPOGRAPHY.meta, marginTop: SPACING.xs },
  subhead: { ...TYPOGRAPHY.label, marginTop: SPACING.xs, marginBottom: SPACING.xs },
  bulk: { marginTop: SPACING.sm },
  bulkButton: { minHeight: 48, justifyContent: 'center', borderWidth: 1, borderRadius: 8, paddingHorizontal: SPACING.md },
  group: { borderTopWidth: StyleSheet.hairlineWidth, marginTop: SPACING.sm, paddingTop: SPACING.sm, gap: SPACING.xs },
  head: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, minHeight: 32 },
  name: { ...TYPOGRAPHY.body, flex: 1 },
  date: { ...TYPOGRAPHY.metaSmall },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs, marginTop: SPACING.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, minHeight: 48 },
  grow: { flex: 1 },
  button: { minHeight: 48, minWidth: 48, justifyContent: 'center', paddingHorizontal: SPACING.sm },
  action: { ...TYPOGRAPHY.bodySmall },
});

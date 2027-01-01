import React, { useCallback, useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { Card } from '../../components';
import { useTheme } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';
import {
  dismissAllStoreConflictsRecorded,
  dismissStoreConflictRecorded,
  listItemConflicts,
  listStoreConflicts,
  resolveAllItemConflictsRecorded,
  resolveItemConflictRecorded,
  restoreAllStoreConflictsRecorded,
  restoreStoreConflictRecorded,
  type ConflictChoice,
  type ItemConflict,
  type StoreConflict,
} from '../../services/nearbySync/conflicts';
import { listResolutionReceipts, type ResolutionReceipt } from '../../services/nearbySync/conflictReceipts';
import { confirmationFor, requiresConfirmation, type ConfirmationCopy } from '../../services/nearbySync/conflictConfirmation';
import { useSyncConflictCount } from './syncConflictCount';
import { go } from '../../shell/destinations';

const KIND_TEXT: Record<ItemConflict['kind'], { label: string; icon: string }> = {
  chat: { label: 'Chat', icon: 'message-circle' },
  project: { label: 'Project', icon: 'folder' },
  agent: { label: 'Agent', icon: 'users' },
};

const BULK_BUTTONS: Record<ConflictChoice, string> = {
  original: 'Keep all originals',
  fork: 'Use all copies',
  both: 'Keep both for all',
};

/** Ask a plain yes/no question before an irreversible conflict choice. */
function confirmThen(copy: ConfirmationCopy, action: () => void): void {
  Alert.alert(copy.title, copy.message, [
    { text: 'Cancel', style: 'cancel' },
    { text: copy.confirmText, style: copy.destructive ? 'destructive' : 'default', onPress: action },
  ]);
}

function failureText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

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
  const [receipts, setReceipts] = useState<ResolutionReceipt[]>([]);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState('');
  const report = useSyncConflictCount((s) => s.report);
  const load = useCallback(async () => {
    try {
      const items = listItemConflicts();
      const stores = await listStoreConflicts();
      const history = await listResolutionReceipts();
      setItemConflicts(items);
      setStoreConflicts(stores);
      setReceipts(history);
      report(items.length + stores.length);
      setLoadError('');
    } catch (error) {
      setLoadError(failureText(error));
    }
  }, [report]);
  useEffect(() => { void load(); }, [load]);
  const total = itemConflicts.length + storeConflicts.length;
  if (!total && !alwaysShow && !loadError) return null;

  const applyChoice = async (conflict: ItemConflict, choice: ConflictChoice) => {
    setBusy(true);
    try {
      await resolveItemConflictRecorded(conflict.kind, conflict.id, { choice });
      await load();
    } catch (error) {
      Alert.alert('Could not save that choice', failureText(error));
    } finally {
      setBusy(false);
    }
  };
  const choose = (conflict: ItemConflict, choice: ConflictChoice) => {
    if (!requiresConfirmation('single', choice)) { void applyChoice(conflict, choice); return; }
    const copy = confirmationFor({ scope: 'single', action: choice, label: conflict.label, hasOriginal: conflict.hasOriginal });
    confirmThen(copy, () => { void applyChoice(conflict, choice); });
  };
  const putBack = (conflict: StoreConflict) => {
    const copy = confirmationFor({ scope: 'single', action: 'restore', label: conflict.name });
    confirmThen(copy, () => {
      void restoreStoreConflictRecorded(conflict.id).then(load).catch((error) => Alert.alert('Could not put that version back', failureText(error)));
    });
  };
  const dismiss = (conflict: StoreConflict) => {
    const copy = confirmationFor({ scope: 'single', action: 'dismiss', label: conflict.name });
    confirmThen(copy, () => {
      void dismissStoreConflictRecorded(conflict.id).then(load).catch((error) => Alert.alert('Could not dismiss that conflict', failureText(error)));
    });
  };

  const runBulkItems = async (choice: ConflictChoice) => {
    setBusy(true);
    try {
      await resolveAllItemConflictsRecorded(choice);
      await load();
    } catch (error) {
      Alert.alert('Could not save those choices', failureText(error));
    } finally {
      setBusy(false);
    }
  };

  const confirmBulkItems = (choice: ConflictChoice) => {
    const copy = confirmationFor({ scope: 'bulk', action: choice });
    confirmThen(copy, () => { void runBulkItems(choice); });
  };

  const countLead = loadError
    ? 'Sync conflicts could not be checked.'
    : total === 0
      ? 'No sync conflicts. Choose which version to keep here when the same thing changed on two devices.'
      : total === 1
        ? '1 conflict needs your choice.'
        : `${total} conflicts need your choice.`;

  const runStoreBulk = async (action: 'restore' | 'dismiss') => {
    setBusy(true);
    try {
      if (action === 'restore') await restoreAllStoreConflictsRecorded();
      else await dismissAllStoreConflictsRecorded();
      await load();
    } catch (error) {
      Alert.alert('Could not update those conflicts', failureText(error));
    } finally {
      setBusy(false);
    }
  };
  const confirmStoreBulk = (action: 'restore' | 'dismiss') => {
    const copy = confirmationFor({ scope: 'bulk', action });
    confirmThen(copy, () => { void runStoreBulk(action); });
  };
  const restoreEveryStore = () => confirmStoreBulk('restore');
  const dismissEveryStore = () => confirmStoreBulk('dismiss');

  return (
    <Card style={{ ...styles.card, borderColor: highlight ? colors.primary : colors.border }} testID="sync-conflicts">
      <View style={styles.titleRow}>
        <Text style={[styles.title, { color: colors.text }]}>Sync conflicts</Text>
        <TouchableOpacity style={styles.fullScreenLink} accessibilityRole="button"
          accessibilityLabel="Open Sync Conflict Resolution to compare versions" onPress={() => go('SyncConflict')} testID="sync-open-full-screen">
          <Text style={[styles.action, { color: colors.primary }]}>Compare versions</Text>
        </TouchableOpacity>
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
      {!!loadError && (
        <View testID="sync-conflicts-load-error">
          <Text style={[styles.note, { color: colors.error }]}>Could not check sync conflicts: {loadError}</Text>
          <TouchableOpacity style={styles.retryButton} accessibilityRole="button" accessibilityLabel="Try loading sync conflicts again" testID="sync-conflicts-retry" onPress={() => { void load(); }}>
            <Text style={[styles.action, { color: colors.primary }]}>Try again</Text>
          </TouchableOpacity>
        </View>
      )}
      {total === 0 && !loadError && (
        <Text style={[styles.note, { color: colors.textMuted }]} testID="sync-conflicts-empty">
          Nothing needs a choice now. Keep using two devices as usual; any future conflict appears here.
        </Text>
      )}

      {receipts.length > 0 && (
        <View style={styles.history} testID="sync-resolution-history">
          <Text style={[styles.subhead, { color: colors.textSecondary }]}>Recent resolutions</Text>
          <Text testID="sync-last-resolution" style={[styles.note, { color: colors.text }]}>
            {`Last: ${receipts[0].summary} (${shortDate(receipts[0].resolvedAt)})`}
          </Text>
          {receipts.slice(1, 4).map((receipt) => (
            <Text key={receipt.id} testID={`sync-resolution-${receipt.id}`} style={[styles.note, { color: colors.textMuted }]}>
              {`${receipt.summary} (${shortDate(receipt.resolvedAt)})`}
            </Text>
          ))}
        </View>
      )}

      {itemConflicts.length > 0 && (
        <View style={styles.bulk} testID="conflicts-bulk-items">
          <Text style={[styles.subhead, { color: colors.textSecondary }]}>Both devices changed these</Text>
          <View style={styles.actions}>
            {itemConflicts.length > 1 && (['original', 'fork', 'both'] as ConflictChoice[]).map((choice) => (
              <TouchableOpacity key={choice} disabled={busy} accessibilityRole="button" accessibilityState={{ disabled: busy }}
                accessibilityLabel={BULK_BUTTONS[choice]} onPress={() => confirmBulkItems(choice)} testID={`conflicts-all-${choice}`}
                style={[styles.bulkButton, { borderColor: colors.primary }]}>
                <Text style={[styles.action, { color: colors.primary }]}>{BULK_BUTTONS[choice]}</Text>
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
                <TouchableOpacity style={styles.button} accessibilityRole="button" disabled={busy} accessibilityState={{ disabled: busy }} accessibilityLabel={`Keep the original ${kind.label.toLowerCase()}`}
                  onPress={() => choose(conflict, 'original')} testID={`conflict-keep-original-${conflict.id}`}>
                  <Text style={[styles.action, { color: colors.primary }]}>Keep original</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity style={styles.button} accessibilityRole="button" disabled={busy} accessibilityState={{ disabled: busy }} accessibilityLabel={conflict.hasOriginal ? 'Use the copy instead' : 'Keep the copy'}
                onPress={() => choose(conflict, 'fork')} testID={`conflict-keep-fork-${conflict.id}`}>
                <Text style={[styles.action, { color: colors.primary }]}>{conflict.hasOriginal ? 'Use the copy instead' : 'Keep the copy'}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.button} accessibilityRole="button" disabled={busy} accessibilityState={{ disabled: busy }} accessibilityLabel="Keep both versions"
                onPress={() => choose(conflict, 'both')} testID={`conflict-keep-both-${conflict.id}`}>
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
          <TouchableOpacity style={styles.button} accessibilityRole="button" disabled={busy} accessibilityState={{ disabled: busy }} accessibilityLabel={`Put back this device's earlier version of ${conflict.name}`}
            onPress={() => putBack(conflict)} testID={`conflict-restore-${conflict.id}`}>
            <Text style={[styles.action, { color: colors.primary }]}>Put back</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.button} accessibilityRole="button" disabled={busy} accessibilityState={{ disabled: busy }} accessibilityLabel={`Dismiss this conflict for ${conflict.name}`}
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
  fullScreenLink: { minHeight: 48, justifyContent: 'center', paddingHorizontal: SPACING.xs, marginLeft: 'auto' },
  badge: { minWidth: 26, height: 26, borderRadius: 13, paddingHorizontal: SPACING.xs, alignItems: 'center', justifyContent: 'center' },
  badgeText: { ...TYPOGRAPHY.label },
  note: { ...TYPOGRAPHY.meta, marginTop: SPACING.xs },
  subhead: { ...TYPOGRAPHY.label, marginTop: SPACING.xs, marginBottom: SPACING.xs },
  bulk: { marginTop: SPACING.sm },
  history: { marginTop: SPACING.sm },
  bulkButton: { minHeight: 48, justifyContent: 'center', borderWidth: 1, borderRadius: 8, paddingHorizontal: SPACING.md },
  group: { borderTopWidth: StyleSheet.hairlineWidth, marginTop: SPACING.sm, paddingTop: SPACING.sm, gap: SPACING.xs },
  head: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, minHeight: 32 },
  name: { ...TYPOGRAPHY.body, flex: 1 },
  date: { ...TYPOGRAPHY.metaSmall },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs, marginTop: SPACING.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, minHeight: 48 },
  grow: { flex: 1 },
  button: { minHeight: 48, minWidth: 48, justifyContent: 'center', paddingHorizontal: SPACING.sm },
  retryButton: { minHeight: 48, minWidth: 48, justifyContent: 'center', alignSelf: 'flex-start' as const },
  action: { ...TYPOGRAPHY.bodySmall },
});

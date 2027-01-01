/**
 * Sync Conflict Resolution mini app: compare the two versions of each conflict side by side, choose which one to
 * keep, merge when that cannot lose an edit, defer, restore replaced app data, dismiss with confirmation, and see
 * the resolution receipts. Built on the existing nearby-sync conflict and receipt rules.
 */
import React, { useState } from 'react';
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useWideLayout } from '../hooks/useWideLayout';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme, useThemedStyles, type ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ScreenHeader } from '../components/ScreenHeader';
import type { ConflictChoice, ItemConflict, StoreConflict } from '../services/nearbySync/conflicts';
import type { ResolutionReceipt } from '../services/nearbySync/conflictReceipts';
import { confirmationFor, type ConfirmationCopy, type ResolutionAction } from '../services/nearbySync/conflictConfirmation';
import {
  CONFLICT_TYPE_NAME, conflictChoiceInfo, type ConflictChoiceInfo,
} from '../services/nearbySync/conflictDetails';
import { useSyncConflictCount } from './storage/syncConflictCount';
import { ConflictComparisonView, StoreComparisonView } from './syncConflict/ConflictDiffView';
import {
  itemKey, storeKey, useConflictActions, useConflictData, type BulkPreview, type ConflictActions, type ConflictData,
} from './syncConflict/useSyncConflictController';

const KIND_ICON: Record<ItemConflict['kind'], string> = { chat: 'message-circle', project: 'folder', agent: 'users' };
const BULK_LABEL: Partial<Record<ResolutionAction, string>> = {
  original: 'Keep all originals', fork: 'Use all copies', both: 'Keep both for all', restore: 'Restore all earlier versions', dismiss: 'Dismiss all',
};

function dateLabel(date: Date): string {
  return Number.isFinite(date.getTime()) ? date.toLocaleDateString() : '';
}

function shortDate(value?: string | number): string {
  if (typeof value === 'number') return dateLabel(new Date(value));
  if (!value) return '';
  const time = Date.parse(value);
  return Number.isFinite(time) ? dateLabel(new Date(time)) : '';
}

function leadText(activeCount: number): string {
  if (activeCount === 0) return 'No conflict needs a choice now. When two devices change the same thing, sync keeps both versions so nothing is lost.';
  return activeCount === 1 ? '1 conflict needs your choice.' : `${activeCount} conflicts need your choice.`;
}

function bulkPreviewInfo(preview: BulkPreview | null, activeItems: ItemConflict[], activeStores: StoreConflict[]): { copy: ConfirmationCopy | null; names: string[] } {
  if (!preview) return { copy: null, names: [] };
  const names = preview.scope === 'items'
    ? activeItems.map((item) => `${CONFLICT_TYPE_NAME[item.kind]}: ${item.label}`)
    : activeStores.map((store) => store.name);
  return { copy: confirmationFor({ scope: 'bulk', action: preview.action }), names };
}

interface ActionButtonProps { label: string; testID: string; onPress: () => void; disabled?: boolean }
const ActionButton: React.FC<ActionButtonProps> = ({ label, testID, onPress, disabled = false }) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  return (
    <TouchableOpacity style={[styles.actionButton, { borderColor: colors.border }, disabled && styles.disabled]}
      disabled={disabled} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }}
      onPress={onPress} testID={testID}>
      <Text style={[styles.actionText, { color: colors.primary }]}>{label}</Text>
    </TouchableOpacity>
  );
};

const ReceiptsBlock: React.FC<{ receipts: ResolutionReceipt[] }> = ({ receipts }) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const shown = receipts.slice(0, 8);
  return (
    <View style={[styles.section, { borderColor: colors.border }]} testID="sync-receipts">
      <Text style={[styles.subhead, { color: colors.textSecondary }]}>Resolution receipts</Text>
      {shown.map((receipt) => (
        <Text key={receipt.id} testID={`sync-receipt-${receipt.id}`} style={[styles.note, { color: colors.textSecondary }]}>
          {`${receipt.summary} (${shortDate(receipt.resolvedAt)})`}
        </Text>
      ))}
      {receipts.length > shown.length ? (
        <Text testID="sync-receipts-more" style={[styles.note, { color: colors.textMuted }]}>
          {`${receipts.length - shown.length} older receipts are kept on this phone.`}
        </Text>
      ) : null}
    </View>
  );
};

interface BulkPanelProps { copy: ConfirmationCopy; names: string[]; busy: boolean; onCancel: () => void; onContinue: () => void }
const BulkPreviewPanel: React.FC<BulkPanelProps> = ({ copy, names, busy, onCancel, onContinue }) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const shown = names.slice(0, 12);
  return (
    <View style={[styles.section, styles.preview, { borderColor: colors.warning }]} testID="sync-bulk-preview">
      <Text style={[styles.subhead, { color: colors.text }]}>{copy.title}</Text>
      <Text style={[styles.note, { color: colors.textSecondary }]}>{copy.message}</Text>
      <View testID="sync-bulk-preview-list">
        {shown.map((name, index) => <Text key={`${name}-${index}`} style={[styles.note, { color: colors.text }]}>{`• ${name}`}</Text>)}
        {names.length > shown.length ? (
          <Text style={[styles.note, { color: colors.textMuted }]}>{`and ${names.length - shown.length} more`}</Text>
        ) : null}
      </View>
      <View style={styles.actions}>
        <ActionButton label="Cancel" testID="sync-bulk-cancel" onPress={onCancel} disabled={busy} />
        <ActionButton label={copy.confirmText} testID="sync-bulk-continue" onPress={onContinue} disabled={busy} />
      </View>
    </View>
  );
};

function keepTitles(conflict: ItemConflict, info: ConflictChoiceInfo): { original?: string; fork: string } {
  const labelFor = (choice: ConflictChoice, fallback: string): string => {
    if (info.localChoice === choice) return "Keep this device's version";
    if (info.remoteChoice === choice) return "Keep the other device's version";
    return fallback;
  };
  const fork = labelFor('fork', conflict.hasOriginal ? 'Use the copy instead' : 'Keep the copy');
  if (!conflict.hasOriginal) return { fork };
  return { original: labelFor('original', 'Keep original'), fork };
}

interface ItemCardProps {
  conflict: ItemConflict; info: ConflictChoiceInfo; selected: boolean; comparison: ConflictData['comparison'];
  busy: boolean; onSelect: () => void; onKeep: (choice: ConflictChoice) => void; onMerge: () => void; onDefer: () => void;
}
const ItemConflictCard: React.FC<ItemCardProps> = ({ conflict, info, selected, comparison, busy, onSelect, onKeep, onMerge, onDefer }) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const titles = keepTitles(conflict, info);
  const when = shortDate(conflict.updatedAt);
  return (
    <View style={[styles.card, { borderColor: selected ? colors.primary : colors.border }]} testID={`conflict-item-${conflict.kind}-${conflict.id}`}>
      <View style={styles.cardHead}>
        <Icon name={KIND_ICON[conflict.kind]} size={16} color={colors.textSecondary} />
        <Text style={[styles.cardTitle, { color: colors.text }]} numberOfLines={1}>
          {`${CONFLICT_TYPE_NAME[conflict.kind]}: ${conflict.label}`}
        </Text>
        {when ? <Text style={[styles.meta, { color: colors.textMuted }]}>{when}</Text> : null}
        <ActionButton label={selected ? 'Shown' : 'Compare'} testID={`conflict-select-${conflict.kind}-${conflict.id}`} onPress={onSelect} disabled={selected} />
      </View>
      <Text style={[styles.note, { color: colors.textSecondary }]}>
        {conflict.hasOriginal
          ? 'Two versions are kept on this phone. Compare them before you choose.'
          : 'Only the conflict copy is left on this phone.'}
      </Text>
      <View style={styles.actions}>
        {titles.original ? (
          <ActionButton label={titles.original} testID={`conflict-keep-original-${conflict.id}`} disabled={busy} onPress={() => onKeep('original')} />
        ) : null}
        <ActionButton label={titles.fork} testID={`conflict-keep-fork-${conflict.id}`} disabled={busy} onPress={() => onKeep('fork')} />
        <ActionButton label="Keep both" testID={`conflict-keep-both-${conflict.id}`} disabled={busy} onPress={() => onKeep('both')} />
        <ActionButton label="Defer" testID={`conflict-defer-${conflict.id}`} disabled={busy} onPress={onDefer} />
      </View>
      {selected && comparison ? (
        <>
          <ConflictComparisonView comparison={comparison} />
          <View style={styles.mergeRow}>
            <ActionButton label="Merge versions" testID={`conflict-merge-${conflict.id}`}
              disabled={busy || !comparison.canMerge} onPress={onMerge} />
            {!comparison.canMerge && comparison.mergeReason ? (
              <Text testID={`conflict-merge-reason-${conflict.id}`} style={[styles.note, { color: colors.textSecondary }]}>
                {comparison.mergeReason}
              </Text>
            ) : null}
          </View>
        </>
      ) : null}
    </View>
  );
};

interface StoreCardProps {
  conflict: StoreConflict; selected: boolean; view: ConflictData['storeView']; busy: boolean;
  onSelect: () => void; onRestore: () => void; onDismiss: () => void; onDefer: () => void;
}
const StoreConflictCard: React.FC<StoreCardProps> = ({ conflict, selected, view, busy, onSelect, onRestore, onDismiss, onDefer }) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const when = shortDate(conflict.replacedAt);
  const replaced = when ? ` on ${when}` : '';
  return (
    <View style={[styles.card, { borderColor: selected ? colors.primary : colors.border }]} testID={`sync-store-conflict-${conflict.id}`}>
      <View style={styles.cardHead}>
        <Icon name="hard-drive" size={16} color={colors.textSecondary} />
        <Text style={[styles.cardTitle, { color: colors.text }]} numberOfLines={1}>{conflict.name}</Text>
        <ActionButton label={selected ? 'Shown' : 'Compare'} testID={`store-select-${conflict.id}`} onPress={onSelect} disabled={selected} />
      </View>
      <Text style={[styles.note, { color: colors.textSecondary }]}>
        {`Sync replaced this app data${replaced}. Your earlier copy is kept on this phone.`}
      </Text>
      <View style={styles.actions}>
        <ActionButton label="Restore earlier version" testID={`store-conflict-restore-${conflict.id}`} disabled={busy} onPress={onRestore} />
        <ActionButton label="Dismiss" testID={`store-conflict-dismiss-${conflict.id}`} disabled={busy} onPress={onDismiss} />
        <ActionButton label="Defer" testID={`store-conflict-defer-${conflict.id}`} disabled={busy} onPress={onDefer} />
      </View>
      {selected && view ? <StoreComparisonView comparison={view} /> : null}
    </View>
  );
};

interface ContentProps { data: ConflictData; actions: ConflictActions; preview: BulkPreview | null; onPreview: (scope: BulkPreview['scope'], action: ResolutionAction) => void }
const SyncConflictContent: React.FC<ContentProps> = ({ data, actions, preview, onPreview }) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const {
    items, receipts, deferred, showDeferred, setShowDeferred, selected, setSelected, comparison, storeView,
    notice, busy, activeItems, activeStores, deferredCount, activeCount,
  } = data;
  const { copy: previewCopy, names: previewNames } = bulkPreviewInfo(preview, activeItems, activeStores);
  const deferredText = deferredCount === 1 ? '1 conflict is deferred for later.' : `${deferredCount} conflicts are deferred for later.`;
  return (
    <>
      <Text testID="sync-conflict-lead" style={[styles.lead, { color: colors.textSecondary }]}>{leadText(activeCount)}</Text>
      {notice ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" testID="sync-conflict-notice" style={[styles.notice, { color: colors.error }]}>{notice}</Text> : null}
      {deferredCount > 0 ? (
        <View style={styles.deferredRow}>
          <Text testID="sync-deferred-count" style={[styles.note, { color: colors.textSecondary }]}>{deferredText}</Text>
          <ActionButton label={showDeferred ? 'Hide deferred' : 'Show deferred'} testID="sync-toggle-deferred"
            onPress={() => setShowDeferred((value) => !value)} />
        </View>
      ) : null}
      {preview && previewCopy ? (
        <BulkPreviewPanel copy={previewCopy} names={previewNames} busy={busy}
          onCancel={() => actions.setPreview(null)} onContinue={actions.continueBulk} />
      ) : null}
      {receipts.length > 0 ? <ReceiptsBlock receipts={receipts} /> : null}
      {activeItems.length > 1 ? (
        <View style={[styles.section, { borderColor: colors.border }]} testID="sync-bulk-items">
          <Text style={[styles.subhead, { color: colors.textSecondary }]}>Both devices changed these ({activeItems.length})</Text>
          <View style={styles.actions}>
            {(['original', 'fork', 'both'] as ConflictChoice[]).map((choice) => (
              <ActionButton key={choice} label={BULK_LABEL[choice] ?? choice} testID={`sync-bulk-${choice}`}
                disabled={busy} onPress={() => onPreview('items', choice)} />
            ))}
          </View>
        </View>
      ) : null}
      {activeStores.length > 1 ? (
        <View style={[styles.section, { borderColor: colors.border }]} testID="sync-bulk-stores">
          <Text style={[styles.subhead, { color: colors.textSecondary }]}>Replaced by sync ({activeStores.length})</Text>
          <View style={styles.actions}>
            {(['restore', 'dismiss'] as ResolutionAction[]).map((action) => (
              <ActionButton key={action} label={BULK_LABEL[action] ?? action} testID={`sync-bulk-${action}`}
                disabled={busy} onPress={() => onPreview('stores', action)} />
            ))}
          </View>
        </View>
      ) : null}
      {activeItems.map((conflict) => (
        <ItemConflictCard key={`${conflict.kind}:${conflict.id}`} conflict={conflict} info={conflictChoiceInfo(conflict)}
          selected={selected === itemKey(conflict)} comparison={selected === itemKey(conflict) ? comparison : null}
          busy={busy} onSelect={() => setSelected(itemKey(conflict))}
          onKeep={(choice) => actions.chooseItem(conflict, choice)} onMerge={() => actions.mergeItem(conflict)}
          onDefer={() => actions.deferOne(itemKey(conflict))} />
      ))}
      {activeStores.map((conflict) => (
        <StoreConflictCard key={conflict.id} conflict={conflict} selected={selected === storeKey(conflict)}
          view={selected === storeKey(conflict) ? storeView : null} busy={busy}
          onSelect={() => setSelected(storeKey(conflict))} onRestore={() => actions.restoreStore(conflict)}
          onDismiss={() => actions.dismissStore(conflict)} onDefer={() => actions.deferOne(storeKey(conflict))} />
      ))}
      {activeCount === 0 && deferredCount === 0 ? (
        <View style={styles.empty} testID="sync-conflict-empty">
          <Icon name="check-circle" size={28} color={colors.textSecondary} />
          <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
            Nothing needs a choice now. Any future conflict appears here.
          </Text>
        </View>
      ) : null}
      {activeCount === 0 && deferredCount > 0 && !showDeferred ? (
        <Text testID="sync-conflict-all-deferred" style={[styles.note, { color: colors.textMuted }]}>
          Every conflict is deferred. Show deferred to compare and settle them.
        </Text>
      ) : null}
      {items.length > 0 && deferredCount > 0 && showDeferred ? (
        <ActionButton label="Clear all deferred markers" testID="sync-clear-deferred" onPress={() => actions.clearDeferred([...deferred])} />
      ) : null}
    </>
  );
};

export const SyncConflictScreen: React.FC = () => {
  const wide = useWideLayout(1100);
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const report = useSyncConflictCount((state) => state.report);
  const data = useConflictData(report);
  const [preview, setPreview] = useState<BulkPreview | null>(null);
  const actions = useConflictActions(data, preview, setPreview);
  const onPreview = (scope: BulkPreview['scope'], action: ResolutionAction): void => setPreview({ scope, action });
  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']} testID="sync-conflict-screen">
      <ScreenHeader title="Sync conflicts" />
      <ScrollView contentContainerStyle={[styles.content, wide.column]}>
        <SyncConflictContent data={data} actions={actions} preview={preview} onPreview={onPreview} />
      </ScrollView>
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors) => ({
  fill: { flex: 1, backgroundColor: colors.background },
  content: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: SPACING.xl },
  lead: { ...TYPOGRAPHY.body },
  notice: { ...TYPOGRAPHY.bodySmall },
  card: { borderWidth: 1, borderRadius: 12, padding: SPACING.md, gap: SPACING.xs },
  cardHead: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.xs, flexWrap: 'wrap' as const },
  cardTitle: { ...TYPOGRAPHY.body, flexShrink: 1, flexGrow: 1 },
  meta: { ...TYPOGRAPHY.metaSmall },
  note: { ...TYPOGRAPHY.meta, marginTop: SPACING.xs },
  subhead: { ...TYPOGRAPHY.label, marginBottom: SPACING.xs },
  section: { borderWidth: 1, borderRadius: 12, padding: SPACING.md, gap: SPACING.xs },
  preview: { borderWidth: 2 },
  actions: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.xs, marginTop: SPACING.xs },
  actionButton: { minHeight: 48, minWidth: 48, justifyContent: 'center' as const, borderWidth: 1, borderRadius: 8, paddingHorizontal: SPACING.sm },
  disabled: { opacity: 0.5 },
  actionText: { ...TYPOGRAPHY.bodySmall },
  mergeRow: { marginTop: SPACING.xs, alignItems: 'flex-start' as const, gap: SPACING.xs },
  deferredRow: { flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'space-between' as const, gap: SPACING.sm, flexWrap: 'wrap' as const },
  empty: { alignItems: 'center' as const, gap: SPACING.sm, paddingVertical: SPACING.xl },
  emptyText: { ...TYPOGRAPHY.bodySmall, textAlign: 'center' as const },
});

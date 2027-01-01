import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { Card } from '../../components';
import { useTheme } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { clearCaches, scanCaches } from '../../services/cacheCleanup';
import { loadStorageGroups } from '../../storage/storageGroups';
import { executeFreeUpSpace, planFreeUpSpace, type FreeUpItem, type FreeUpPlan } from '../../storage/freeUpSpace';
import { formatBytes } from '../../utils/formatBytes';

export interface FreeUpSpaceSectionProps {
  /** Called after items are removed. It may return the refreshed device free space to show in the result line. */
  onChanged?: () => void | Promise<{ availableBytes?: number; usedBytes?: number } | void>;
}

const EMPTY_PLAN: FreeUpPlan = { items: [], preselectBytes: 0, blocked: [], personalCount: 0 };

function defaultSelection(plan: FreeUpPlan): Record<string, boolean> {
  return Object.fromEntries(plan.items.map((item) => [item.id, item.selectedByDefault]));
}

function confirmText(items: FreeUpItem[]): string {
  const lines = items.map((item) => `- ${item.name} (${formatBytes(item.bytes)}): ${item.note}`);
  return `${lines.join('\n')}\n\nThis cannot be undone. Anything removed must be downloaded or made again.`;
}

/** One place to free space: rebuildable caches are ticked by default; other items need an explicit tick. */
export const FreeUpSpaceSection: React.FC<FreeUpSpaceSectionProps> = ({ onChanged }) => {
  const { colors } = useTheme();
  const [plan, setPlan] = useState<FreeUpPlan | null>(null);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const fetchPlan = useCallback(async (): Promise<FreeUpPlan> => {
    const [caches, groups] = await Promise.all([scanCaches(), loadStorageGroups()]);
    return planFreeUpSpace(caches, groups);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetchPlan()
      .then((next) => {
        if (cancelled) return;
        setPlan(next);
        setSelected(defaultSelection(next));
      })
      .catch(() => { if (!cancelled) setPlan(EMPTY_PLAN); });
    return () => { cancelled = true; };
  }, [fetchPlan]);

  const chosen = useMemo(() => (plan ? plan.items.filter((item) => selected[item.id]) : []), [plan, selected]);
  const chosenBytes = chosen.reduce((sum, item) => sum + item.bytes, 0);

  const runFree = useCallback(async (items: FreeUpItem[]) => {
    setBusy(true);
    setMessage('');
    try {
      const result = await executeFreeUpSpace(items, { clearCaches, rescanCaches: scanCaches });
      const next = await fetchPlan();
      setPlan(next);
      setSelected(defaultSelection(next));
      // A failed usage refresh must not hide the freed total; the bar catches up next time Storage opens.
      const refreshed = await Promise.resolve().then(() => onChanged?.()).catch(() => undefined);
      const remainingBytes = next.items.reduce((sum, item) => sum + item.bytes, 0);
      const remaining = next.items.length
        ? `Still removable: ${formatBytes(remainingBytes)}.`
        : 'Nothing else is removable right now.';
      const deviceFree = refreshed && typeof refreshed === 'object' && typeof refreshed.availableBytes === 'number'
        ? ` Free space on this device: ${formatBytes(refreshed.availableBytes)}.`
        : '';
      const failedNames = result.failed.length
        ? ` Could not remove: ${result.failed.map((item) => item.name).join(', ')}.`
        : '';
      setMessage(`Freed ${formatBytes(result.freedBytes)}. ${remaining}${deviceFree}${failedNames}`);
      if (result.failed.length) {
        Alert.alert('Some items were not removed', result.failed.map((item) => `${item.name}: ${item.reason}`).join('\n\n'));
      }
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      setMessage(`Could not free space: ${reason}`);
      Alert.alert('Could not free space', reason);
    } finally {
      setBusy(false);
    }
  }, [fetchPlan, onChanged]);

  const confirmFree = () => {
    if (!chosen.length || busy) return;
    Alert.alert(`Free ${formatBytes(chosenBytes)}?`, confirmText(chosen), [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Free space', style: 'destructive', onPress: () => { void runFree(chosen); } },
    ]);
  };

  return (
    <Card style={styles.card} testID="free-up-space-card">
      <View style={styles.titleRow}>
        <Icon name="hard-drive" size={18} color={colors.primary} />
        <Text style={[styles.title, { color: colors.text }]}>Free up space</Text>
      </View>
      {!plan ? (
        <View style={styles.loadingRow} testID="free-up-space-loading">
          <ActivityIndicator size="small" color={colors.primary} />
          <Text style={[styles.note, { color: colors.textSecondary }]}>Checking what can be freed…</Text>
        </View>
      ) : (
        <>
          <Text testID="free-up-space-summary" style={[styles.summary, { color: colors.textSecondary }]}>
            {plan.preselectBytes > 0
              ? `${formatBytes(plan.preselectBytes)} of temporary files can be freed now. Only tick something else if you can download it again.`
              : 'Nothing is ticked for you. Temporary files are ticked only when they are safe to rebuild, and models are never ticked.'}
          </Text>
          {plan.items.length === 0 ? (
            <Text testID="free-up-space-empty" style={[styles.note, { color: colors.textMuted }]}>
              Nothing can be freed safely right now.
            </Text>
          ) : plan.items.map((item) => {
            const checked = !!selected[item.id];
            return (
              <TouchableOpacity
                key={item.id}
                testID={`free-up-${item.id}`}
                accessibilityRole="checkbox"
                accessibilityState={{ checked }}
                accessibilityLabel={`${item.name}, ${formatBytes(item.bytes)}`}
                onPress={() => setSelected((current) => ({ ...current, [item.id]: !current[item.id] }))}
                disabled={busy}
                style={[styles.row, { borderColor: colors.border }]}
              >
                <Icon name={checked ? 'check-square' : 'square'} size={20} color={colors.primary} />
                <View style={styles.grow}>
                  <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>{item.name}</Text>
                  <Text style={[styles.itemNote, { color: colors.textMuted }]}>{item.note}</Text>
                </View>
                <Text style={[styles.size, { color: colors.textSecondary }]}>{formatBytes(item.bytes)}</Text>
              </TouchableOpacity>
            );
          })}
          {plan.blocked.length > 0 && (
            <Text testID="free-up-space-blocked" style={[styles.note, { color: colors.textSecondary }]}>
              Left out because they are in use: {plan.blocked.join(', ')}. Switch to something else first to free them here.
            </Text>
          )}
          {plan.personalCount > 0 && (
            <Text testID="free-up-space-personal" style={[styles.note, { color: colors.textMuted }]}>
              Recordings and cloned voice samples are personal files. They are left out here; delete them one at a time in the lists below.
            </Text>
          )}
          {plan.items.length > 0 && (
            <TouchableOpacity
              testID="free-up-space-run"
              accessibilityRole="button"
              accessibilityLabel={chosen.length ? `Free ${formatBytes(chosenBytes)}` : 'Nothing selected'}
              accessibilityState={{ disabled: !chosen.length || busy, busy }}
              disabled={!chosen.length || busy}
              onPress={confirmFree}
              style={[styles.freeButton, { borderColor: colors.primary, backgroundColor: colors.surface }]}
            >
              {busy && <ActivityIndicator size="small" color={colors.primary} />}
              <Text style={[styles.freeText, { color: chosen.length ? colors.primary : colors.textMuted }]}>
                {busy ? 'Freeing space…' : chosen.length ? `Free ${formatBytes(chosenBytes)}` : 'Nothing selected'}
              </Text>
            </TouchableOpacity>
          )}
          {!!message && (
            <Text testID="free-up-space-message" style={[styles.message, { color: colors.textSecondary }]}>{message}</Text>
          )}
        </>
      )}
    </Card>
  );
};

const styles = StyleSheet.create({
  card: { marginBottom: SPACING.lg },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, marginBottom: SPACING.xs },
  title: { ...TYPOGRAPHY.h3 },
  summary: { ...TYPOGRAPHY.meta, marginBottom: SPACING.xs },
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, paddingVertical: SPACING.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, paddingVertical: SPACING.sm, minHeight: 48, borderBottomWidth: StyleSheet.hairlineWidth },
  grow: { flex: 1, minWidth: 0 },
  name: { ...TYPOGRAPHY.body },
  itemNote: { ...TYPOGRAPHY.meta, marginTop: SPACING.xxs },
  size: { ...TYPOGRAPHY.meta },
  note: { ...TYPOGRAPHY.meta, marginTop: SPACING.sm },
  freeButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: SPACING.sm, minHeight: 48, borderWidth: 1, borderRadius: 8, marginTop: SPACING.sm, paddingHorizontal: SPACING.md },
  freeText: { ...TYPOGRAPHY.body },
  message: { ...TYPOGRAPHY.meta, marginTop: SPACING.sm },
});

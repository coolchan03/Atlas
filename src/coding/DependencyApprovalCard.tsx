import React, { useEffect, useState } from 'react';
import { View, Text, TextInput } from 'react-native';
import { useThemedStyles } from '../theme/useThemedStyles';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import type { HeldChange } from './dependencyGate';
import { approveStoredChange, heldChangeDiff, listStoredHeldChanges, rejectStoredChange } from './heldChangesStore';
import { logIgnored } from '../utils/logIgnored';
import { ErrorState } from '../components/ErrorState';

/** Lists coding drafts held because they add a package or change a lockfile. Nothing is written until the user approves. */
export const DependencyApprovalCard: React.FC = () => {
  const styles = useThemedStyles(createStyles);
  const [held, setHeld] = useState<HeldChange[]>([]);
  const [error, setError] = useState<string | null>(null);
  // The person's reason for rejecting each held change, by id. A reason is saved as a rule for the change's repo.
  const [why, setWhy] = useState<Record<string, string>>({});
  // The line-by-line changes of each held change the person opened, by id.
  const [diffs, setDiffs] = useState<Record<string, string>>({});
  const refresh = () => listStoredHeldChanges().then(setHeld).catch(logIgnored('list held coding changes'));
  useEffect(() => { refresh().catch(logIgnored('list held coding changes')); }, []);

  const approve = async (id: string) => {
    setError(null);
    try {
      await approveStoredChange(id);
    } catch (e) {
      setError(String((e as Error)?.message || e));
    }
    await refresh();
  };
  const toggleDiff = async (change: HeldChange) => {
    if (diffs[change.id] !== undefined) {
      setDiffs(({ [change.id]: _closed, ...rest }) => rest);
      return;
    }
    const text = await heldChangeDiff(change);
    setDiffs((prev) => ({ ...prev, [change.id]: text }));
  };
  const reject = async (id: string) => {
    await rejectStoredChange(id, why[id] ?? '');
    await refresh();
  };

  if (held.length === 0) return null;
  return (
    <View style={styles.card} testID="dependency-approval">
      <Text style={styles.title}>Waiting for your approval</Text>
      {held.map((change) => (
        <View key={change.id} style={styles.item} testID={`held-${change.id}`}>
          {change.reasons.map((reason) => <Text key={reason} style={styles.body}>{reason}</Text>)}
          <Text style={styles.meta}>{`${change.files.map((f) => f.path).join(', ')}. Approve writes ${change.files.length === 1 ? 'this file' : `all ${change.files.length} files`} at once, and it can all be undone together in Agent activity.`}</Text>
          {diffs[change.id] !== undefined && <Text style={styles.diff} testID={`held-diff-${change.id}`}>{diffs[change.id]}</Text>}
          <TextInput
            value={why[change.id] ?? ''}
            onChangeText={(text) => setWhy((prev) => ({ ...prev, [change.id]: text }))}
            placeholder="Why reject it? Later tasks in this repo will follow the answer"
            placeholderTextColor={styles.meta.color}
            style={styles.input}
            accessibilityLabel="Reason for rejecting"
            testID={`held-reason-${change.id}`}
          />
          <View style={styles.row}>
            <Button title={diffs[change.id] !== undefined ? 'Hide changes' : 'Show changes'} variant="outline" onPress={() => toggleDiff(change).catch(logIgnored('show held change'))} testID={`held-show-${change.id}`} />
            <Button title="Reject" variant="outline" onPress={() => reject(change.id).catch(logIgnored('reject held change'))} testID={`held-reject-${change.id}`} />
            <Button title="Approve" onPress={() => approve(change.id).catch(logIgnored('approve held change'))} testID={`held-approve-${change.id}`} />
          </View>
        </View>
      ))}
      {!!error && <ErrorState message={String(error)} testID="held-error" />}
    </View>
  );
};

const createStyles = (colors: ThemeColors) => ({
  card: { padding: SPACING.md, borderRadius: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, gap: SPACING.sm },
  title: { ...TYPOGRAPHY.h3, color: colors.text },
  item: { gap: SPACING.xs, paddingTop: SPACING.sm },
  body: { ...TYPOGRAPHY.body, color: colors.text },
  meta: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
  error: { ...TYPOGRAPHY.bodySmall, color: colors.error },
  diff: { ...TYPOGRAPHY.meta, color: colors.text, fontFamily: 'monospace' },
  input: { ...TYPOGRAPHY.body, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: SPACING.sm },
  row: { flexDirection: 'row' as const, justifyContent: 'flex-end' as const, gap: SPACING.sm },
});

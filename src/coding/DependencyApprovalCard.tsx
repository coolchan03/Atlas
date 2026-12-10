import React, { useState } from 'react';
import { View, Text } from 'react-native';
import { useThemedStyles } from '../theme/useThemedStyles';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import * as DT from '../atlasTools/deviceTools';
import { approveHeldChange, listHeldChanges, rejectHeldChange, type HeldChange } from './dependencyGate';
import { logIgnored } from '../utils/logIgnored';

/** Lists coding drafts held because they add a package or change a lockfile. Nothing is written until the user approves. */
export const DependencyApprovalCard: React.FC = () => {
  const styles = useThemedStyles(createStyles);
  const [held, setHeld] = useState<HeldChange[]>(() => listHeldChanges());
  const [error, setError] = useState<string | null>(null);
  const refresh = () => setHeld(listHeldChanges());

  const approve = async (id: string) => {
    setError(null);
    try {
      await approveHeldChange(id, (path, content) => DT.writeFile(path, content, false).then(() => undefined));
    } catch (e) {
      setError(String((e as Error)?.message || e));
    }
    refresh();
  };
  const reject = (id: string) => {
    rejectHeldChange(id);
    refresh();
  };

  if (held.length === 0) return null;
  return (
    <View style={styles.card} testID="dependency-approval">
      <Text style={styles.title}>Waiting for your approval</Text>
      {held.map((change) => (
        <View key={change.id} style={styles.item} testID={`held-${change.id}`}>
          {change.reasons.map((reason) => <Text key={reason} style={styles.body}>{reason}</Text>)}
          <Text style={styles.meta}>{change.files.map((f) => f.path).join(', ')}</Text>
          <View style={styles.row}>
            <Button title="Reject" variant="outline" onPress={() => reject(change.id)} testID={`held-reject-${change.id}`} />
            <Button title="Approve" onPress={() => approve(change.id).catch(logIgnored('approve held change'))} testID={`held-approve-${change.id}`} />
          </View>
        </View>
      ))}
      {!!error && <Text style={styles.error} testID="held-error">{error}</Text>}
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
  row: { flexDirection: 'row' as const, justifyContent: 'flex-end' as const, gap: SPACING.sm },
});

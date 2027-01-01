import React, { useCallback, useEffect, useState, useRef } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';
import { showAlert, type AlertState } from '../utils/alertState';
import {
  takeProjectSnapshot, listProjectSnapshots, rollbackProjectSnapshot, type ProjectSnapshotInfo,
} from '../atlasTools/projectSnapshots';
import { EmptyState } from '../components/EmptyState';

interface Props {
  projectId: string;
  setAlertState: (state: AlertState) => void;
}

const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong.');

/** Named snapshots of this project's documents: save before a big change, restore if it goes wrong. */
export const ProjectSnapshotsSection: React.FC<Props> = ({ projectId, setAlertState }) => {
  const { colors } = useTheme();
  const [snapshots, setSnapshots] = useState<ProjectSnapshotInfo[]>([]);
  const [savingNow, setSavingNow] = useState(false);
  const [loadingNow, setLoadingNow] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoadingNow(true);
    setLoadError(null);
    try {
      setSnapshots(await listProjectSnapshots(projectId));
    } catch (e) {
      setLoadError(errorText(e));
    } finally {
      setLoadingNow(false);
    }
  }, [projectId]);

  useEffect(() => { void reload(); }, [reload]);

  const saving = useRef(false);
  const save = async () => {
    if (saving.current) return; // a second tap would save the same documents twice
    saving.current = true;
    setSavingNow(true);
    const name = `Snapshot ${new Date().toLocaleString()}`;
    try {
      const snap = await takeProjectSnapshot(projectId, name);
      setAlertState(showAlert('Snapshot saved', `"${snap.name}" holds ${snap.documents} ${snap.documents === 1 ? 'document' : 'documents'}.`));
      void reload();
    } catch (e) {
      setAlertState(showAlert('Snapshot failed', errorText(e)));
    } finally { saving.current = false; setSavingNow(false); }
  };

  const restore = (snap: ProjectSnapshotInfo) => {
    setAlertState(showAlert(
      'Restore snapshot',
      `Put this project back to "${snap.name}"? Documents added since will be removed from the project.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Restore',
          style: 'destructive',
          onPress: async () => {
            try {
              const count = await rollbackProjectSnapshot(snap.id);
              setAlertState(showAlert('Restored', `${count} ${count === 1 ? 'document' : 'documents'} restored.`));
              void reload();
            } catch (e) {
              setAlertState(showAlert('Restore failed', errorText(e)));
            }
          },
        },
      ],
    ));
  };

  return (
    <View style={[styles.wrap, { borderColor: colors.border }]} testID="project-snapshots">
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">Snapshots</Text>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Save snapshot" accessibilityState={{ disabled: savingNow, busy: savingNow }} onPress={save} disabled={savingNow} testID="project-snapshot-save" style={styles.action}>
          <Icon name="save" size={14} color={savingNow ? colors.textMuted : colors.primary} />
          <Text style={[styles.actionText, { color: savingNow ? colors.textMuted : colors.primary }]}>Save snapshot</Text>
        </TouchableOpacity>
      </View>
      {loadingNow && snapshots.length === 0 ? (
        <View style={styles.status} testID="project-snapshots-loading" accessibilityRole="progressbar" accessibilityLabel="Loading snapshots">
          <ActivityIndicator size="small" color={colors.primary} />
          <Text style={[styles.meta, { color: colors.textSecondary }]}>Loading snapshots…</Text>
        </View>
      ) : null}
      {loadError ? (
        <View style={[styles.errorBox, { borderColor: colors.error }]} testID="project-snapshots-load-error" accessibilityRole="alert">
          <Text style={[styles.errorText, { color: colors.text }]} testID="project-snapshots-load-error-message">Could not load snapshots. {loadError}</Text>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Retry loading snapshots"
            accessibilityState={{ disabled: loadingNow }}
            disabled={loadingNow}
            onPress={() => { void reload(); }}
            testID="project-snapshots-retry"
            style={styles.action}
          >
            <Icon name="refresh-cw" size={14} color={loadingNow ? colors.textMuted : colors.primary} />
            <Text style={[styles.actionText, { color: loadingNow ? colors.textMuted : colors.primary }]}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : null}
      {!loadingNow && !loadError && snapshots.length === 0 ? (
        <EmptyState icon="camera" title="No snapshots yet" body="Tap Save snapshot above to keep this project's state to return to later." />
      ) : snapshots.map((snap) => (
        <View key={snap.id} style={styles.row} testID={`project-snapshot-${snap.id}`}>
          <View style={styles.rowText}>
            <Text style={[styles.body, { color: colors.text }]} numberOfLines={1}>{snap.name}</Text>
            <Text style={[styles.meta, { color: colors.textSecondary }]}>{`${new Date(snap.createdAt).toLocaleString()} · ${snap.documents} docs`}</Text>
          </View>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Restore ${snap.name}`} onPress={() => restore(snap)} testID={`project-snapshot-restore-${snap.id}`} style={styles.action}>
            <Icon name="rotate-ccw" size={14} color={colors.primary} />
            <Text style={[styles.actionText, { color: colors.primary }]}>Restore</Text>
          </TouchableOpacity>
        </View>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { marginHorizontal: SPACING.lg, marginTop: SPACING.md, padding: SPACING.md, borderWidth: 1, gap: SPACING.sm },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { ...TYPOGRAPHY.h3 },
  body: { ...TYPOGRAPHY.body },
  meta: { ...TYPOGRAPHY.meta },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SPACING.sm },
  rowText: { flex: 1, gap: SPACING.xs },
  action: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: SPACING.xs, padding: SPACING.xs, minHeight: SIZES.touchTarget, minWidth: SIZES.touchTarget },
  actionText: { ...TYPOGRAPHY.meta },
  status: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, minHeight: SIZES.touchTarget },
  errorBox: { borderWidth: 1, borderRadius: 8, padding: SPACING.sm, gap: SPACING.xs },
  errorText: { ...TYPOGRAPHY.bodySmall },
});

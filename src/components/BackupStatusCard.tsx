import React, { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from './Button';
import { useBackupReminder } from '../atlasTools/backupReminder';
import { runAutomaticBackup, supportsAutomaticBackup, useAutomaticBackup } from '../atlasTools/automaticBackup';
import { backupStatusDetails } from '../atlasTools/backupStatus';
import { whatToTry } from '../utils/whatToTry';

/** One row that says when the last backup finished, whether a restore test passed, and when the next automatic backup runs. */
export function BackupStatusCard({ onManualBackup, now = Date.now() }: { onManualBackup?: () => void; now?: number }) {
  const { colors } = useTheme();
  const manualLast = useBackupReminder((s) => s.lastBackupAt);
  const auto = useAutomaticBackup();
  const [busy, setBusy] = useState(false);
  const details = backupStatusDetails(manualLast, auto, now);
  const automaticReady = auto.enabled && supportsAutomaticBackup();
  const backupNow = async () => {
    if (!automaticReady) { onManualBackup?.(); return; }
    setBusy(true);
    try {
      const name = await runAutomaticBackup(true);
      if (name) Alert.alert('Backup saved', name);
      else Alert.alert('Backup not started', 'Keep Atlantis unlocked and try again.');
    } catch (e) { Alert.alert('Backup failed', whatToTry(e)); }
    finally { setBusy(false); }
  };
  return (
    <View testID="backup-status-card" style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Text accessibilityRole="header" style={[styles.heading, { color: colors.text }]}>Backup status</Text>
      <Text testID="backup-status-last" style={[styles.line, { color: colors.textSecondary }]}>
        {details.lastBackupAt ? `Last backup: ${new Date(details.lastBackupAt).toLocaleString()}` : 'Last backup: none yet'}
      </Text>
      <Text testID="backup-status-restore" style={[styles.line, { color: colors.textSecondary }]}>
        {details.restoreTestAt ? `Restore test: passed ${new Date(details.restoreTestAt).toLocaleString()}` : 'Restore test: not tested yet'}
      </Text>
      <Text testID="backup-status-next" style={[styles.line, { color: colors.textSecondary }]}>
        {!auto.enabled ? 'Automatic backup: off' : details.nextDue
          ? 'Next automatic backup: due now (runs while Atlantis is open and unlocked)'
          : `Next automatic backup: ${new Date(details.nextAt ?? now).toLocaleString()}`}
      </Text>
      {!!auto.lastError && <Text testID="backup-status-error" accessibilityRole="alert" style={[styles.line, { color: colors.error }]}>{auto.lastError}</Text>}
      <View style={styles.action}>
        <Button title="Back up now" size="small" variant="outline" disabled={busy} loading={busy} onPress={() => { void backupNow(); }} testID="backup-status-now" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: SPACING.sm, padding: SPACING.md, borderWidth: 1, borderRadius: 12, marginBottom: SPACING.lg },
  heading: { ...TYPOGRAPHY.h3 },
  line: { ...TYPOGRAPHY.bodySmall },
  action: { alignItems: 'flex-start' },
});

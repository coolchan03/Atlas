import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ScreenHeader } from '../components/ScreenHeader';
import { useBackupReminder } from '../atlasTools/backupReminder';
import { useOfflineSendQueue } from '../services/chat/offlineSendQueue';
import { nearbySync, type NearbyStatus } from '../services/nearbySync';
import { loadStorageGroups } from '../storage/storageGroups';
import { hardwareService } from '../services/hardware';
import { useAppStore } from '../stores/appStore';
import { healthRows, type HealthRow } from './healthRows';

const MB = 1024 ** 2;

/** One screen for the phone's health: backup, device sync, waiting messages, storage and model fit. Each row reads its own store. */
export function HealthScreen() {
  const { colors } = useTheme();
  const lastBackupAt = useBackupReminder((s) => s.lastBackupAt);
  const queued = useOfflineSendQueue((s) => s.items.length);
  const downloaded = useAppStore((s) => s.downloadedModels);
  const [nearby, setNearby] = useState<NearbyStatus>(nearbySync.getStatus());
  const [storageBytes, setStorageBytes] = useState(0);
  useEffect(() => nearbySync.subscribe(setNearby), []);
  useEffect(() => {
    let live = true;
    loadStorageGroups().then((groups) => {
      if (live) setStorageBytes(groups.reduce((sum, g) => sum + g.items.reduce((s, i) => s + i.bytes, 0), 0));
    }).catch(() => { if (live) setStorageBytes(0); });
    return () => { live = false; };
  }, []);

  const largest = downloaded.reduce((max, m) => Math.max(max, m.fileSize ?? 0), 0);
  const rows = healthRows({
    now: Date.now(),
    lastBackupAt,
    queuedSends: queued,
    nearby: { enabled: nearby.enabled, lastSync: nearby.lastSync, lastError: nearby.lastError },
    storageBytes,
    totalRamMB: hardwareService.getTotalMemoryGB() * 1024,
    largestModelMB: largest > 0 ? largest / MB : null,
  });

  return (
    <View style={[styles.fill, { backgroundColor: colors.background }]}>
      <ScreenHeader title="Health" />
      <ScrollView contentContainerStyle={styles.body} testID="health-screen">
        {rows.map((row) => <HealthLine key={row.id} row={row} />)}
      </ScrollView>
    </View>
  );
}

function HealthLine({ row }: { row: HealthRow }) {
  const { colors } = useTheme();
  const tone = row.tone === 'bad' ? colors.error : row.tone === 'warn' ? colors.warning : colors.textSecondary;
  return (
    <View style={[styles.row, { borderColor: colors.border, backgroundColor: colors.surface }]} testID={`health-${row.id}`} accessibilityLabel={`${row.label}: ${row.value}`}>
      <Text style={[styles.label, { color: colors.textMuted }]}>{row.label}</Text>
      <Text style={[styles.value, { color: tone }]}>{row.value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  body: { padding: SPACING.md, gap: SPACING.sm },
  row: { borderWidth: 1, borderRadius: 10, padding: SPACING.md, gap: SPACING.xs },
  label: { ...TYPOGRAPHY.meta },
  value: { ...TYPOGRAPHY.body },
});

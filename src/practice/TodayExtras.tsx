/** More of Today: a running timer, quiet clients, the month's hours and the bookkeeper's spreadsheets. */
import React, { useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { Button } from '../components/Button';
import { saveText } from '../study/exportFiles';
import { useThemedStyles } from '../theme/useThemedStyles';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { dayText, duration, type Client } from './clients';
import { invoicesCsv, markContacted, monthTime, quietClients, timesheetCsv } from './clientWork';
import { useBusinessDrafts } from './draftStore';
import { usePractice } from './practiceStore';
import { stopWorkTimer, timerIsLive, timerMinutes, useTick } from './workTimer';

export function RunningTimer({ projectId }: { projectId?: string }) {
  const styles = useThemedStyles(createStyles);
  const timer = useBusinessDrafts((s) => s.timer);
  const [said, setSaid] = useState('');
  const client = usePractice((s) => (timer ? s.getWorkspace(timer.projectId).clients.find((c) => c.id === timer.clientId) : undefined));
  // A timer belonging to another business is not named here, so one business's clients never show in another.
  const here = !!timer && timer.projectId === projectId;
  const live = timerIsLive(timer);
  useTick(here);
  if (!live && !said) return null;
  return (
    <View style={styles.wide} testID="today-timer">
      {timer && live ? (
        <View style={styles.row}>
          <Text style={styles.text}>{here ? `Timing ${client?.name ?? 'a removed client'}: ${duration(timerMinutes(timer))}` : 'A timer is running in another business.'}</Text>
          {here ? <Button title="Stop and log" size="small" onPress={() => setSaid(stopWorkTimer())} testID="today-timer-stop" /> : null}
        </View>
      ) : null}
      {said ? <Text style={styles.meta} testID="today-timer-said">{said}</Text> : null}
    </View>
  );
}

export function QuietClients({ projectId, clients, onOpen }: { projectId?: string; clients: Client[]; onOpen: (id: string) => void }) {
  const styles = useThemedStyles(createStyles);
  const quiet = quietClients(clients);
  return (
    <View style={styles.card} testID="today-quiet">
      <Text style={styles.title}>Not contacted in 30 days</Text>
      {quiet.length === 0 ? <Text style={styles.meta}>No active client has gone quiet.</Text> : null}
      {quiet.slice(0, 8).map(({ client, days }) => (
        <View key={client.id} style={styles.row}>
          <TouchableOpacity onPress={() => onOpen(client.id)} accessibilityRole="button" testID={`today-quiet-${client.id}`}>
            <Text style={styles.text}>{`${client.name}: ${days} days`}</Text>
          </TouchableOpacity>
          <Button title="Contacted today" size="small" variant="ghost" onPress={() => usePractice.getState().put(markContacted(client), projectId)} testID={`today-contacted-${client.id}`} />
        </View>
      ))}
    </View>
  );
}

export function MonthTime({ clients, onOpen }: { clients: Client[]; onOpen: (id: string) => void }) {
  const styles = useThemedStyles(createStyles);
  const rows = monthTime(clients);
  return (
    <View style={styles.card} testID="today-month">
      <Text style={styles.title}>{`Time this month: ${duration(rows.reduce((s, r) => s + r.minutes, 0))}`}</Text>
      {rows.length === 0 ? <Text style={styles.meta}>No time logged this month.</Text> : null}
      {rows.slice(0, 8).map(({ client, minutes }) => (
        <TouchableOpacity key={client.id} onPress={() => onOpen(client.id)} accessibilityRole="button" testID={`today-month-${client.id}`}>
          <Text style={styles.text}>{`${client.name}: ${duration(minutes)}`}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

export function BookkeeperFiles({ clients }: { clients: Client[] }) {
  const styles = useThemedStyles(createStyles);
  const [said, setSaid] = useState('');
  const save = (name: string, file: { text: string; count: number }) => {
    if (!file.count) { setSaid(`No ${name} to save yet.`); return; }
    saveText(`${name}-${dayText(Date.now())}.csv`, file.text)
      .then((where) => setSaid(where ? `Saved ${file.count} rows to ${where}.` : 'Not saved.'))
      .catch((e: Error) => setSaid(`Could not save the file: ${e.message}`));
  };
  return (
    <View style={styles.wide}>
      <View style={styles.row}>
        <Button title="Save timesheet" size="small" variant="ghost" onPress={() => save('timesheet', timesheetCsv(clients))} testID="today-timesheet" />
        <Button title="Save invoice list" size="small" variant="ghost" onPress={() => save('invoices', invoicesCsv(clients))} testID="today-invoices" />
      </View>
      {said ? <Text style={styles.meta} testID="today-files-said">{said}</Text> : null}
    </View>
  );
}

const createStyles = (colors: ThemeColors) => ({
  wide: { width: '100%' as const, gap: SPACING.xs },
  card: { flexGrow: 1, flexBasis: 260, padding: SPACING.md, gap: SPACING.xs, borderWidth: 1, borderColor: colors.border, borderRadius: 8, backgroundColor: colors.surface },
  row: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, alignItems: 'center' as const, gap: SPACING.xs },
  title: { ...TYPOGRAPHY.label, color: colors.textMuted },
  text: { ...TYPOGRAPHY.body, color: colors.text },
  meta: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
});

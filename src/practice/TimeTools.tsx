/** Timing work, noting contact and choosing payment terms on one client. */
import React, { useState } from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Button } from '../components/Button';
import { useThemedStyles } from '../theme/useThemedStyles';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { duration, type Client } from './clients';
import { addDatedNote, lastContact, markContacted } from './clientWork';
import { useBusinessDrafts } from './draftStore';
import { stopWorkTimer, timerIsLive, timerMinutes, useTick } from './workTimer';

const TERMS: Array<{ id: string; label: string; days?: number }> = [
  { id: 'none', label: 'No due date' }, { id: '0', label: 'Due on receipt', days: 0 }, { id: '14', label: '14 days', days: 14 }, { id: '30', label: '30 days', days: 30 },
];
const QUICK = [15, 30, 60];

/** Start and stop a timer for this client, or fill a common number of minutes into the box. */
export function TimerControls({ client, projectId, note, onMinutes, onSaid, onStopped }: { client: Client; projectId?: string; note: string; onMinutes: (text: string) => void; onSaid: (text: string) => void; onStopped: () => void }) {
  const styles = useThemedStyles(createStyles);
  const timer = useBusinessDrafts((s) => s.timer);
  const mine = timer?.clientId === client.id;
  const busy = !mine && timerIsLive(timer);
  useTick(mine);
  return (
    <View style={styles.row}>
      {mine
        ? <Button title={`Stop timer (${duration(timerMinutes(timer))} so far)`} size="small" onPress={() => { onSaid(stopWorkTimer(note)); onStopped(); }} testID="client-timer-stop" />
        : <Button title="Start timer" size="small" variant="outline" disabled={busy} onPress={() => { useBusinessDrafts.getState().startTimer({ clientId: client.id, projectId, startedAt: Date.now() }); onSaid('Timer started. It keeps counting if you leave this screen.'); }} testID="client-timer-start" />}
      {QUICK.map((m) => <Button key={m} title={duration(m)} size="small" variant="ghost" onPress={() => onMinutes(String(m))} testID={`client-quick-${m}`} />)}
      {busy ? <Text style={styles.meta} testID="client-timer-busy">A timer is running for another client. Stop it there first.</Text> : null}
    </View>
  );
}

/** Days the client has to pay. It goes on invoices made from now on. */
export function TermsChips({ client, put }: { client: Client; put: (c: Client) => void }) {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.row}>
      {TERMS.map((t) => {
        const on = client.termsDays === t.days;
        return (
          <TouchableOpacity key={t.id} onPress={() => put({ ...client, termsDays: t.days })} accessibilityRole="radio" accessibilityState={{ selected: on }} style={[styles.chip, on && styles.chipOn]} testID={`client-terms-${t.id}`}>
            <Text style={on ? styles.chipTextOn : styles.chipText}>{t.label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

/** When the person was last in touch, and a dated line for the notes. */
export function ContactLog({ client, put }: { client: Client; put: (c: Client) => void }) {
  const styles = useThemedStyles(createStyles);
  const [line, setLine] = useState('');
  const [error, setError] = useState('');
  const add = () => { try { put(addDatedNote(client, line)); setLine(''); setError(''); } catch (e) { setError((e as Error).message); } };
  return (
    <View style={styles.box}>
      <View style={styles.row}>
        <Text style={styles.meta} testID="client-last-contact">{lastContact(client)}</Text>
        <Button title="Contacted today" size="small" variant="ghost" onPress={() => put(markContacted(client))} testID="client-contacted" />
      </View>
      <TextInput value={line} onChangeText={setLine} placeholder="Add a dated note, such as called about Q4" style={styles.input} accessibilityLabel="Dated note" testID="client-dated-note" />
      <Button title="Add to notes" size="small" variant="outline" onPress={add} disabled={!line.trim()} testID="client-dated-add" />
      {error ? <Text style={styles.error} testID="client-dated-error">{error}</Text> : null}
    </View>
  );
}

const createStyles = (colors: ThemeColors) => ({
  box: { gap: SPACING.xs },
  row: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, alignItems: 'center' as const, gap: SPACING.xs },
  chip: { paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs, borderRadius: 14, borderWidth: 1, borderColor: colors.border },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { ...TYPOGRAPHY.bodySmall, color: colors.text },
  chipTextOn: { ...TYPOGRAPHY.bodySmall, color: colors.background },
  meta: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
  error: { ...TYPOGRAPHY.bodySmall, color: colors.error },
  input: { ...TYPOGRAPHY.body, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: SPACING.sm },
});

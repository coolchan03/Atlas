/** One watch: what it looks at, what it found, and what can be done with that. */
import React, { useState } from 'react';
import { StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SendOnButton } from '../share/SendOnButton';
import { startChatWith } from '../connect/startChat';
import { useSchedule } from '../schedule/store';
import { lastAnswerOf } from '../schedule/resultAlerts';
import { Choice, WATCH_HOURS, clockText } from './NewWatchBox';
import type { WatcherRow } from './watchers';

const NEW_BADGE = 'New';
type Navigation = { navigate: (name: string, params?: object) => void };
export interface WatcherCardProps { row: WatcherRow; navigation: Navigation; checking: string | null; onCheck: (row: WatcherRow) => void; onRemove: (row: WatcherRow) => void }

const Link: React.FC<{ label: string; onPress: () => void; testID?: string; danger?: boolean; disabled?: boolean }> = ({ label, onPress, testID, danger, disabled }) => {
  const { colors } = useTheme();
  return (
    <TouchableOpacity accessibilityRole="button" onPress={onPress} testID={testID} disabled={disabled}>
      <Text style={[styles.link, { color: danger ? colors.error : colors.primary }]}>{label}</Text>
    </TouchableOpacity>
  );
};

const Settings: React.FC<{ row: WatcherRow }> = ({ row }) => {
  const { colors } = useTheme();
  const update = useSchedule((s) => s.update);
  const [onlyIf, setOnlyIf] = useState(row.onlyIf ?? '');
  const weekly = row.repeat === 'weekly';
  return (
    <View style={styles.settings}>
      <View style={styles.choices}>
        <Choice label="Every day" on={!weekly} onPress={() => update(row.id, { repeat: 'daily' })} testID={`watcher-daily-${row.id}`} />
        <Choice label="Every week" on={weekly} onPress={() => update(row.id, { repeat: 'weekly', weekday: new Date().getDay() })} testID={`watcher-weekly-${row.id}`} />
        {WATCH_HOURS.map((h) => <Choice key={h} label={clockText(h)} on={row.hour === h} onPress={() => update(row.id, { hour: h, minute: 0 })} testID={`watcher-hour-${h}-${row.id}`} />)}
      </View>
      <TextInput value={onlyIf} onChangeText={(v) => { setOnlyIf(v); update(row.id, { onlyIf: v.trim() || undefined }); }} placeholder="Only tell me when it mentions (comma separated)" placeholderTextColor={colors.textMuted}
        autoCapitalize="none" style={[styles.input, { color: colors.text, borderColor: colors.border }]} accessibilityLabel="Only tell me when a change mentions" testID={`watcher-only-${row.id}`} />
    </View>
  );
};

export const WatcherCard: React.FC<WatcherCardProps> = ({ row, navigation, checking, onCheck, onRemove }) => {
  const { colors } = useTheme();
  const update = useSchedule((s) => s.update);
  const [open, setOpen] = useState<'history' | 'settings' | null>(null);
  const found = row.chatId ? lastAnswerOf(row.chatId) : '';
  const openChat = (chatId: string) => { update(row.id, { resultSeen: true }); navigation.navigate('Chat', { conversationId: chatId }); };
  const ask = () => startChatWith(navigation, { starter: `About what you found watching ${row.name}:\n\n${found.slice(0, 1500)}\n\nMy question: `, tools: ['web_search', 'read_url'] });
  const toggle = (panel: 'history' | 'settings') => setOpen((now) => (now === panel ? null : panel));
  return (
    <View style={[styles.row, { borderColor: row.unseen ? colors.primary : colors.border, backgroundColor: colors.surface }]} testID={`watcher-${row.id}`}>
      <View style={styles.top}>
        <View style={styles.text}>
          <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>{row.name}</Text>
          <Text style={[styles.meta, { color: colors.textSecondary }]} numberOfLines={1}>{`${row.kind}: ${row.target}`}</Text>
        </View>
        {row.unseen && <Text style={[styles.meta, { color: colors.primary }]} testID={`watcher-new-${row.id}`}>{NEW_BADGE}</Text>}
        <Switch value={row.enabled} onValueChange={(on) => update(row.id, { enabled: on })} accessibilityLabel={`Watch ${row.name}`} />
      </View>
      <Text style={[styles.meta, { color: colors.textMuted }]}>{`${row.when}. ${row.lastChecked}.${row.onlyIf ? ` Only mentions of: ${row.onlyIf}.` : ''}`}</Text>
      {row.error ? <Text style={[styles.meta, { color: colors.error }]}>{`Last check failed: ${row.error}`}</Text> : null}
      <View style={styles.actions}>
        {row.chatId ? <Link label="Open last result" onPress={() => openChat(row.chatId!)} testID={`watcher-open-${row.id}`} /> : null}
        <Link label={checking === row.id ? 'Checking...' : 'Check now'} disabled={checking !== null} onPress={() => onCheck(row)} testID={`watcher-check-${row.id}`} />
        {found ? <Link label="Ask about it" onPress={ask} testID={`watcher-ask-${row.id}`} /> : null}
        {row.history.length ? <Link label={`Changes (${row.history.length})`} onPress={() => toggle('history')} testID={`watcher-history-${row.id}`} /> : null}
        <Link label={open === 'settings' ? 'Done' : 'Change'} onPress={() => toggle('settings')} testID={`watcher-change-${row.id}`} />
        <Link label="Remove" danger onPress={() => onRemove(row)} testID={`watcher-remove-${row.id}`} />
      </View>
      {open === 'history' && row.history.map((h) => (
        <TouchableOpacity key={h.chatId} accessibilityRole="button" onPress={() => openChat(h.chatId)} style={[styles.entry, { borderTopColor: colors.border }]} testID={`watcher-entry-${h.chatId}`}>
          <Text style={[styles.meta, { color: colors.textMuted }]}>{new Date(h.at).toLocaleDateString()}</Text>
          <Text style={[styles.meta, styles.text, { color: colors.text }]} numberOfLines={2}>{h.line}</Text>
        </TouchableOpacity>
      ))}
      {open === 'settings' && <Settings row={row} />}
      {found ? <SendOnButton text={`${row.name}\n\n${found}`} testID={`watcher-send-${row.id}`} /> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  row: { borderWidth: 1, borderRadius: 8, padding: SPACING.md, gap: SPACING.xs },
  top: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  text: { flex: 1 },
  name: { ...TYPOGRAPHY.body },
  meta: { ...TYPOGRAPHY.meta },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.lg, marginTop: SPACING.xs },
  link: { ...TYPOGRAPHY.body },
  entry: { flexDirection: 'row', gap: SPACING.md, borderTopWidth: 1, paddingTop: SPACING.xs },
  settings: { gap: SPACING.sm, marginTop: SPACING.xs },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
  input: { borderWidth: 1, borderRadius: 8, paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs, ...TYPOGRAPHY.body },
});

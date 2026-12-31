import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';

export type NewWatchKind = 'page' | 'youtube' | 'earnings' | 'news' | 'github';
export interface WatchTiming { repeat?: 'daily' | 'weekly'; hour?: number; onlyIf?: string }

const KINDS: { id: NewWatchKind; label: string; placeholder: string }[] = [
  { id: 'page', label: 'Web page', placeholder: 'https://example.com/pricing' },
  { id: 'youtube', label: 'YouTube', placeholder: 'youtube.com/@channel' },
  { id: 'earnings', label: 'Earnings', placeholder: 'Ticker, like AAPL' },
  { id: 'news', label: 'News', placeholder: 'Company or product, like Acme' },
  { id: 'github', label: 'GitHub', placeholder: '' },
];
export const WATCH_HOURS = [8, 12, 18];
export const clockText = (hour: number): string => `${String(hour).padStart(2, '0')}:00`;

export const Choice: React.FC<{ label: string; on: boolean; onPress: () => void; testID: string }> = ({ label, on, onPress, testID }) => {
  const { colors } = useTheme();
  return (
    <TouchableOpacity accessibilityRole="button" accessibilityState={{ selected: on }} onPress={onPress} style={[styles.kind, { borderColor: on ? colors.primary : colors.border }]} testID={testID}>
      <Text style={[styles.meta, { color: on ? colors.primary : colors.textSecondary }]}>{label}</Text>
    </TouchableOpacity>
  );
};

function addPage(target: string, repeat: 'daily' | 'weekly', hour: number): string {
  const url = /^https?:\/\//i.test(target) ? target : `https://${target}`;
  if (!/^https:\/\/[^\s/]+\.[^\s]+$/i.test(url)) return 'Give the address of the page, like https://example.com/pricing.';
  const { useSchedule } = require('../schedule/store') as typeof import('../schedule/store');
  useSchedule.getState().add({ name: `Watch ${url.replace(/^https?:\/\//, '').slice(0, 40)}`, kind: 'watch', url, prompt: 'Say what changed on this page that matters to a reader. Ignore changes that only move things around.', repeat, hour, minute: 0, ...(repeat === 'weekly' ? { weekday: new Date().getDay() } : {}) });
  return `Watching ${url} ${repeat === 'weekly' ? 'every week' : 'every day'} at ${clockText(hour)}. Only a change makes a chat.`;
}

function addGitHub(repeat: 'daily' | 'weekly', hour: number): string {
  const { useGitHubRepos } = require('../services/github/githubRepos') as typeof import('../services/github/githubRepos');
  const count = useGitHubRepos.getState().repos.length;
  if (!count) return 'Add a repository on the GitHub screen first.';
  const { useSchedule } = require('../schedule/store') as typeof import('../schedule/store');
  useSchedule.getState().add({ name: 'Watch GitHub', kind: 'github', prompt: 'New pull requests and failed checks.', repeat, hour, minute: 0, ...(repeat === 'weekly' ? { weekday: new Date().getDay() } : {}) });
  return `Watching ${count} ${count === 1 ? 'repository' : 'repositories'} ${repeat === 'weekly' ? 'every week' : 'every day'} at ${clockText(hour)} for new pull requests and failed checks.`;
}

function addByKind(kind: NewWatchKind, target: string, { repeat = 'daily', hour = 8 }: WatchTiming): string {
  if (kind === 'github') return addGitHub(repeat, hour);
  if (!target) return 'Type what to watch first.';
  if (kind === 'page') return addPage(target, repeat, hour);
  const time = clockText(hour);
  if (kind === 'youtube') {
    const channel = /^(www\.|m\.)?youtube\.com\//i.test(target) ? `https://${target}` : target;
    return (require('../youtube/channelWatch') as typeof import('../youtube/channelWatch')).runYoutubeWatchTool({ channel, repeat, time });
  }
  return (require('../watch/companyWatchTool') as typeof import('../watch/companyWatchTool')).runCompanyWatchTool({ kind, company: target, repeat, time });
}

/** Adds one watch, every day at 08:00 unless told otherwise. Returns what to tell the person. */
export function addWatch(kind: NewWatchKind, target: string, timing: WatchTiming = {}): string {
  const { useSchedule } = require('../schedule/store') as typeof import('../schedule/store');
  const before = new Set(useSchedule.getState().tasks.map((t) => t.id));
  const said = addByKind(kind, target.trim(), timing);
  const onlyIf = timing.onlyIf?.trim();
  const made = useSchedule.getState().tasks.find((t) => !before.has(t.id));
  if (!made || !onlyIf || kind === 'github') return said;
  useSchedule.getState().update(made.id, { onlyIf });
  return `${said} You will only hear about changes that mention: ${onlyIf}.`;
}

/** The form at the top of Watchers: pick what kind of thing to watch, how often, type it, add it. */
export const NewWatchBox: React.FC = () => {
  const { colors } = useTheme();
  const [kind, setKind] = useState<NewWatchKind>('page');
  const [target, setTarget] = useState('');
  const [repeat, setRepeat] = useState<'daily' | 'weekly'>('daily');
  const [hour, setHour] = useState(8);
  const [onlyIf, setOnlyIf] = useState('');
  const [note, setNote] = useState('');
  const current = KINDS.find((k) => k.id === kind) ?? KINDS[0];
  const add = () => {
    const said = addWatch(kind, target, { repeat, hour, onlyIf });
    setNote(said);
    if (/^(Watching|Saved)/.test(said)) { setTarget(''); setOnlyIf(''); }
  };
  const input = [styles.input, { color: colors.text, borderColor: colors.border }];
  return (
    <View style={[styles.box, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="new-watch">
      <View style={styles.kinds}>
        {KINDS.map((k) => <Choice key={k.id} label={k.label} on={k.id === kind} onPress={() => setKind(k.id)} testID={`new-watch-${k.id}`} />)}
      </View>
      {kind !== 'github' && (
        <>
          <TextInput value={target} onChangeText={setTarget} placeholder={current.placeholder} placeholderTextColor={colors.textMuted} autoCapitalize="none" autoCorrect={false}
            style={input} accessibilityLabel="What to watch" testID="new-watch-target" />
          <TextInput value={onlyIf} onChangeText={setOnlyIf} placeholder="Only tell me when it mentions (optional)" placeholderTextColor={colors.textMuted} autoCapitalize="none"
            style={input} accessibilityLabel="Only tell me when a change mentions" testID="new-watch-only" />
        </>
      )}
      <View style={styles.kinds}>
        <Choice label="Every day" on={repeat === 'daily'} onPress={() => setRepeat('daily')} testID="new-watch-daily" />
        <Choice label="Every week" on={repeat === 'weekly'} onPress={() => setRepeat('weekly')} testID="new-watch-weekly" />
        {WATCH_HOURS.map((h) => <Choice key={h} label={clockText(h)} on={hour === h} onPress={() => setHour(h)} testID={`new-watch-hour-${h}`} />)}
      </View>
      <Button title="Add watch" size="small" onPress={add} disabled={kind !== 'github' && !target.trim()} testID="new-watch-add" />
      {note ? <Text style={[styles.meta, { color: colors.textSecondary }]} testID="new-watch-note">{note}</Text> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: 8, padding: SPACING.md, gap: SPACING.sm },
  kinds: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
  kind: { borderWidth: 1, borderRadius: 16, paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs },
  input: { borderWidth: 1, borderRadius: 8, paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs, ...TYPOGRAPHY.body },
  meta: { ...TYPOGRAPHY.meta },
});

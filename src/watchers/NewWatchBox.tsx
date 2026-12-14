import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';

export type NewWatchKind = 'page' | 'youtube' | 'earnings' | 'news';

const KINDS: { id: NewWatchKind; label: string; placeholder: string }[] = [
  { id: 'page', label: 'Web page', placeholder: 'https://example.com/pricing' },
  { id: 'youtube', label: 'YouTube', placeholder: 'youtube.com/@channel' },
  { id: 'earnings', label: 'Earnings', placeholder: 'Ticker, like AAPL' },
  { id: 'news', label: 'News', placeholder: 'Company or product, like Acme' },
];

/** Adds one watch, checked every day at 08:00 (changed later on Scheduled tasks). Returns what to tell the person. */
export function addWatch(kind: NewWatchKind, target: string): string {
  const t = target.trim();
  if (!t) return 'Type what to watch first.';
  if (kind === 'youtube') {
    const channel = /^(www\.|m\.)?youtube\.com\//i.test(t) ? `https://${t}` : t;
    return (require('../youtube/channelWatch') as typeof import('../youtube/channelWatch')).runYoutubeWatchTool({ channel });
  }
  if (kind === 'earnings' || kind === 'news') return (require('../watch/companyWatchTool') as typeof import('../watch/companyWatchTool')).runCompanyWatchTool({ kind, company: t });
  const url = /^https?:\/\//i.test(t) ? t : `https://${t}`;
  if (!/^https:\/\/[^\s/]+\.[^\s]+$/i.test(url)) return 'Give the address of the page, like https://example.com/pricing.';
  const { useSchedule } = require('../schedule/store') as typeof import('../schedule/store');
  useSchedule.getState().add({ name: `Watch ${url.replace(/^https?:\/\//, '').slice(0, 40)}`, kind: 'watch', url, prompt: 'Say what changed on this page that matters to a reader. Ignore changes that only move things around.', repeat: 'daily', hour: 8, minute: 0 });
  return `Watching ${url} every day at 08:00. Only a change makes a chat.`;
}

/** The form at the top of Watchers: pick what kind of thing to watch, type it, add it. */
export const NewWatchBox: React.FC = () => {
  const { colors } = useTheme();
  const [kind, setKind] = useState<NewWatchKind>('page');
  const [target, setTarget] = useState('');
  const [note, setNote] = useState('');
  const current = KINDS.find((k) => k.id === kind) ?? KINDS[0];
  const add = () => {
    const said = addWatch(kind, target);
    setNote(said);
    if (/^(Watching|Saved)/.test(said)) setTarget('');
  };
  return (
    <View style={[styles.box, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="new-watch">
      <View style={styles.kinds}>
        {KINDS.map((k) => (
          <TouchableOpacity key={k.id} accessibilityRole="button" accessibilityState={{ selected: k.id === kind }} onPress={() => setKind(k.id)}
            style={[styles.kind, { borderColor: k.id === kind ? colors.primary : colors.border }]} testID={`new-watch-${k.id}`}>
            <Text style={[styles.meta, { color: k.id === kind ? colors.primary : colors.textSecondary }]}>{k.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <TextInput value={target} onChangeText={setTarget} placeholder={current.placeholder} placeholderTextColor={colors.textMuted} autoCapitalize="none" autoCorrect={false}
        style={[styles.input, { color: colors.text, borderColor: colors.border }]} testID="new-watch-target" />
      <Button title="Add watch" size="small" onPress={add} disabled={!target.trim()} testID="new-watch-add" />
      {note ? <Text style={[styles.meta, { color: colors.textSecondary }]} testID="new-watch-note">{note}</Text> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: 8, padding: SPACING.md, gap: SPACING.sm },
  kinds: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
  kind: { borderWidth: 1, borderRadius: 16, paddingHorizontal: SPACING.sm, paddingVertical: 2 },
  input: { borderWidth: 1, borderRadius: 8, paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs, ...TYPOGRAPHY.body },
  meta: { ...TYPOGRAPHY.meta },
});

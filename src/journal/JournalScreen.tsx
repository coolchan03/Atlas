import React from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ScreenHeader } from '../components/ScreenHeader';
import { Button } from '../components/Button';
import { SplitView } from '../components/SplitView';
import { promptFor } from './prompts';
import { safeFileName, saveMarkdown } from '../study/exportFiles';
import { dayKey, MOODS, streak, useJournal, type JournalEntry } from './store';
import { summarizeWeek } from './summary';
import { draftDiffers, loadJournalDrafts, saveJournalDrafts, shiftDay, type JournalDraft } from './journalDrafts';
import { wordCount } from '../writing/wordBudget';

/** A private page for each day: a question to start from, how the day felt, and a short look back at the week by the phone's own AI. */
export const JournalScreen: React.FC = () => {
  const { colors } = useTheme();
  const { entries, save, remove } = useJournal();
  const today = dayKey();
  const initialPage = entries.find((e) => e.day === today);
  const [day, setDay] = React.useState(today);
  const page = entries.find((e) => e.day === day);
  const [text, setText] = React.useState(initialPage?.text ?? '');
  const [mood, setMood] = React.useState<number | null>(initialPage?.mood ?? null);
  const [more, setMore] = React.useState(0);
  const [summary, setSummary] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [note, setNote] = React.useState('');
  const [drafts, setDrafts] = React.useState<Record<string, JournalDraft>>({});
  const draftsRef = React.useRef(drafts);
  draftsRef.current = drafts;
  const [undo, setUndo] = React.useState<JournalEntry | null>(null);
  const [find, setFind] = React.useState('');
  const words = find.toLowerCase().split(/\s+/).filter(Boolean);
  const earlier = entries.filter((e) => e.day !== day && words.every((w) => `${e.day} ${e.text}`.toLowerCase().includes(w)));
  const saveAll = () => {
    const pages = [...entries].sort((a, b) => a.day.localeCompare(b.day))
      .map((e) => `## ${e.day}${e.mood ? ` (${MOODS.find((m) => m.value === e.mood)?.label})` : ''}\n\n${e.text}`);
    saveMarkdown(safeFileName('journal', 'md'), `# Journal\n\n${pages.join('\n\n')}\n`)
      .then((where) => setNote(where ? `Saved ${entries.length} ${entries.length === 1 ? 'page' : 'pages'} to ${where}.` : 'Not saved.'))
      .catch((e: Error) => setNote(`Could not save the file: ${e.message}`));
  };

  const persistDrafts = (next: Record<string, JournalDraft>) => {
    draftsRef.current = next;
    setDrafts(next);
    void saveJournalDrafts(next).catch(() => undefined);
  };

  React.useEffect(() => {
    let alive = true;
    loadJournalDrafts().then((saved) => {
      if (!alive) return;
      // Keep any draft made while storage was still loading; storage must not overwrite fresh writing.
      const merged = { ...saved, ...draftsRef.current };
      draftsRef.current = merged;
      setDrafts(merged);
      const current = useJournal.getState().entries.find((e) => e.day === today);
      const draft = merged[today];
      if (!draft || !draftDiffers(draft, current)) return;
      // Recover a saved draft only into fields the person has not already changed since opening the screen.
      setText((cur) => (cur === (current?.text ?? '') ? draft.text : cur));
      setMood((cur) => (cur === (current?.mood ?? null) ? draft.mood : cur));
    }).catch(() => undefined);
    return () => { alive = false; };
  }, [today]);

  /** Keeps the current page's unsaved words for its day and returns the updated draft map. */
  const stashDraft = (): Record<string, JournalDraft> => {
    const entry = useJournal.getState().entries.find((e) => e.day === day);
    const next = { ...draftsRef.current };
    if (text !== (entry?.text ?? '') || mood !== (entry?.mood ?? null)) next[day] = { text, mood };
    else delete next[day];
    persistDrafts(next);
    return next;
  };

  const open = (d: string) => {
    const next = stashDraft();
    const e = useJournal.getState().entries.find((x) => x.day === d);
    const draft = next[d];
    const useDraft = draftDiffers(draft, e);
    setDay(d);
    setText(useDraft && draft ? draft.text : (e?.text ?? ''));
    setMood(useDraft && draft ? draft.mood : (e?.mood ?? null));
    setMore(0); setNote('');
  };

  const savePage = () => {
    save(day, text, mood);
    const next = { ...draftsRef.current };
    delete next[day];
    persistDrafts(next);
    setUndo(null);
    setNote('Saved.');
  };

  const deletePage = () => {
    if (!page) return;
    const removed: JournalEntry = { ...page };
    remove(day);
    const next = { ...draftsRef.current };
    delete next[day];
    persistDrafts(next);
    setText(''); setMood(null); setUndo(removed); setNote('Deleted.');
  };

  const undoDelete = () => {
    if (!undo) return;
    save(undo.day, undo.text, undo.mood);
    if (undo.day === day) { setText(undo.text); setMood(undo.mood); }
    setUndo(null);
    setNote('Restored.');
  };

  const run = streak(entries, today);
  const review = async () => {
    setBusy(true); setNote('');
    try { const s = await summarizeWeek(entries, today); setSummary(s); if (!s) setNote('Write a page first: there is nothing from the last week to look back on.'); }
    catch (e) { setNote(`The AI could not write it: ${String((e as Error)?.message || e).slice(0, 120)}`); }
    setBusy(false);
  };
  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']}>
      <ScreenHeader title="Journal" />
      <SplitView testID="journal-panes" sideLast side={<>
        <Text style={{ color: colors.textSecondary, ...TYPOGRAPHY.meta }}>EARLIER PAGES</Text>
        {entries.length === 0 && <Text style={{ color: colors.textMuted, ...TYPOGRAPHY.bodySmall }}>Pages you save are listed here.</Text>}
        {entries.length > 1 && (
          <TextInput value={find} onChangeText={setFind} placeholder="Search your pages" placeholderTextColor={colors.textMuted} accessibilityLabel="Search journal pages" testID="journal-search"
            style={[styles.find, { color: colors.text, borderColor: colors.border }]} />
        )}
        {!!find && !earlier.length && <Text style={{ color: colors.textMuted, ...TYPOGRAPHY.bodySmall }}>No earlier page has those words.</Text>}
        {earlier.map((e) => (
          <TouchableOpacity key={e.day} onPress={() => open(e.day)} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]} accessibilityRole="button" testID={`journal-page-${e.day}`}>
            <Text style={{ color: colors.textSecondary, ...TYPOGRAPHY.meta }}>{e.day}{e.mood ? `  ·  ${MOODS.find((m) => m.value === e.mood)?.label.toUpperCase()}` : ''}</Text>
            {!!e.text && <Text numberOfLines={2} style={{ color: colors.text, ...TYPOGRAPHY.bodySmall }}>{e.text}</Text>}
          </TouchableOpacity>
        ))}
        {entries.length > 0 && <Button title="Save all pages to a file" variant="ghost" onPress={saveAll} testID="journal-export" />}
      </>}>
        <Text style={{ color: colors.textSecondary, ...TYPOGRAPHY.meta }} testID="journal-day">{day === today ? `TODAY, ${day}` : day}{run > 1 ? `  ·  ${run} DAYS IN A ROW` : ''}</Text>
        <View style={styles.row}>
          <Button title="Previous day" variant="outline" onPress={() => open(shiftDay(day, -1))} testID="journal-prev" />
          <Button title="Next day" variant="outline" onPress={() => open(shiftDay(day, 1))} disabled={day >= today} testID="journal-next" />
        </View>
        <TouchableOpacity onPress={() => setMore(more + 1)} accessibilityRole="button" accessibilityLabel="Another question" testID="journal-prompt">
          <Text style={{ color: colors.primary, ...TYPOGRAPHY.body }}>{promptFor(day, more)}</Text>
        </TouchableOpacity>
        <TextInput value={text} onChangeText={setText} multiline testID="journal-text" placeholder="Write here. It stays on this phone." placeholderTextColor={colors.textMuted}
          style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]} />
        {!!text.trim() && <Text style={{ color: colors.textMuted, ...TYPOGRAPHY.meta }} testID="journal-words">{wordCount(text)} {wordCount(text) === 1 ? 'word' : 'words'}</Text>}
        <View style={styles.moods}>
          {MOODS.map((m) => (
            <TouchableOpacity key={m.value} onPress={() => setMood(mood === m.value ? null : m.value)} accessibilityRole="radio" accessibilityState={{ selected: mood === m.value }} testID={`journal-mood-${m.value}`}
              style={[styles.mood, { borderColor: mood === m.value ? colors.primary : colors.border }]}>
              <Icon name={m.icon} size={18} color={mood === m.value ? colors.primary : colors.textSecondary} />
              <Text style={{ color: mood === m.value ? colors.primary : colors.textSecondary, ...TYPOGRAPHY.meta }}>{m.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <View style={styles.row}>
          <Button title="Save" onPress={savePage} disabled={!text.trim() && mood === null} testID="journal-save" />
          {!!page && <Button title="Delete" variant="outline" onPress={deletePage} testID="journal-delete" />}
          {!!undo && <Button title="Undo" variant="outline" onPress={undoDelete} testID="journal-undo" />}
          {day !== today && <Button title="Back to today" variant="outline" onPress={() => open(today)} testID="journal-today" />}
        </View>
        {!!note && <Text style={{ color: colors.textMuted, ...TYPOGRAPHY.bodySmall }} testID="journal-note">{note}</Text>}

        <Button title={busy ? 'Writing…' : 'Look back on the week'} variant="outline" onPress={() => { void review(); }} disabled={busy} testID="journal-review" />
        {!!summary && <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}><Text style={{ color: colors.text, ...TYPOGRAPHY.body }} testID="journal-summary">{summary}</Text></View>}

      </SplitView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  input: { ...TYPOGRAPHY.body, borderWidth: 1, borderRadius: SPACING.sm, padding: SPACING.md, minHeight: 160, textAlignVertical: 'top' },
  moods: { flexDirection: 'row', gap: SPACING.sm },
  mood: { flex: 1, borderWidth: 1, borderRadius: SPACING.sm, paddingVertical: SPACING.sm, alignItems: 'center', gap: 2 },
  row: { flexDirection: 'row', gap: SPACING.md, flexWrap: 'wrap' },
  card: { borderWidth: 1, borderRadius: SPACING.md, padding: SPACING.md, gap: SPACING.xs },
  find: { ...TYPOGRAPHY.bodySmall, borderWidth: 1, borderRadius: SPACING.sm, padding: SPACING.sm },
});

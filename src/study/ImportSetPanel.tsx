/** Bring a Quizlet set, a spreadsheet or your own quiz with its answers, check what was read, then add it to practice. */
import React, { useMemo, useState } from 'react';
import { Switch, Text, TextInput, View } from 'react-native';
import RNFS from 'react-native-fs';
import { pick, types } from '@react-native-documents/picker';
import { Button } from '../components/Button';
import { useTheme } from '../theme';
import { useThemedStyles } from '../theme/useThemedStyles';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { resolvePickedFileUri } from '../utils/resolvePickedFileUri';
import { addToPractice, type QuestionScope } from '../cpa/importQuestions';
import { asQuestions, readSet } from './importSets';

const MAX_BYTES = 2 * 1024 * 1024;

async function pickText(): Promise<string | null> {
  let picked;
  try { picked = await pick({ mode: 'open', type: [types.allFiles] }); } catch { return null; }
  const file = picked?.[0];
  if (!file) return null;
  const local = (await resolvePickedFileUri(file.uri, file.name || 'set.txt')).replace(/^file:\/\//, '');
  if (Number((await RNFS.stat(local)).size) > MAX_BYTES) throw new Error('That file is over 2 MB. Split it and add it in parts.');
  return RNFS.readFile(local, 'utf8');
}

export const ImportSetPanel: React.FC<{ scope: QuestionScope; topics: string[] }> = ({ scope, topics }) => {
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  const [text, setText] = useState('');
  const [swap, setSwap] = useState(false);
  const [choices, setChoices] = useState(true);
  const [note, setNote] = useState('');
  const set = useMemo(() => readSet(text), [text]);
  const terms = set.kind === 'cards';

  const open = () => { pickText().then((t) => { if (t !== null) { setText(t); setNote(''); } }).catch((e: Error) => setNote(e.message)); };
  const add = () => {
    const items = terms ? asQuestions(set.items, { swap, choices }) : set.items;
    const r = addToPractice(items, { ...(typeof scope === 'string' ? { projectId: scope } : scope), exact: true }, topics);
    setNote(`${r.added} added${r.repeats ? `, ${r.repeats} already there` : ''}. Use practice, a mock exam or flashcards below.`);
    setText('');
  };
  const toggle = (row: { label: string; value: boolean; set: (v: boolean) => void; id: string }) => (
    <View style={styles.row}>
      <Switch value={row.value} onValueChange={row.set} accessibilityLabel={row.label} testID={row.id} />
      <Text style={styles.text}>{row.label}</Text>
    </View>
  );

  return (
    <View style={styles.box} testID="import-set">
      <Text style={styles.title}>Import a Quizlet set, quiz or exam</Text>
      <Text style={styles.meta}>In Quizlet, open the set, choose Export and copy the text. For your own test, number the questions and add "Answer: B" under each, or an answer key at the end. CSV works too. Read on this device, no model needed.</Text>
      <TextInput value={text} onChangeText={(t) => { setText(t); setNote(''); }} multiline placeholder={'term<tab>definition\nor\n1. Question?\nA) one\nB) two\nAnswer: B'} placeholderTextColor={colors.textMuted} accessibilityLabel="Set or exam text" style={styles.input} testID="import-set-text" />
      <Button title="Choose a file" size="small" variant="outline" onPress={open} testID="import-set-file" />
      {set.items.length ? (
        <>
          <Text style={styles.text} testID="import-set-read">{`Read ${set.items.length} ${terms ? 'terms' : 'questions'}.`}</Text>
          {set.items.slice(0, 3).map((i) => <Text key={i.question} style={styles.meta}>{`${i.question} -> ${i.answer}`}</Text>)}
          {terms ? toggle({ label: 'Multiple choice from the set (4 terms or more)', value: choices, set: setChoices, id: 'import-set-choices' }) : null}
          {terms ? toggle({ label: 'Ask for the term, not the definition', value: swap, set: setSwap, id: 'import-set-swap' }) : null}
          <Button title="Add to practice" size="small" onPress={add} testID="import-set-add" />
        </>
      ) : null}
      {set.skipped.slice(0, 6).map((s) => <Text key={s} style={styles.warn}>{s}</Text>)}
      {set.skipped.length > 6 ? <Text style={styles.warn}>{`And ${set.skipped.length - 6} more left out.`}</Text> : null}
      {note ? <Text style={styles.text} testID="import-set-note">{note}</Text> : null}
    </View>
  );
};

const createStyles = (colors: ThemeColors) => ({
  box: { gap: SPACING.sm, padding: SPACING.md, borderWidth: 1, borderColor: colors.border, borderRadius: 8, backgroundColor: colors.surface, marginTop: SPACING.sm },
  row: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.sm },
  title: { ...TYPOGRAPHY.label, color: colors.textMuted },
  input: { ...TYPOGRAPHY.body, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: SPACING.sm, minHeight: 120, maxHeight: 260, textAlignVertical: 'top' as const },
  text: { ...TYPOGRAPHY.bodySmall, color: colors.text, flexShrink: 1 },
  meta: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
  warn: { ...TYPOGRAPHY.meta, color: colors.error },
});

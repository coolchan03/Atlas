/** Flashcards from every question here, in order or shuffled, either side first, and the set as a list to share. */
import React, { useState } from 'react';
import { Clipboard, Text, View } from 'react-native';
import { Button } from '../components/Button';
import { useThemedStyles } from '../theme/useThemedStyles';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import type { Exercise } from './exercises';

export function shuffled<T>(list: T[], random: () => number = Math.random): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

/** The right answer as text, for a list another app can read. */
function answerOf(e: Exercise): string {
  switch (e.kind) {
    case 'mcq': return e.choices[e.answer] ?? '';
    case 'truefalse': return e.answer ? 'True' : 'False';
    case 'calc': return String(e.answer);
    case 'fill': return e.answers[0] ?? '';
    case 'short': return e.keyTerms.join('; ');
    case 'order': return e.items.join(' > ');
    case 'match': return e.pairs.map((p) => p.join(' = ')).join('; ');
    default: return '';
  }
}

const oneLine = (s: string) => s.replace(/[\t\n\r]+/g, ' ').trim();

export const StudyCardsBar: React.FC<{ questions: Exercise[]; onStudy: (cards: Exercise[], answerFirst: boolean) => void }> = ({ questions, onStudy }) => {
  const styles = useThemedStyles(createStyles);
  const [note, setNote] = useState('');
  if (!questions.length) return null;
  const copy = () => {
    const lines = questions.map((q) => [oneLine(q.prompt), oneLine(answerOf(q))]).filter(([, a]) => a).map((pair) => pair.join('\t'));
    Clipboard.setString(lines.join('\n'));
    setNote(`${lines.length} copied. Paste into Quizlet's Import box or a spreadsheet.`);
  };
  return (
    <View style={styles.box}>
      <Text style={styles.title}>{`Flashcards from all ${questions.length}`}</Text>
      <View style={styles.row}>
        <Button title="In order" size="small" variant="outline" onPress={() => onStudy(questions, false)} testID="cards-all" />
        <Button title="Shuffled" size="small" variant="outline" onPress={() => onStudy(shuffled(questions), false)} testID="cards-shuffled" />
        <Button title="Answer side first" size="small" variant="outline" onPress={() => onStudy(shuffled(questions), true)} testID="cards-reverse" />
        <Button title="Copy as a list" size="small" variant="ghost" onPress={copy} testID="cards-copy" />
      </View>
      {note ? <Text style={styles.meta} testID="cards-note">{note}</Text> : null}
    </View>
  );
};

const createStyles = (colors: ThemeColors) => ({
  box: { gap: SPACING.xs, marginTop: SPACING.sm },
  row: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.xs },
  title: { ...TYPOGRAPHY.label, color: colors.textMuted },
  meta: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
});

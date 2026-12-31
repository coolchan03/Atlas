import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRoute, type RouteProp } from '@react-navigation/native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ScreenHeader } from '../components/ScreenHeader';
import { Button } from '../components/Button';
import type { RootStackParamList } from '../navigation/types';
import { useVacation, packKey } from './store';
import { checkPicture, matchDone, pictureRound, startMatch, tapTile, type MatchSide, type MatchState, type Shuffle, shuffleRandom } from './game';
import type { VacationWord } from './words';

/** Pairs per round of the matching game. */
const ROUND = 6;
// One shared empty list: a selector that returns a new [] on every read makes React render forever.
const NO_WORDS: never[] = [];

/** The trip games for one language: match each word to its picture, or type the word for a picture. Both are built from the saved list. */
export const VacationGameScreen: React.FC = () => {
  const { colors } = useTheme();
  const { params } = useRoute<RouteProp<RootStackParamList, 'VacationGame'>>();
  const words = useVacation((s) => (params?.language ? s.packs[packKey(params.language)]?.words : undefined) ?? NO_WORDS);
  if (!params?.language) return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']}>
      <ScreenHeader title="Vacation game" />
      <Text style={[styles.text, styles.body, { color: colors.textSecondary }]} testID="vacation-empty">Choose a game from Vacation basics.</Text>
    </SafeAreaView>
  );
  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']}>
      <ScreenHeader title={`${params.language}: ${params.mode === 'match' ? 'match the words' : 'type the word'}`} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
        {words.length === 0
          ? <Text style={[styles.text, { color: colors.textSecondary }]} testID="vacation-empty">There are no words for {params.language} yet. Add it to the overnight plan to write them.</Text>
          : params.mode === 'match' ? <MatchGame words={words} /> : <PictureGame words={words} />}
      </ScrollView>
    </SafeAreaView>
  );
};

function MatchGame({ words, shuffle = shuffleRandom }: { words: VacationWord[]; shuffle?: Shuffle }) {
  const { colors } = useTheme();
  const [round, setRound] = useState<MatchState>(() => startMatch(words, ROUND, shuffle));
  const tap = (side: MatchSide, id: number) => setRound((s) => tapTile(s, side, id));
  const status = matchDone(round)
    ? `All ${round.emojis.length} matched${round.wrong ? ', with '.concat(String(round.wrong), ' wrong') : ''}.`
    : round.last === 'wrong' ? 'Not a pair. Try again.' : `Matched ${round.matched.length} of ${round.emojis.length}.`;
  const tile = (side: MatchSide, id: number, label: string) => {
    const done = round.matched.includes(id);
    const picked = round.picked?.side === side && round.picked.id === id;
    return (
      <TouchableOpacity key={`${side}-${id}`} disabled={done} onPress={() => tap(side, id)} accessibilityRole="button" accessibilityLabel={label}
        testID={`match-${side}-${id}`} style={[styles.tile, { borderColor: picked ? colors.primary : colors.border, backgroundColor: done ? colors.surface : colors.background }, done && styles.tileDone]}>
        <Text style={[side === 'emoji' ? styles.emoji : styles.text, { color: colors.text }]}>{label}</Text>
      </TouchableOpacity>
    );
  };
  return (
    <View style={styles.stack}>
      <Text style={[styles.text, { color: colors.textSecondary }]} testID="match-status">{status}</Text>
      <View style={styles.columns}>
        <View style={styles.column}>{round.emojis.map((t) => tile('emoji', t.id, t.label))}</View>
        <View style={styles.column}>{round.words.map((t) => tile('word', t.id, t.label))}</View>
      </View>
      {matchDone(round) && <Button title="New round" onPress={() => setRound(startMatch(words, ROUND, shuffle))} testID="match-again" />}
    </View>
  );
}

function PictureGame({ words, shuffle = shuffleRandom }: { words: VacationWord[]; shuffle?: Shuffle }) {
  const { colors } = useTheme();
  const [word, setWord] = useState<VacationWord>(() => pictureRound(words, shuffle));
  const [typed, setTyped] = useState('');
  const [result, setResult] = useState<ReturnType<typeof checkPicture> | null>(null);
  const check = () => { if (typed.trim()) setResult(checkPicture(word, typed)); };
  const next = () => { setWord(pictureRound(words, shuffle)); setTyped(''); setResult(null); };
  return (
    <View style={styles.stack}>
      <Text style={styles.emojiLarge} testID="picture-emoji" accessibilityLabel="Picture">{word.emoji}</Text>
      <TextInput value={typed} onChangeText={setTyped} editable={!result} onSubmitEditing={check} placeholder="Type the word" placeholderTextColor={colors.textMuted}
        autoCapitalize="none" autoCorrect={false} testID="picture-answer" style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
      {!result && <Button title="Check" onPress={check} disabled={!typed.trim()} testID="picture-check" />}
      {result && (
        <Text style={[styles.text, { color: result.right ? colors.primary : colors.error }]} testID="picture-result">
          {result.right ? 'Right.' : `Not quite. The word is ${result.answer}.`}
        </Text>
      )}
      {result && <Button title="Next picture" onPress={next} testID="picture-next" />}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  body: { padding: SPACING.md, gap: SPACING.md },
  stack: { gap: SPACING.md },
  text: { ...TYPOGRAPHY.bodySmall },
  emoji: { ...TYPOGRAPHY.display },
  emojiLarge: { ...TYPOGRAPHY.display, textAlign: 'center', paddingVertical: SPACING.lg },
  columns: { flexDirection: 'row', gap: SPACING.sm },
  column: { flex: 1, gap: SPACING.sm },
  tileDone: { opacity: 0.4 },
  tile: { borderWidth: 1, borderRadius: 8, padding: SPACING.sm, alignItems: 'center', justifyContent: 'center', minHeight: 56 },
  input: { borderWidth: 1, borderRadius: 6, paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs, ...TYPOGRAPHY.bodySmall },
});

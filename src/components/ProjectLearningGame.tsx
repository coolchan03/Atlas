import React, { useContext, useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import type { StudyResult, Source } from '../study/engine';
import { matchWordSearch, normalizeLearningWord } from '../study/learningGames';
import { GameFinishContext } from './games/kit';
import { HUE, ON_COLOR } from '../design/hues';
import { FONT_SIZE, SPACING } from '../constants';
import { SIZES } from '../design/tokens';

const OPACITY_0_5 = 0.5;
const OPACITY_1 = 1;
const COLOR_FFF = ON_COLOR;
const BORDERWIDTH_0_5 = 0.5;
const BORDERWIDTH_0 = 0;
const BACKGROUNDCOLOR_22C55E44 = HUE.green500Soft;
const uiStyles = StyleSheet.create({
  sourceList: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 6 },
  sourceLink: { fontSize: FONT_SIZE.small },
  sourceTap: { minHeight: SIZES.touchTarget, justifyContent: 'center' },
  banner: { marginVertical: SPACING.sm },
  actionButton: { padding: 11, borderRadius: 8, marginVertical: 6, minHeight: SIZES.touchTarget, justifyContent: 'center' },
  actionButtonText: { color: COLOR_FFF, textAlign: 'center', fontWeight: '400' },
  boardRows: { flexDirection: 'row', flexWrap: 'wrap', alignSelf: 'center' },
  boardCell: { justifyContent: 'center', alignItems: 'center' },
  plainText: { fontWeight: '400' },
  cellNumber: { position: 'absolute', top: 0, left: 1, fontSize: FONT_SIZE.micro },
  clueRow: { padding: 10, marginVertical: 3, borderRadius: 7 },
  entryWrap: { marginTop: SPACING.md },
  entryInput: { borderRadius: 8, padding: SPACING.md },
  wordCell: { alignItems: 'center', justifyContent: 'center', borderRadius: 2 },
  wordRow: { paddingVertical: 5 },
  inlineRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  shrink: { flexShrink: 1 },
  scoreLine: { marginBottom: SPACING.md },
  clueHeading: { fontSize: FONT_SIZE.heading, fontWeight: '400', marginBottom: 10 },
  option: { padding: 13, marginVertical: 5, borderRadius: 9, borderWidth: 1, minHeight: SIZES.touchTarget, justifyContent: 'center' },
  completeText: { fontSize: FONT_SIZE.heading },
});


type Props = { activity: StudyResult; onOpenSource: (source: Source) => void };

/** How far a puzzle is: its size, and how many are right once it is finished (-1 while it is still being played). */
function puzzleProgress(activity: StudyResult, now: { solved: number; matchIndex: number; matchingScore: number }): { total: number; done: number } {
  if (activity.kind === 'match') { const total = Math.min(8, (activity.learningTerms || []).length); return { total, done: now.matchIndex >= total ? now.matchingScore : -1 }; }
  const total = (activity.kind === 'crossword' ? activity.crossword?.entries.length : activity.wordSearch?.entries.length) ?? 0;
  return { total, done: now.solved === total ? now.solved : -1 };
}

export function ProjectLearningGame({ activity, onOpenSource }: Props) {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const [solved, setSolved] = useState<number[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [entryText, setEntryText] = useState('');
  const [firstCell, setFirstCell] = useState<number | null>(null);
  const [notice, setNotice] = useState('');
  const [matchIndex, setMatchIndex] = useState(0);
  const [matchingScore, setMatchingScore] = useState(0);
  const [matchingPicked, setMatchingPicked] = useState<string | null>(null);
  const terms = activity.learningTerms || [];
  // Whoever shows the puzzle (a course square) is told when every clue is solved or every round is played.
  const report = useContext(GameFinishContext);
  const { total, done } = puzzleProgress(activity, { solved: solved.length, matchIndex, matchingScore });
  useEffect(() => { if (report && total > 0 && done >= 0) report(done, total); }, [report, total, done]);
  const sourceLinks = (nums: number[]) => (
    <View style={uiStyles.sourceList}>
      {nums.map(n => {
        const source = activity.sources.find(s => s.n === n);
        return source ? <TouchableOpacity key={n} onPress={() => onOpenSource(source)} accessibilityRole="button" accessibilityLabel={`Open source ${n}: ${source.doc}`} style={uiStyles.sourceTap}><Text style={[{ color: colors.primary }, uiStyles.sourceLink]}>[{n}] {source.doc.slice(0, 30)}</Text></TouchableOpacity> : null;
      })}
    </View>
  );
  const banner = (message: string) => <Text style={[{ color: colors.textSecondary }, uiStyles.banner]}>{message}</Text>;
  const button = (label: string, action: () => void, disabled = false) =>
    <TouchableOpacity onPress={action} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} style={[uiStyles.actionButton, { backgroundColor: colors.primary, opacity: disabled ? OPACITY_0_5 : OPACITY_1 }]}><Text style={uiStyles.actionButtonText}>{label}</Text></TouchableOpacity>;
  const crossword = activity.crossword;
  if (activity.kind === 'crossword' && crossword) {
    const cellSize = Math.min(22, Math.max(15, Math.floor((width - 42) / crossword.size)));
    const activeEntry = crossword.entries.find(e => e.id === selected);
    const shownLetters = Array(crossword.cells.length).fill('');
    solved.forEach(id => {
      const entry = crossword.entries.find(e => e.id === id);
      if (!entry) return;
      for (let k = 0; k < entry.answer.length; k++) {
        const row = entry.row + (entry.direction === 'down' ? k : 0);
        const col = entry.col + (entry.direction === 'across' ? k : 0);
        shownLetters[row * crossword.size + col] = entry.answer[k];
      }
    });
    return <View>
      {banner(activity.sources.length ? 'Select a clue, type the answer, then check it. Every answer comes from a source passage.' : 'Select a clue, type the answer, then check it.')}
      <View style={[uiStyles.boardRows, { width: cellSize * crossword.size }]}>
        {crossword.cells.map((char, i) => {
          const row = Math.floor(i / crossword.size), col = i % crossword.size;
          const highlighted = activeEntry && Array.from({ length: activeEntry.answer.length }, (_, k) =>
            (activeEntry.row + (activeEntry.direction === 'down' ? k : 0)) * crossword.size +
            activeEntry.col + (activeEntry.direction === 'across' ? k : 0)).includes(i);
          return <View key={i} style={[{ width: cellSize, height: cellSize, borderWidth: char ? BORDERWIDTH_0_5 : BORDERWIDTH_0, borderColor: colors.textMuted, backgroundColor: !char ? colors.background : highlighted ? `${colors.primary}44` : colors.surface }, uiStyles.boardCell]}>
            {!!char && <Text style={[{ color: colors.text }, uiStyles.plainText, { fontSize: Math.max(10, cellSize - 6) }]}>{shownLetters[i]}</Text>}
            {!!char && !shownLetters[i] && crossword.entries.some(e => e.row === row && e.col === col) && <Text style={[uiStyles.cellNumber, { color: colors.textMuted }]}>{crossword.entries.find(e => e.row === row && e.col === col)?.number}</Text>}
          </View>;
        })}
      </View>
      {banner(solved.length === crossword.entries.length ? 'All clues solved.' : `Solved ${solved.length} of ${crossword.entries.length} clues`)}
      {crossword.entries.map(entry => <TouchableOpacity key={entry.id} onPress={() => { setSelected(entry.id); setEntryText(''); setNotice(''); }} accessibilityRole="button" accessibilityLabel={`${entry.number} ${entry.direction === 'across' ? 'Across' : 'Down'}: ${entry.clue}, ${entry.answer.length} letters`} accessibilityState={{ selected: selected === entry.id }} style={[uiStyles.clueRow, { backgroundColor: selected === entry.id ? `${colors.primary}22` : colors.surface }]}>
        <View style={uiStyles.inlineRow}>
          <Text style={[{ color: colors.text }, uiStyles.plainText, uiStyles.shrink]}>{entry.number} {entry.direction === 'across' ? 'Across' : 'Down'} · {entry.clue} ({entry.answer.length})</Text>
          {solved.includes(entry.id) && <Icon name="check-circle" size={14} color={colors.primary} testID={`crossword-solved-${entry.id}`} />}
        </View>
        {sourceLinks(entry.src)}
      </TouchableOpacity>)}
      {activeEntry && !solved.includes(activeEntry.id) && <View style={uiStyles.entryWrap}>
        <TextInput value={entryText} onChangeText={setEntryText} autoCapitalize="characters" autoCorrect={false} maxLength={activeEntry.answer.length} placeholder="Type your answer" placeholderTextColor={colors.textMuted} accessibilityLabel={`Answer for ${activeEntry.number} ${activeEntry.direction === 'across' ? 'Across' : 'Down'}: ${activeEntry.clue}`} style={[{ color: colors.text, backgroundColor: colors.surface }, uiStyles.entryInput]} />
        {button('Check answer', () => {
          if (normalizeLearningWord(entryText) === activeEntry.answer) { setSolved(ids => [...ids, activeEntry.id]); setSelected(null); setEntryText(''); setNotice('Correct.'); }
          else setNotice('Not quite. Try again.');
        })}
      </View>}
      {!!notice && banner(notice)}
    </View>;
  }
  const wordSearch = activity.wordSearch;
  if (activity.kind === 'wordsearch' && wordSearch) {
    const cellSize = Math.min(24, Math.max(17, Math.floor((width - 40) / wordSearch.size)));
    const foundIndices = new Set<number>();
    solved.forEach(id => {
      const entry = wordSearch.entries.find(e => e.id === id);
      if (!entry) return;
      for (let k = 0; k < entry.answer.length; k++) foundIndices.add((entry.row + entry.dr * k) * wordSearch.size + entry.col + entry.dc * k);
    });
    const tap = (index: number) => {
      if (firstCell === null) { setFirstCell(index); setNotice('Now tap the last letter of the word.'); return; }
      const matching = wordSearch.entries.find(e => !solved.includes(e.id) && matchWordSearch(e, { first: firstCell, last: index }, wordSearch.size));
      if (matching) { setSolved(ids => [...ids, matching.id]); setNotice(`Found ${matching.answer}!`); }
      else setNotice('No matching word along those cells. Try again.');
      setFirstCell(null);
    };
    return <View>
      {banner(`${activity.sources.length ? 'Find words from the project passages.' : 'Find the hidden words.'} Tap a word’s first letter, then its last letter; either direction works.`)}
      <View style={[uiStyles.boardRows, { width: cellSize * wordSearch.size }]}>
        {wordSearch.cells.map((char, index) => {
          const row = Math.floor(index / wordSearch.size) + 1;
          const col = (index % wordSearch.size) + 1;
          const found = foundIndices.has(index);
          return <TouchableOpacity key={index} onPress={() => tap(index)} accessibilityRole="button" accessibilityLabel={`Letter ${char}, row ${row}, column ${col}${found ? ', found' : ''}`} accessibilityState={{ selected: firstCell === index }} style={[{ width: cellSize, height: cellSize }, uiStyles.wordCell, { backgroundColor: found ? BACKGROUNDCOLOR_22C55E44 : firstCell === index ? `${colors.primary}55` : colors.surface }]}>
            <Text style={[{ color: colors.text, fontSize: Math.max(11, cellSize - 7) }, uiStyles.plainText]}>{char}</Text>
          </TouchableOpacity>;
        })}
      </View>
      {banner(notice || (`Found ${solved.length} of ${wordSearch.entries.length} words`))}
      {wordSearch.entries.map(entry => <View key={entry.id} style={uiStyles.wordRow}>
        <View style={uiStyles.inlineRow}>
          <Icon name={solved.includes(entry.id) ? 'check-circle' : 'circle'} size={13} color={solved.includes(entry.id) ? colors.primary : colors.textMuted} />
          <Text style={[{ color: colors.text }, uiStyles.shrink]}>{entry.clue} ({entry.answer.length} letters)</Text>
        </View>
        {solved.includes(entry.id) && <Text style={[{ color: colors.primary }, uiStyles.plainText]}>{entry.answer}</Text>}
        {sourceLinks(entry.src)}
      </View>)}
    </View>;
  }
  if (activity.kind === 'match') {
    const termsWithOptions = terms.slice(0, 8);
    const current = termsWithOptions[matchIndex];
    return <View>
      {banner('Match each clue to the corresponding term from this project’s documents.')}
      <Text style={[{ color: colors.text }, uiStyles.scoreLine]}>Correct: {matchingScore} / {termsWithOptions.length} · Round {Math.min(matchIndex + 1, termsWithOptions.length)}</Text>
      {current ? <View>
        <Text style={[{ color: colors.text }, uiStyles.clueHeading]}>{current.clue}</Text>
        {sourceLinks(current.src)}
        {termsWithOptions.map((candidate, i) => <TouchableOpacity key={i} disabled={matchingPicked !== null} accessibilityRole="button" accessibilityLabel={candidate.answer} accessibilityState={{ disabled: matchingPicked !== null, selected: matchingPicked === candidate.answer }} onPress={() => {
          setMatchingPicked(candidate.answer);
          if (candidate.answer === current.answer) setMatchingScore(score => score + 1);
        }} style={[uiStyles.option, { borderColor: colors.border }, { backgroundColor: matchingPicked === candidate.answer ? `${colors.primary}33` : colors.surface }]}>
          <Text style={{ color: colors.text }}>{candidate.answer}</Text>
        </TouchableOpacity>)}
        {matchingPicked !== null && <View>
          {banner(matchingPicked === current.answer ? 'Correct.' : `Correct answer: ${current.answer}`)}
          {button('Next clue', () => { setMatchIndex(index => index + 1); setMatchingPicked(null); })}
        </View>}
      </View> : <Text style={[{ color: colors.text }, uiStyles.completeText]}>Complete! Score: {matchingScore} / {termsWithOptions.length}</Text>}
    </View>;
  }
  return banner('This learning activity is not available.');
}

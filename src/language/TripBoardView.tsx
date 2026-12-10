import React, { useState } from 'react';
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { useTheme, useThemedStyles } from '../theme';
import { Board } from './Board';
import { CultureNotes } from './CultureNotes';
import { tripBoardFor, sectionIndexOf, tripKey, TRIP_LEVELS, type TripLevel } from './tripBoard';
import { cultureNotesFor } from './tripCulture';
import { buildTripQuiz, type TripPlan, type QuizQuestion } from './tripPlanner';
import { useTripStore, type SavedTrip } from './tripStore';
import { createStyles } from './TripBoardView.styles';
import type { Space } from './board';

/** The check passes at this share of right answers. */
const CHECK_PASS = 0.7;
type Screen = { kind: 'board' } | { kind: 'intro' } | { kind: 'section'; index: number } | { kind: 'check' };

/**
 * The vacation board that replaces the regular course while a trip is active: first the person says how much they know,
 * then the board, with a culture and language introduction, one square per phrase section, and a trip check.
 * The board layout, levels and keys are in tripBoard.ts; this view only shows them and records progress.
 */
export const TripBoardView: React.FC<{ trip: SavedTrip; plan: TripPlan; onLeave: () => void }> = ({ trip, plan, onLeave }) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const setLevel = useTripStore((s) => s.setLevel);
  const markDone = useTripStore((s) => s.markDone);
  const done = useTripStore((s) => s.done);
  const [screen, setScreen] = useState<Screen>({ kind: 'board' });
  const [check, setCheck] = useState<{ quiz: QuizQuestion[]; idx: number; picked: string | null; score: number; result: 'pass' | 'fail' | null } | null>(null);

  const isDone = (key: string) => done.includes(key);
  const level: TripLevel | undefined = trip.level;

  if (!level) {
    return (
      <ScrollView contentContainerStyle={styles.scroll} testID="trip-level-question">
        <Text style={styles.heading}>How much do you know?</Text>
        <Text style={styles.intro}>This sets which squares the board gives you. You can change it later.</Text>
        {TRIP_LEVELS.map((l) => (
          <TouchableOpacity key={l.id} onPress={() => setLevel(trip.id, l.id)} style={styles.option} accessibilityLabel={l.label}>
            <Text style={styles.optionLabel}>{l.label}</Text>
            <Text style={styles.optionDetail}>{l.detail}</Text>
          </TouchableOpacity>
        ))}
        <TouchableOpacity onPress={onLeave} style={styles.ghost}><Text style={styles.ghostText}>Back to the course</Text></TouchableOpacity>
      </ScrollView>
    );
  }

  const spaces = tripBoardFor(trip.id, plan, level);
  const isOpen = (i: number) => i === 0 || isDone(spaces[i - 1].key);
  const firstOpen = spaces.findIndex((_, i) => !isDone(spaces[i].key) && isOpen(i));
  const current = firstOpen >= 0 ? firstOpen : spaces.length - 1;

  const startCheck = () => {
    const quiz = buildTripQuiz(plan.sections.flatMap((s) => s.items));
    setCheck({ quiz, idx: 0, picked: null, score: 0, result: null });
    setScreen({ kind: 'check' });
  };

  const press = (s: Space) => {
    if (s.kind === 'intro') setScreen({ kind: 'intro' });
    else if (s.kind === 'checkpoint') startCheck();
    else {
      const index = sectionIndexOf(s.key);
      if (index !== null) setScreen({ kind: 'section', index });
    }
  };

  const pick = (option: string) => {
    if (!check || check.picked !== null) return;
    const right = option === check.quiz[check.idx].answer;
    setCheck({ ...check, picked: option, score: check.score + (right ? 1 : 0) });
  };

  const advance = () => {
    if (!check || check.picked === null) return;
    if (check.idx + 1 < check.quiz.length) {
      setCheck({ ...check, idx: check.idx + 1, picked: null });
      return;
    }
    const passed = check.score / check.quiz.length >= CHECK_PASS;
    if (passed) markDone(tripKey(trip.id, 'check'));
    setCheck({ ...check, result: passed ? 'pass' : 'fail' });
  };

  const back = (
    <TouchableOpacity onPress={() => setScreen({ kind: 'board' })} style={styles.ghost}>
      <Text style={styles.ghostText}>Back to the board</Text>
    </TouchableOpacity>
  );

  if (screen.kind === 'intro') {
    const notes = cultureNotesFor(plan.language, { city: trip.city, season: plan.season, mode: trip.mode });
    return (
      <ScrollView contentContainerStyle={styles.scroll} testID="trip-intro">
        <Text style={styles.heading}>Culture and language</Text>
        <CultureNotes notes={notes} />
        <TouchableOpacity onPress={() => { markDone(tripKey(trip.id, 'intro')); setScreen({ kind: 'board' }); }} style={styles.button}>
          <Text style={styles.buttonText}>I have read this</Text>
        </TouchableOpacity>
        {back}
      </ScrollView>
    );
  }

  if (screen.kind === 'section') {
    const section = plan.sections[screen.index];
    const key = tripKey(trip.id, `section-${screen.index}`);
    return (
      <ScrollView contentContainerStyle={styles.scroll} testID="trip-section">
        <Text style={styles.heading}>{section.title}</Text>
        {section.items.map((p) => (
          <View key={p.key} style={styles.phrase}>
            <Text style={styles.en}>{p.en}</Text>
            <Text style={styles.text}>{p.text}</Text>
            {p.hint ? <Text style={styles.hint}>{p.hint}</Text> : null}
          </View>
        ))}
        <TouchableOpacity onPress={() => { markDone(key); setScreen({ kind: 'board' }); }} style={styles.button}>
          <Text style={styles.buttonText}>Done with this section</Text>
        </TouchableOpacity>
        {back}
      </ScrollView>
    );
  }

  if (screen.kind === 'check' && check) {
    if (check.result) {
      return (
        <ScrollView contentContainerStyle={styles.scroll} testID="trip-check-result">
          <Text style={styles.result}>Score {check.score} of {check.quiz.length}</Text>
          <Text style={styles.intro}>{check.result === 'pass' ? 'Trip check passed.' : 'Not yet. Practise the sections and try again.'}</Text>
          {back}
        </ScrollView>
      );
    }
    const q = check.quiz[check.idx];
    const isLast = check.idx + 1 >= check.quiz.length;
    return (
      <ScrollView contentContainerStyle={styles.scroll} testID="trip-check">
        <Text style={styles.heading}>{q.prompt}</Text>
        {q.options.map((o) => {
          const picked = check.picked !== null;
          const isRight = picked && o === q.answer;
          const isWrong = picked && check.picked === o && o !== q.answer;
          return (
            <TouchableOpacity key={o} onPress={() => pick(o)} style={styles.option} accessibilityLabel={o}>
              <Text style={[styles.optionLabel, isWrong ? { color: colors.error } : null, isRight ? { color: colors.success } : null]}>{o}</Text>
            </TouchableOpacity>
          );
        })}
        {check.picked !== null ? (
          <TouchableOpacity onPress={advance} style={styles.button}>
            <Text style={styles.buttonText}>{isLast ? 'See my score' : 'Next question'}</Text>
          </TouchableOpacity>
        ) : null}
        {back}
      </ScrollView>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.scroll} testID="trip-board">
      <Text style={styles.heading}>Trip to {trip.city || trip.country}</Text>
      <Board spaces={spaces} isDone={isDone} isOpen={isOpen} current={current} onPress={press} />
      <TouchableOpacity onPress={() => setLevel(trip.id, undefined)} style={styles.ghost}>
        <Text style={styles.ghostText}>Change how much I know</Text>
      </TouchableOpacity>
      <TouchableOpacity onPress={onLeave} style={styles.ghost}><Text style={styles.ghostText}>Back to the course</Text></TouchableOpacity>
    </ScrollView>
  );
};

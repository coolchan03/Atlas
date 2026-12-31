import React, { useState } from 'react';
import { ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme, useThemedStyles } from '../theme';
import { Choice } from '../components/games/kit';
import { PHRASE_LANGUAGES } from '../phrases/data';
import { speakVaried } from './voices';
import { planTrip, buildTripQuiz, TRAVEL_MODES, type QuizQuestion } from './tripPlanner';
import { useTripStore, type SavedTrip } from './tripStore';
import { createStyles } from './VacationBasicsScreen.styles';
import { CultureNotes } from './CultureNotes';
import { cultureNotesFor } from './tripCulture';

const nameOf = (code: string) => PHRASE_LANGUAGES.find((l) => l.code === code)?.name ?? code;

/** One saved trip: the generated phrases, the notes and questions, and a practice quiz. */
export const TripPlanView: React.FC<{ trip: SavedTrip; onBack: () => void }> = ({ trip, onBack }) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const addNote = useTripStore((s) => s.addNote);
  const removeTrip = useTripStore((s) => s.removeTrip);
  const [note, setNote] = useState('');
  const [quiz, setQuiz] = useState<QuizQuestion[] | null>(null);
  const [idx, setIdx] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [score, setScore] = useState(0);
  const result = planTrip(trip);
  const modeLabel = TRAVEL_MODES.find((m) => m.id === trip.mode)?.label ?? trip.mode;

  if (!result.ok) {
    return (
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scroll}>
        <Text style={styles.intro}>{result.error}</Text>
        <TouchableOpacity onPress={onBack} style={styles.primaryButton}><Text style={styles.primaryButtonText}>Back</Text></TouchableOpacity>
      </ScrollView>
    );
  }
  const plan = result.plan;
  const items = plan.sections.flatMap((s) => s.items);

  const startQuiz = () => { setQuiz(buildTripQuiz(items)); setIdx(0); setPicked(null); setScore(0); };
  const choose = (option: string) => {
    if (picked || !quiz) return;
    setPicked(option);
    if (option === quiz[idx].answer) setScore((s) => s + 1);
  };
  const saveNote = () => { addNote(trip.id, note); setNote(''); };

  if (quiz) {
    const done = idx >= quiz.length;
    const q = quiz[Math.min(idx, quiz.length - 1)];
    return (
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scroll}>
        {done ? (
          <>
            <Text style={styles.result} testID="trip-score">Score {score} of {quiz.length}</Text>
            <TouchableOpacity onPress={() => setQuiz(null)} style={styles.primaryButton}><Text style={styles.primaryButtonText}>Back to the trip</Text></TouchableOpacity>
          </>
        ) : (
          <>
            <Text style={styles.progress}>{idx + 1} of {quiz.length}</Text>
            <Text style={styles.prompt} testID="trip-prompt">How do you say "{q.prompt}" in {nameOf(plan.language)}?</Text>
            {q.options.map((o) => (
              <Choice key={o} label={o} disabled={!!picked} onPress={() => choose(o)}
                state={picked ? (o === q.answer ? 'right' : o === picked ? 'wrong' : null) : null} />
            ))}
            {!!picked && (
              <TouchableOpacity onPress={() => { setPicked(null); setIdx((i) => i + 1); }} style={styles.primaryButton} accessibilityLabel="Next question">
                <Text style={styles.primaryButtonText}>Next</Text>
              </TouchableOpacity>
            )}
          </>
        )}
      </ScrollView>
    );
  }

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scroll} testID="trip-plan">
      <Text style={styles.tripTitle}>{trip.city}, {trip.country}</Text>
      <Text style={styles.intro}>
        {nameOf(plan.language)} · {modeLabel} · starts {trip.startDate} · {plan.season}
      </Text>
      {plan.sections.map((s) => (
        <View key={s.title} style={styles.section}>
          <Text style={styles.sectionTitle}>{s.title}</Text>
          {!plan.phrasesChecked && <Text style={styles.hint} testID="trip-needs-check">Needs a native check</Text>}
          {s.items.map((p) => (
            <View key={p.key} style={styles.row} testID={`trip-phrase-${p.key}`}>
              <View style={styles.rowMain}>
                <Text style={styles.en}>{p.en}</Text>
                <Text style={styles.text}>{p.text}</Text>
                <Text style={styles.hint}>{p.hint}</Text>
              </View>
              <TouchableOpacity onPress={() => speakVaried(p.text, plan.language, 'trip')} accessibilityLabel={`Play ${p.text}`} style={styles.speaker}>
                <Icon name="volume-2" size={22} color={colors.primary} />
              </TouchableOpacity>
            </View>
          ))}
        </View>
      ))}

      <CultureNotes testID="trip-culture" notes={cultureNotesFor(plan.language, { city: trip.city, season: plan.season, mode: trip.mode })} />

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Questions and notes</Text>
        {!!trip.concerns && <Text style={styles.intro}>Your question: {trip.concerns}</Text>}
        {trip.notes.map((n, i) => <Text key={i} style={styles.text}>{n}</Text>)}
        <TextInput value={note} onChangeText={setNote} placeholder="Add a question or note" placeholderTextColor={colors.textMuted}
          onSubmitEditing={saveNote} style={styles.input} accessibilityLabel="Trip note" />
        <TouchableOpacity onPress={saveNote} style={styles.primaryButton} accessibilityLabel="Save note">
          <Text style={styles.primaryButtonText}>Save note</Text>
        </TouchableOpacity>
      </View>

      <TouchableOpacity onPress={startQuiz} style={styles.primaryButton} testID="trip-practice">
        <Text style={styles.primaryButtonText}>Practice quiz</Text>
      </TouchableOpacity>
      <TouchableOpacity onPress={() => { removeTrip(trip.id); onBack(); }} style={styles.primaryButton} accessibilityLabel="Delete trip">
        <Text style={styles.primaryButtonText}>Delete trip</Text>
      </TouchableOpacity>
      <TouchableOpacity onPress={onBack} style={styles.primaryButton}><Text style={styles.primaryButtonText}>Back to trips</Text></TouchableOpacity>
    </ScrollView>
  );
};

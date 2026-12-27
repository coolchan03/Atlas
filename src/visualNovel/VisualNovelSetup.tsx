/** Story lesson setup: guide, subject and lesson, source note, difficulty, length, tone and progress. */
import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { CHARACTERS, DIFFICULTIES, DIFFICULTY_INFO, SESSION_LENGTHS, allLessons, characterById, lessonById, subjectsWith } from './catalog';
import { useVisualNovelStore } from './store';
import { VisualNovelChoice } from './VisualNovelChoice';
import { VisualNovelPortrait } from './VisualNovelPortrait';
import { VisualNovelMaterials } from './VisualNovelMaterials';
import type { CharacterSubjectProgress, CharacterId, VisualNovelCharacter, VisualNovelLesson } from './types';

const ROMANCE_HELP = 'Off by default. A light optional line from the guide only. Lessons never depend on romance or spending.';
const MODEL_HELP = 'Every built-in lesson works offline with no model or download. AI scene narration is optional: when off, nothing waits for a model or download.';
const STORY_HELP = 'A short branching scene comes first. Your choice changes the scene, working difficulty and mastery points, never right or wrong.';

interface ResumeProps {
  activeSession: NonNullable<ReturnType<typeof useVisualNovelStore.getState>['activeSession']>;
  pausedCharacter: VisualNovelCharacter;
  pausedLesson: VisualNovelLesson;
  onResume: () => void;
  onDiscard: () => void;
}

const ResumeCard: React.FC<ResumeProps> = ({ activeSession, pausedCharacter, pausedLesson, onResume, onDiscard }) => {
  const { colors } = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.primary }]} testID="vn-resume-card">
      <Text style={[styles.sectionTitle, { color: colors.text }]}>Lesson in progress</Text>
      <Text style={[styles.body, { color: colors.textSecondary }]}>
        {`${pausedCharacter.name} · ${pausedLesson.title} · Question ${activeSession.index + 1} of ${activeSession.questionIds.length}. Your place is saved.`}
      </Text>
      <View style={styles.row}>
        <Button title="Resume lesson" onPress={onResume} testID="vn-resume" style={styles.grow} />
        <Button title="Discard saved lesson" variant="outline" onPress={onDiscard} testID="vn-discard-paused" style={styles.grow} />
      </View>
    </View>
  );
};

interface ProgressProps {
  characterId: CharacterId | null;
  current: CharacterSubjectProgress | undefined;
  savedRows: CharacterSubjectProgress[];
  lesson: VisualNovelLesson;
}

const ProgressPanel: React.FC<ProgressProps> = ({ characterId, current, savedRows, lesson }) => {
  const { colors } = useTheme();
  const selected = characterId ? characterById(characterId) : null;
  return (
    <>
      <Text style={[styles.sectionTitle, { color: colors.text }]}>Your progress</Text>
      {!!selected && !!current && (
        <Text style={[styles.body, { color: colors.textSecondary }]} testID="vn-progress-current">
          {`${current.subject} with ${selected.name}: ${current.correct} of ${current.total} correct · ${current.earnedMastery} mastery · best streak ${current.bestStreak} · ${Object.keys(current.lessons).length} lesson(s) finished.`}
        </Text>
      )}
      {!!selected && !current && (
        <Text style={[styles.help, { color: colors.textMuted }]} testID="vn-progress-current">
          {`No progress yet for ${lesson.subject} with ${selected.name}.`}
        </Text>
      )}
      {savedRows.map((row) => (
        <Text key={`${row.subjectId}:${row.characterId}`} style={[styles.help, { color: colors.textSecondary }]} testID={`vn-progress-${row.subjectId}-${row.characterId}`}>
          {`${row.subject} · ${characterById(row.characterId).name}: ${row.correct}/${row.total} correct · ${row.earnedMastery} mastery · ${row.sessions} session(s).`}
        </Text>
      ))}
      {!savedRows.length && <Text style={[styles.help, { color: colors.textMuted }]} testID="vn-progress-none">No saved progress yet. Progress is kept for each subject and guide.</Text>}
    </>
  );
};

export const VisualNovelSetup: React.FC<{ onOpenTutor?: () => void }> = ({ onOpenTutor }) => {
  const { colors } = useTheme();
  const characterId = useVisualNovelStore((s) => s.characterId);
  const lessonId = useVisualNovelStore((s) => s.lessonId);
  const difficulty = useVisualNovelStore((s) => s.difficulty);
  const length = useVisualNovelStore((s) => s.length);
  const romance = useVisualNovelStore((s) => s.romance);
  const skipStory = useVisualNovelStore((s) => s.skipStory);
  const aiScenes = useVisualNovelStore((s) => s.aiScenes);
  const progress = useVisualNovelStore((s) => s.progress);
  const activeSession = useVisualNovelStore((s) => s.activeSession);
  const paused = useVisualNovelStore((s) => s.paused);
  const customLessons = useVisualNovelStore((s) => s.customLessons);
  const actions = useVisualNovelStore.getState();
  const lesson = lessonById(lessonId, customLessons);
  const subjectId = lesson.subjectId;
  const subjects = subjectsWith(customLessons);
  const subjectLessons = allLessons(customLessons).filter((item) => item.subjectId === subjectId);
  const selectedCharacter = characterId ? characterById(characterId) : null;
  const pausedCharacter = activeSession ? characterById(activeSession.characterId) : null;
  const pausedLesson = activeSession ? lessonById(activeSession.lessonId, customLessons) : null;
  const currentProgress = characterId ? progress[`${lesson.subjectId}:${characterId}`] : undefined;
  const savedRows = Object.values(progress).filter((row) => row.total > 0 || row.sessions > 0 || Object.keys(row.lessons).length > 0);

  const chooseSubject = (id: string): void => {
    if (lesson.subjectId === id) return;
    const first = allLessons(customLessons).find((item) => item.subjectId === id);
    if (first) actions.selectLesson(first.id);
  };

  return (
    <ScrollView contentContainerStyle={styles.content} testID="vn-setup" keyboardShouldPersistTaps="handled">
      <Text style={[styles.intro, { color: colors.textSecondary }]}>
        Learn through a short branching story with a guide. Built-in lessons are original and work offline. You can also
        add your own material and Atlantis will make a lesson from it. All guides are adults. You can swap guides or
        return to plain questions at any time.
      </Text>

      {!!activeSession && paused && !!pausedCharacter && !!pausedLesson && (
        <ResumeCard
          activeSession={activeSession}
          pausedCharacter={pausedCharacter}
          pausedLesson={pausedLesson}
          onResume={() => actions.resume()}
          onDiscard={() => actions.discardPaused()}
        />
      )}

      <Text style={[styles.sectionTitle, { color: colors.text }]}>1. Choose your guide</Text>
      <Text style={[styles.help, { color: colors.textMuted }]}>{STORY_HELP}</Text>
      <View style={styles.guideGrid}>
        {CHARACTERS.map((character) => (
          <VisualNovelChoice
            key={character.id}
            title={character.name}
            detail={character.role}
            selected={characterId === character.id}
            onPress={() => actions.selectCharacter(character.id)}
            testID={`vn-character-${character.id}`}
            accessibilityLabel={`Choose ${character.name}, ${character.role}`}
            leading={<VisualNovelPortrait character={character} mood="neutral" compact testID={`vn-character-art-${character.id}`} />}
          />
        ))}
        {!characterId && (
          <Text style={[styles.help, { color: colors.textMuted }]} testID="vn-pick-guide-note">Pick a guide to begin. Jake, Maya, Professor Owl and Shelly are all adults.</Text>
        )}
      </View>
      {!!selectedCharacter && <Text style={[styles.body, { color: colors.textSecondary }]} testID="vn-character-blurb">{selectedCharacter.blurb}</Text>}

      <Text style={[styles.sectionTitle, { color: colors.text }]}>2. Pick a subject and lesson</Text>
      <View style={styles.chipRow}>
        {subjects.map((subject) => (
          <Button
            key={subject.id}
            title={subject.label}
            variant="outline"
            size="small"
            active={subjectId === subject.id}
            onPress={() => chooseSubject(subject.id)}
            testID={`vn-subject-${subject.id}`}
            style={styles.chip}
          />
        ))}
      </View>
      {subjectLessons.map((item) => (
        <VisualNovelChoice
          key={item.id}
          title={item.title}
          detail={item.summary}
          icon="book-open"
          selected={lesson.id === item.id}
          onPress={() => actions.selectLesson(item.id)}
          testID={`vn-lesson-${item.id}`}
        />
      ))}
      <View style={[styles.sourceBox, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="vn-source-note">
        <Text style={[styles.label, { color: colors.textMuted }]}>Source material</Text>
        <Text style={[styles.body, { color: colors.text }]}>{lesson.source.title}</Text>
        <Text style={[styles.help, { color: colors.textSecondary }]}>{lesson.source.note}</Text>
        {!!lesson.source.excerpt && (
          <Text style={[styles.help, { color: colors.textMuted }]} numberOfLines={4} testID="vn-source-excerpt">
            {lesson.source.excerpt}
          </Text>
        )}
      </View>

      <VisualNovelMaterials />

      <Text style={[styles.sectionTitle, { color: colors.text }]}>3. Difficulty and session length</Text>
      <View style={styles.chipRow}>
        {DIFFICULTIES.map((item) => (
          <Button
            key={item}
            title={DIFFICULTY_INFO[item].label}
            variant="outline"
            size="small"
            active={difficulty === item}
            onPress={() => actions.setDifficulty(item)}
            testID={`vn-difficulty-${item}`}
            style={styles.chip}
          />
        ))}
      </View>
      <Text style={[styles.help, { color: colors.textMuted }]} testID="vn-difficulty-note">{DIFFICULTY_INFO[difficulty].detail}</Text>
      <View style={styles.chipRow}>
        {SESSION_LENGTHS.map((item) => (
          <Button
            key={item}
            title={`${item} questions`}
            variant="outline"
            size="small"
            active={length === item}
            onPress={() => actions.setLength(item)}
            testID={`vn-length-${item}`}
            style={styles.chip}
          />
        ))}
      </View>

      <Text style={[styles.sectionTitle, { color: colors.text }]}>4. Story options</Text>
      <Button
        title={`Romance tone: ${romance ? 'On' : 'Off'}`}
        variant="outline"
        active={romance}
        onPress={() => actions.setRomance(!romance)}
        testID="vn-romance-toggle"
        style={styles.toggle}
      />
      <Text style={[styles.help, { color: colors.textMuted }]} testID="vn-romance-help">{ROMANCE_HELP}</Text>
      <Button
        title={`Skip story: ${skipStory ? 'On' : 'Off'}`}
        variant="outline"
        active={skipStory}
        onPress={() => actions.setSkipStory(!skipStory)}
        testID="vn-skip-story-toggle"
        style={styles.toggle}
      />
      <Text style={[styles.help, { color: colors.textMuted }]}>{skipStory ? 'The questions start right away.' : 'A short scene comes before the first question.'}</Text>

      <Text style={[styles.sectionTitle, { color: colors.text }]}>5. AI scene (optional)</Text>
      <Button
        title={`AI scene narration: ${aiScenes ? 'On' : 'Off'}`}
        variant="outline"
        active={aiScenes}
        onPress={() => actions.setAiScenes(!aiScenes)}
        testID="vn-ai-scene-toggle"
        style={styles.toggle}
      />
      <Text style={[styles.help, { color: colors.textMuted }]} testID="vn-ai-scene-help">
        {aiScenes
          ? 'At the start of a lesson you can ask your selected model for one short scene grounded in the lesson source. The built-in scene and all questions stay available.'
          : 'Off. The built-in scene works offline. Turn this on to add an optional short scene from your selected model; nothing downloads by itself.'}
      </Text>

      <Button
        title={characterId ? `Start with ${characterById(characterId).name}` : 'Pick a guide to start'}
        onPress={() => actions.start()}
        disabled={!characterId}
        testID="vn-start"
        style={styles.start}
      />

      <ProgressPanel characterId={characterId} current={currentProgress} savedRows={savedRows} lesson={lesson} />

      <View style={[styles.noteBox, { borderColor: colors.border }]} testID="vn-model-note">
        <Text style={[styles.help, { color: colors.textSecondary }]}>{MODEL_HELP}</Text>
      </View>
      <View style={[styles.noteBox, { borderColor: colors.border }]} testID="vn-tutor-note">
        <Text style={[styles.help, { color: colors.textSecondary }]}>Prefer plain questions without a story? Normal Tutor and practice stays available in Learn.</Text>
        {!!onOpenTutor && <Button title="Open Tutor and practice" variant="outline" size="small" onPress={onOpenTutor} testID="vn-open-tutor" />}
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  content: { padding: SPACING.lg, paddingBottom: SPACING.xxl, gap: SPACING.sm },
  intro: { ...TYPOGRAPHY.body },
  card: { borderWidth: 1, borderRadius: 12, padding: SPACING.md, gap: SPACING.sm },
  sectionTitle: { ...TYPOGRAPHY.h2, marginTop: SPACING.sm },
  body: { ...TYPOGRAPHY.body },
  help: { ...TYPOGRAPHY.bodySmall },
  label: { ...TYPOGRAPHY.label, textTransform: 'uppercase' },
  guideGrid: { gap: SPACING.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  grow: { flexGrow: 1 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  chip: { minHeight: 48 },
  toggle: { minHeight: 48 },
  start: { minHeight: 48, marginTop: SPACING.sm },
  sourceBox: { borderWidth: 1, borderRadius: 12, padding: SPACING.md, gap: SPACING.xs },
  noteBox: { borderTopWidth: 1, paddingTop: SPACING.sm, gap: SPACING.sm, marginTop: SPACING.sm },
});

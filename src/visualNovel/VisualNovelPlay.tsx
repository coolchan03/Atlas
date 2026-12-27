/** The story-lesson play screen: scene branch, character dialogue, question, answer feedback and next step. */
import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { ACTIONS, actionById, characterById, lessonById, sceneById } from './catalog';
import { hintAvailable, moodFor } from './engine';
import { useVisualNovelStore } from './store';
import { VisualNovelChoice } from './VisualNovelChoice';
import { VisualNovelPortrait } from './VisualNovelPortrait';
import type { AiSceneState, PendingFeedback, SceneDef, VisualNovelCharacter, VisualNovelLesson, VisualNovelSession } from './types';

const timeLabel = (at: number): string => new Date(at).toLocaleString();
const difficultyLabel = (level: string): string => level.charAt(0).toUpperCase() + level.slice(1);

interface SceneCardProps {
  session: VisualNovelSession;
  lesson: VisualNovelLesson;
  character: VisualNovelCharacter;
  scene: SceneDef;
  mood: string;
  spot: string;
  narration: AiSceneState;
}

const SceneCard: React.FC<SceneCardProps> = ({ session, lesson, character, scene, mood, spot, narration }) => {
  const { colors } = useTheme();
  const narrationHere = narration.sessionId === session.id ? narration : null;
  const narrationSource = narrationHere?.sourceTitle ?? lesson.source.title;
  return (
    <View style={[styles.sceneCard, { backgroundColor: colors.surface, borderColor: colors.border }]} testID="vn-scene-card">
      <View style={styles.sceneHeader}>
        <VisualNovelPortrait character={character} mood={mood} testID="vn-portrait" />
        <View style={styles.sceneText}>
          <Text style={[styles.characterName, { color: colors.text }]} testID="vn-character-name">{character.name}</Text>
          <Text style={[styles.help, { color: colors.textMuted }]}>{character.role}</Text>
          <View style={styles.sceneTitleRow}>
            <Icon name={scene.icon} size={16} color={colors.primary} />
            <Text style={[styles.sceneTitle, { color: colors.text }]} testID="vn-scene-title">{scene.name + spot}</Text>
          </View>
          {!!session.romance && <Text style={[styles.tag, { color: colors.textSecondary }]} testID="vn-romance-on">Romance tone: on (optional)</Text>}
          {session.skipStory && <Text style={[styles.tag, { color: colors.textSecondary }]} testID="vn-story-skipped">Story skipped</Text>}
        </View>
      </View>
      {session.phase === 'scene' && (
        <Text style={[styles.body, { color: colors.textSecondary }]} testID="vn-scene-description">{scene.description}</Text>
      )}
      {session.dialogue.map((line, index) => (
        <Text key={`${index}-${line.slice(0, 12)}`} style={[styles.dialogue, { color: colors.text }]} testID={`vn-dialogue-${index}`}>{line}</Text>
      ))}
      {session.phase === 'scene' && narrationHere && narrationHere.status === 'loading' && (
        <View style={[styles.aiSceneBox, { borderColor: colors.border, backgroundColor: colors.surfaceLight }]} testID="vn-ai-scene-box">
          <Text style={[styles.help, { color: colors.textSecondary }]} testID="vn-ai-scene-loading">Writing a short scene from the lesson source…</Text>
        </View>
      )}
      {session.phase === 'scene' && narrationHere && narrationHere.status === 'ready' && !!narrationHere.text && (
        <View style={[styles.aiSceneBox, { borderColor: colors.primary, backgroundColor: colors.surfaceLight }]} testID="vn-ai-scene-box">
          <Text style={[styles.label, { color: colors.primary }]} testID="vn-ai-scene-label">AI scene · grounded in {narrationSource}</Text>
          <Text style={[styles.dialogue, { color: colors.text }]} testID="vn-ai-scene-text">{narrationHere.text}</Text>
          <Text style={[styles.help, { color: colors.textMuted }]} testID="vn-ai-scene-grounding">
            {"Built with your model from this lesson's source notes only. The built-in scene stays available."}
          </Text>
        </View>
      )}
      {session.phase === 'scene' && narrationHere && narrationHere.status === 'error' && !!narrationHere.error && (
        <View style={[styles.aiSceneBox, { borderColor: colors.error, backgroundColor: colors.surfaceLight }]} testID="vn-ai-scene-box">
          <Text style={[styles.help, { color: colors.error }]} testID="vn-ai-scene-error">{narrationHere.error}</Text>
        </View>
      )}
      <Text style={[styles.help, { color: colors.textMuted }]} testID="vn-session-note">
        {lesson.source.license === 'original'
          ? `Built-in lesson: ${lesson.source.title}. Offline grading; no model is needed for questions.`
          : `Your material: ${lesson.source.title}. Offline grading; no model is needed for questions.`}
      </Text>
    </View>
  );
};

interface FeedbackCardProps {
  session: VisualNovelSession;
  feedback: PendingFeedback;
  isLast: boolean;
  onAdvance: () => void;
}

const FeedbackCard: React.FC<FeedbackCardProps> = ({ session, feedback, isLast, onAdvance }) => {
  const { colors } = useTheme();
  const actionText = session.action
    ? `Story choice "${actionById(session.action).label}" changed difficulty and mastery points only. Your answer decided right or wrong.`
    : 'Story skipped. Working difficulty stayed as chosen. Your answer decided right or wrong.';
  return (
    <View
      style={[styles.feedbackCard, { borderColor: feedback.correct ? colors.success : colors.error, backgroundColor: colors.surface }]}
      testID="vn-feedback"
      accessibilityLiveRegion="polite"
    >
      <Text style={[styles.sectionTitle, { color: feedback.correct ? colors.success : colors.error }]} testID="vn-feedback-title">
        {feedback.correct ? 'Correct' : 'Not quite'}
      </Text>
      <Text style={[styles.body, { color: colors.text }]} testID="vn-feedback-explanation">{feedback.explanation}</Text>
      {feedback.correct ? (
        <Text style={[styles.help, { color: colors.textSecondary }]} testID="vn-mastery-earned">{`+${feedback.earnedMastery} mastery earned.`}</Text>
      ) : (
        <Text style={[styles.help, { color: colors.textSecondary }]} testID="vn-review-note">
          {`This idea comes back for review: ${feedback.concept}. Review due ${timeLabel(feedback.nextReviewAt)}.`}
        </Text>
      )}
      {feedback.correct && (
        <Text style={[styles.help, { color: colors.textMuted }]} testID="vn-review-due">{`Next review: ${timeLabel(feedback.nextReviewAt)}.`}</Text>
      )}
      <Text style={[styles.help, { color: colors.textMuted }]} testID="vn-feedback-source">{`Source: ${feedback.sourceNote}`}</Text>
      <Text style={[styles.help, { color: colors.textMuted }]} testID="vn-choice-unaffected">{actionText}</Text>
      <Button title={isLast ? 'See results' : 'Next question'} onPress={onAdvance} testID="vn-next" style={styles.nextBtn} />
    </View>
  );
};

export const VisualNovelPlay: React.FC = () => {
  const { colors } = useTheme();
  const session = useVisualNovelStore((s) => s.activeSession);
  const chooseAction = useVisualNovelStore((s) => s.chooseAction);
  const answer = useVisualNovelStore((s) => s.answer);
  const advance = useVisualNovelStore((s) => s.advance);
  const pauseAndExit = useVisualNovelStore((s) => s.pauseAndExit);
  const aiScenes = useVisualNovelStore((s) => s.aiScenes);
  const sceneNarration = useVisualNovelStore((s) => s.sceneNarration);
  const generateAiScene = useVisualNovelStore((s) => s.generateAiScene);
  const setAiScenes = useVisualNovelStore((s) => s.setAiScenes);
  const customLessons = useVisualNovelStore((s) => s.customLessons);
  if (!session) return null;

  const lesson = lessonById(session.lessonId, customLessons);
  const character = characterById(session.characterId);
  const scene = sceneById(session.sceneId);
  const question = lesson.questions.find((item) => item.id === session.questionIds[session.index]);
  const showChoices = !!question && (session.phase === 'question' || session.phase === 'feedback');
  const isLast = session.index + 1 >= session.questionIds.length;
  const spot = session.spot ? ` · ${session.spot}` : '';
  const narrationHere = sceneNarration.sessionId === session.id ? sceneNarration : null;
  const narrationLoading = narrationHere?.status === 'loading';
  const narrationTitle = narrationLoading
    ? 'Writing scene…'
    : narrationHere?.status === 'ready'
      ? 'Write another AI scene'
      : narrationHere?.status === 'error'
        ? 'Try AI scene again'
        : aiScenes ? 'Generate AI scene' : 'Turn on AI scene';
  const onAiScenePress = (): void => {
    if (!aiScenes) setAiScenes(true);
    void generateAiScene();
  };
  const progressText = session.phase === 'scene'
    ? `Scene · ${lesson.title}`
    : `Question ${session.index + 1} of ${session.questionIds.length} · ${difficultyLabel(session.effectiveDifficulty)}`;

  return (
    <ScrollView contentContainerStyle={styles.content} testID="vn-play" keyboardShouldPersistTaps="handled">
      <View style={styles.topRow}>
        <Text style={[styles.progressLabel, { color: colors.textSecondary }]} testID="vn-progress-label">{progressText}</Text>
        <Button title="Save and exit" variant="outline" size="small" onPress={pauseAndExit} testID="vn-save-exit" style={styles.exitBtn} />
      </View>

      <SceneCard
        session={session}
        lesson={lesson}
        character={character}
        scene={scene}
        mood={moodFor(session)}
        spot={spot}
        narration={sceneNarration}
      />

      {session.phase === 'scene' && (
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.text }]} testID="vn-scene-heading">How do you want to start?</Text>
          <Text style={[styles.help, { color: colors.textMuted }]} testID="vn-choice-note">
            Your choice changes the scene, working difficulty and mastery points. It never changes whether an answer is right.
          </Text>
          <Button
            title={narrationTitle}
            variant="outline"
            size="small"
            onPress={onAiScenePress}
            disabled={narrationLoading}
            testID="vn-ai-scene-generate"
            style={styles.aiSceneButton}
          />
          {!aiScenes && (
            <Text style={[styles.help, { color: colors.textMuted }]} testID="vn-ai-scene-off">
              AI scene narration is off. The built-in scene works offline. Turning it on uses your selected model for one short scene.
            </Text>
          )}
          {ACTIONS.map((action) => (
            <VisualNovelChoice
              key={action.id}
              title={action.label}
              detail={action.detail}
              icon={action.icon}
              onPress={() => chooseAction(action.id)}
              testID={`vn-choice-${action.id}`}
            />
          ))}
        </View>
      )}

      {showChoices && !!question && (
        <View style={[styles.questionCard, { backgroundColor: colors.surface, borderColor: colors.border }]} testID="vn-question-card">
          <Text style={[styles.label, { color: colors.textMuted }]}>{`${question.topic} · Working difficulty: ${difficultyLabel(session.effectiveDifficulty)}`}</Text>
          <Text style={[styles.question, { color: colors.text }]} testID="vn-question">{question.prompt}</Text>
          {session.phase === 'question' && hintAvailable(session.effectiveDifficulty) && (
            <Text style={[styles.hint, { color: colors.textSecondary }]} testID="vn-hint">{`Hint: ${question.hint}`}</Text>
          )}
          {question.choices.map((choice, index) => {
            const answered = session.phase === 'feedback';
            const isCorrect = index === question.answer;
            const isPicked = session.selectedIndex === index;
            const tone = answered && isCorrect ? 'correct' : answered && isPicked ? 'wrong' : 'default';
            return (
              <VisualNovelChoice
                key={`${question.id}-${index}`}
                title={choice}
                tone={tone}
                selected={isPicked && answered}
                disabled={answered}
                onPress={() => answer(index)}
                testID={`vn-answer-${index}`}
                accessibilityLabel={`Answer ${index + 1}: ${choice}`}
              />
            );
          })}
        </View>
      )}

      {session.phase === 'feedback' && !!session.feedback && (
        <FeedbackCard session={session} feedback={session.feedback} isLast={isLast} onAdvance={() => advance()} />
      )}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  content: { padding: SPACING.lg, paddingBottom: SPACING.xxl, gap: SPACING.md },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SPACING.sm },
  progressLabel: { ...TYPOGRAPHY.bodySmall, flex: 1 },
  exitBtn: { minHeight: 48 },
  sceneCard: { borderWidth: 1, borderRadius: 14, padding: SPACING.md, gap: SPACING.sm },
  sceneHeader: { flexDirection: 'row', gap: SPACING.md, alignItems: 'flex-start' },
  sceneText: { flex: 1, gap: SPACING.xs },
  characterName: { ...TYPOGRAPHY.h2 },
  sceneTitleRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, marginTop: SPACING.xs },
  sceneTitle: { ...TYPOGRAPHY.bodySmall },
  tag: { ...TYPOGRAPHY.label },
  body: { ...TYPOGRAPHY.body },
  dialogue: { ...TYPOGRAPHY.body, lineHeight: 22 },
  help: { ...TYPOGRAPHY.bodySmall },
  label: { ...TYPOGRAPHY.label, textTransform: 'uppercase' },
  section: { gap: SPACING.sm },
  sectionTitle: { ...TYPOGRAPHY.h2 },
  questionCard: { borderWidth: 1, borderRadius: 14, padding: SPACING.md, gap: SPACING.sm },
  question: { ...TYPOGRAPHY.h2, lineHeight: 24 },
  hint: { ...TYPOGRAPHY.bodySmall },
  feedbackCard: { borderWidth: 1, borderRadius: 14, padding: SPACING.md, gap: SPACING.sm },
  nextBtn: { minHeight: 48, marginTop: SPACING.xs },
  aiSceneBox: { borderWidth: 1, borderRadius: 10, padding: SPACING.sm, gap: SPACING.xs },
  aiSceneButton: { minHeight: 48, alignSelf: 'flex-start' },
});

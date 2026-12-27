/**
 * Pure story-lesson engine (S3-01). It decides sessions, scene branches, answer results and mastery weights.
 * Correctness depends only on the chosen answer. The learner's story choice changes dialogue, working difficulty
 * and earned mastery, never whether an answer is right. Review times reuse the app's existing spaced-repetition rules.
 */
import { conceptId, nextProgress, type Outcome } from '../learning/masteryStore';
import type {
  ActionId, AnswerOutcome, CharacterId, Difficulty, PendingFeedback, ReviewRecord, SessionAnswer,
  SessionLength, SessionSummary, VisualNovelCharacter, VisualNovelLesson, VisualNovelSession,
} from './types';
import { actionById, characterById, lessonById, sceneById } from './catalog';

export const MASTERY_WEIGHT: Record<Difficulty, number> = { easy: 1, standard: 1.5, challenge: 2 };
export const MAX_DIALOGUE_CHARS = 220;
export const MIN_SESSION_QUESTIONS = 3;

const clip = (text: string, max = MAX_DIALOGUE_CHARS): string => (text.length > max ? `${text.slice(0, max - 1)}…` : text);
const round1 = (value: number): number => Math.round(value * 10) / 10;

function hashText(text: string): number {
  let hash = 5381;
  for (let i = 0; i < text.length; i += 1) hash = (hash * 33 + text.charCodeAt(i)) % 4294967296;
  return hash;
}

/** Stable key for one concept's review record for one subject and character. */
export function reviewKey(subjectId: string, characterId: CharacterId, question: string): string {
  return `${subjectId}|${characterId}|${conceptId(question)}`;
}

/** Picks a deterministic but varied question order for the session length. Never asks the same question twice. */
export function selectQuestionIds(lesson: VisualNovelLesson, length: SessionLength, seedText = ''): string[] {
  const pool = lesson.questions.map((question) => question.id);
  if (!pool.length) return [];
  const count = Math.min(Math.max(MIN_SESSION_QUESTIONS, length), pool.length);
  const start = hashText(seedText || lesson.id) % pool.length;
  return Array.from({ length: count }, (_, offset) => pool[(start + offset) % pool.length]);
}

/** Working difficulty after the learner's educational action choice. */
export function workingDifficulty(base: Difficulty, action: ActionId | null): Difficulty {
  return action ? actionById(action).adjustDifficulty(base) : base;
}

/** Mastery points for an answer. A story choice can change the points; it cannot change right or wrong. */
export function masteryEarned(correct: boolean, effectiveDifficulty: Difficulty, action: ActionId | null): number {
  if (!correct) return 0;
  const bonus = action ? actionById(action).masteryBonus : 1;
  return round1(MASTERY_WEIGHT[effectiveDifficulty] * bonus);
}

/** Whether this session should show the question hint. */
export function hintAvailable(effectiveDifficulty: Difficulty): boolean {
  return effectiveDifficulty === 'easy';
}

/** Returns the matching expression image, or the character's neutral portrait when that mood has no separate art. */
export function portraitFor(character: VisualNovelCharacter, mood: string): { image: number; label: string; mood: string } {
  const exact = character.expressions.find((expression) => expression.mood === mood);
  if (exact) return { image: exact.image, label: exact.label, mood: exact.mood };
  const neutral = character.expressions.find((expression) => expression.mood === 'neutral') ?? character.expressions[0];
  return { image: neutral.image, label: neutral.label, mood: neutral.mood };
}

/** Mood chosen from the current story phase and answer result. */
export function moodFor(session: Pick<VisualNovelSession, 'phase' | 'feedback' | 'answers'>): string {
  if (session.phase === 'feedback' && session.feedback) return session.feedback.correct ? 'happy' : 'thinking';
  if (session.phase === 'scene') return 'thinking';
  if (session.answers.some((answer) => answer.correct)) return 'warm';
  return 'neutral';
}

export interface CreateSessionInput {
  lessonId: string;
  characterId: CharacterId;
  difficulty: Difficulty;
  length: SessionLength;
  skipStory: boolean;
  romance: boolean;
  now: number;
  /** How many sessions this learner already had for this subject and character; varies question order. */
  attempt?: number;
}

/** Starts a fresh session. With skipStory the scenes are left out and the first question shows at once. */
export function createSession(input: CreateSessionInput, customLessons: VisualNovelLesson[] = []): VisualNovelSession {
  const lesson = lessonById(input.lessonId, customLessons);
  const character = characterById(input.characterId);
  const scene = sceneById(lesson.sceneId);
  const seed = [input.characterId, lesson.id, String(input.attempt ?? 0)].join(':');
  const questionIds = selectQuestionIds(lesson, input.length, seed);
  const intro = character.greeting(lesson.title);
  const romanceLine = input.romance && character.light ? character.light : null;
  const dialogue = input.skipStory
    ? ['Story skipped. The questions begin now.']
    : [intro, scene.description, ...(romanceLine ? [romanceLine] : [])].map((line) => clip(line));
  const idSeed = [lesson.id, input.characterId, String(input.now)].join(':');
  return {
    id: `vn-${input.now}-${hashText(idSeed)}`,
    lessonId: lesson.id,
    subjectId: lesson.subjectId,
    characterId: character.id,
    baseDifficulty: input.difficulty,
    effectiveDifficulty: input.difficulty,
    length: input.length,
    skipStory: input.skipStory,
    romance: input.romance,
    sceneId: lesson.sceneId,
    spot: null,
    dialogue,
    questionIds,
    index: 0,
    phase: input.skipStory ? 'question' : 'scene',
    action: null,
    selectedIndex: null,
    feedback: null,
    answers: [],
    streak: 0,
    bestStreak: 0,
    earnedMastery: 0,
    startedAt: input.now,
  };
}

/** Applies the learner's educational action choice: it changes the scene spot, dialogue and working difficulty. */
export function chooseAction(session: VisualNovelSession, actionId: ActionId, customLessons: VisualNovelLesson[] = []): VisualNovelSession {
  if (session.phase !== 'scene') return session;
  const action = actionById(actionId);
  const lesson = lessonById(session.lessonId, customLessons);
  const character = characterById(session.characterId);
  const scene = sceneById(session.sceneId);
  const spot = scene.spots[actionId];
  const effectiveDifficulty = action.adjustDifficulty(session.baseDifficulty);
  const dialogue = action.dialogue(character, lesson, spot).map((line) => clip(line));
  return {
    ...session, action: actionId, spot, effectiveDifficulty, dialogue, phase: 'question',
  };
}

/** The review record after an answer, using the app's spaced-repetition rules. */
export function scheduleReview(
  previous: ReviewRecord | undefined,
  input: { subjectId: string; characterId: CharacterId; lessonId: string; question: VisualNovelLesson['questions'][number]; outcome: AnswerOutcome; now: number },
): ReviewRecord {
  const { question, outcome, now } = input;
  const prior = previous ? { strength: previous.strength, streak: previous.streak, attempts: previous.attempts } : null;
  const next = nextProgress(prior, outcome as Outcome, new Date(now));
  return {
    key: reviewKey(input.subjectId, input.characterId, question.prompt),
    concept: question.concept,
    question: question.prompt,
    topic: question.topic,
    subjectId: input.subjectId,
    characterId: input.characterId,
    lessonId: input.lessonId,
    strength: next.strength,
    streak: next.streak,
    attempts: next.attempts,
    lastOutcome: outcome,
    lastAt: now,
    nextReviewAt: next.nextReview.getTime(),
  };
}

/**
 * Grades one answer. Only the chosen index decides right or wrong. `nextReviewAt` comes from the caller, which saves
 * the spacing record so a wrong answer returns for review soon and a right answer waits longer.
 */
export function answerQuestion(
  session: VisualNovelSession,
  lesson: VisualNovelLesson,
  input: { choiceIndex: number; nextReviewAt: number },
): VisualNovelSession {
  const { choiceIndex, nextReviewAt } = input;
  if (session.phase !== 'question') return session;
  const question = lesson.questions.find((item) => item.id === session.questionIds[session.index]);
  if (!question || !Number.isInteger(choiceIndex) || choiceIndex < 0 || choiceIndex >= question.choices.length) return session;
  const correct = choiceIndex === question.answer;
  const outcome: AnswerOutcome = correct ? 'correct' : 'wrong';
  const earned = masteryEarned(correct, session.effectiveDifficulty, session.action);
  const streak = correct ? session.streak + 1 : 0;
  const feedback: PendingFeedback = {
    selectedIndex: choiceIndex, correct, explanation: question.explanation, concept: question.concept, topic: question.topic,
    question: question.prompt, sourceNote: question.sourceNote, earnedMastery: earned, nextReviewAt,
  };
  const record: SessionAnswer = {
    questionId: question.id, question: question.prompt, concept: question.concept, selectedIndex: choiceIndex,
    correct, outcome, earnedMastery: earned, nextReviewAt,
  };
  const character = characterById(session.characterId);
  const reaction = clip(correct ? character.praise : character.retry);
  return {
    ...session, phase: 'feedback', selectedIndex: choiceIndex, feedback,
    answers: [...session.answers, record], streak, bestStreak: Math.max(session.bestStreak, streak),
    earnedMastery: round1(session.earnedMastery + earned), dialogue: [reaction],
  };
}

/** Moves past feedback to the next question, or returns the session summary after the last answer. */
export function advanceSession(
  session: VisualNovelSession,
  now: number,
  customLessons: VisualNovelLesson[] = [],
): { session: VisualNovelSession | null; summary: SessionSummary | null } {
  if (session.phase !== 'feedback') return { session, summary: null };
  if (session.index + 1 >= session.questionIds.length) {
    return { session: null, summary: buildSummary(session, now, customLessons) };
  }
  const lesson = lessonById(session.lessonId, customLessons);
  const nextQuestion = lesson.questions.find((item) => item.id === session.questionIds[session.index + 1]);
  return {
    session: {
      ...session, index: session.index + 1, phase: 'question', selectedIndex: null, feedback: null,
      dialogue: nextQuestion ? [`Next: ${nextQuestion.topic}. Take your time.`] : ['Next question. Take your time.'],
    },
    summary: null,
  };
}

/** Builds the end-of-session summary from a finished session. A failed item stays a valid result. */
export function buildSummary(session: VisualNovelSession, now: number, customLessons: VisualNovelLesson[] = []): SessionSummary {
  const lesson = lessonById(session.lessonId, customLessons);
  const character = characterById(session.characterId);
  const correct = session.answers.filter((answer) => answer.correct).length;
  return {
    sessionId: session.id,
    lessonId: lesson.id,
    lessonTitle: lesson.title,
    subjectId: lesson.subjectId,
    subject: lesson.subject,
    characterId: character.id,
    characterName: character.name,
    correct,
    total: session.answers.length,
    earnedMastery: session.earnedMastery,
    baseDifficulty: session.baseDifficulty,
    effectiveDifficulty: session.effectiveDifficulty,
    action: session.action,
    skipStory: session.skipStory,
    completedAt: now,
    reviews: session.answers.map((answer) => ({
      concept: answer.concept, question: answer.question, nextReviewAt: answer.nextReviewAt, outcome: answer.outcome,
    })),
  };
}

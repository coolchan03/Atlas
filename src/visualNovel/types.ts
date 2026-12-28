/**
 * Stage 3 story lessons (S3-01). A small, optional visual-novel layer over real practice questions.
 * All built-in lessons are original offline material; characters are adults and romance tone is opt-in only.
 */
export type CharacterId = 'jake' | 'maya' | 'prof-owl' | 'shelly';
export type SceneId = 'library' | 'cafe' | 'field-trip' | 'laboratory';
export type Difficulty = 'easy' | 'standard' | 'challenge';
export type SessionLength = 3 | 5 | 7;
export type ActionId = 'guided' | 'solo' | 'explain';
export type ExpressionMood = 'neutral' | 'warm' | 'happy' | 'thinking';
export type AnswerOutcome = 'correct' | 'wrong';
export type SessionPhase = 'scene' | 'question' | 'feedback';

export interface CharacterExpression {
  mood: ExpressionMood;
  label: string;
  /** Static portrait used for this mood. Swapped with a short crossfade when the mood changes. */
  image: number;
}

export interface VisualNovelCharacter {
  id: CharacterId;
  name: string;
  /** Short role line shown on the picker. */
  role: string;
  blurb: string;
  /** All selectable characters are adults. */
  adult: true;
  expressions: CharacterExpression[];
  /** What this character says when the lesson starts. */
  greeting: (lessonTitle: string) => string;
  /** Short encouraging line after a right answer. */
  praise: string;
  /** Calm line after a wrong answer; never shames the learner. */
  retry: string;
  /** Optional light line used only when the person turns romance tone on. */
  light?: string;
}

export interface VisualNovelQuestion {
  id: string;
  /** Concept name used for mastery and review scheduling. */
  concept: string;
  topic: string;
  prompt: string;
  /** Exactly one choice is correct. */
  choices: string[];
  answer: number;
  explanation: string;
  hint: string;
  /** Short note that ties the fact to the lesson source. */
  sourceNote: string;
}

export interface LessonSource {
  title: string;
  note: string;
  /** Built-in lessons are authored for Atlas. Imported lessons come from the person's own file or notes. */
  license: 'original' | 'imported' | 'user';
  /** Short excerpt of an imported material, used to ground an optional AI scene without sending the whole file. */
  excerpt?: string;
}

/** A stable character range inside an imported material's text. End is exclusive. */
export interface MaterialSectionRange {
  start: number;
  end: number;
}

/** A file or pasted notes the person added for story lessons. Kept on this device only. */
export interface ImportedMaterial {
  id: string;
  title: string;
  sourceName: string;
  /** Complete cleaned text, kept so later sections can be used for more questions. */
  text: string;
  license: 'imported' | 'user';
  createdAt: number;
  lessonId: string;
  /** Sections already turned into questions. Missing on old saved materials (first section is used). */
  covered?: MaterialSectionRange[];
}

export interface VisualNovelLesson {
  id: string;
  subjectId: string;
  subject: string;
  title: string;
  summary: string;
  sceneId: SceneId;
  source: LessonSource;
  questions: VisualNovelQuestion[];
}

export interface ActionDef {
  id: ActionId;
  label: string;
  detail: string;
  icon: string;
  /** Bonus applied to mastery points only. It never changes whether an answer is correct. */
  masteryBonus: number;
  /** How the learner's choice changes the working difficulty. */
  adjustDifficulty: (base: Difficulty) => Difficulty;
  /** Dialogue the character says after the choice. */
  dialogue: (character: VisualNovelCharacter, lesson: VisualNovelLesson, spot: string) => string[];
}

export interface SceneDef {
  id: SceneId;
  name: string;
  icon: string;
  description: string;
  /** Where in the scene the pair settles, based on the chosen educational action. */
  spots: Record<ActionId, string>;
}

export interface PendingFeedback {
  selectedIndex: number;
  correct: boolean;
  explanation: string;
  concept: string;
  topic: string;
  question: string;
  sourceNote: string;
  earnedMastery: number;
  nextReviewAt: number;
}

export interface SessionAnswer {
  questionId: string;
  question: string;
  concept: string;
  selectedIndex: number;
  correct: boolean;
  outcome: AnswerOutcome;
  earnedMastery: number;
  nextReviewAt: number;
}

export interface VisualNovelSession {
  id: string;
  lessonId: string;
  subjectId: string;
  characterId: CharacterId;
  baseDifficulty: Difficulty;
  effectiveDifficulty: Difficulty;
  length: SessionLength;
  skipStory: boolean;
  romance: boolean;
  sceneId: SceneId;
  spot: string | null;
  dialogue: string[];
  questionIds: string[];
  index: number;
  phase: SessionPhase;
  action: ActionId | null;
  selectedIndex: number | null;
  feedback: PendingFeedback | null;
  answers: SessionAnswer[];
  streak: number;
  bestStreak: number;
  earnedMastery: number;
  startedAt: number;
}

export interface LessonProgress {
  completed: number;
  bestCorrect: number;
  lastAt: number;
}

/** Saved per subject and character so the same subject can be played with another guide without losing progress. */
export interface CharacterSubjectProgress {
  subjectId: string;
  subject: string;
  characterId: CharacterId;
  total: number;
  correct: number;
  earnedMastery: number;
  sessions: number;
  bestStreak: number;
  lastAt: number;
  lessons: Record<string, LessonProgress>;
}

export interface ReviewRecord {
  key: string;
  concept: string;
  question: string;
  topic: string;
  subjectId: string;
  characterId: CharacterId;
  lessonId: string;
  strength: number;
  streak: number;
  attempts: number;
  lastOutcome: AnswerOutcome;
  lastAt: number;
  nextReviewAt: number;
}

export interface SessionSummary {
  sessionId: string;
  lessonId: string;
  lessonTitle: string;
  subjectId: string;
  subject: string;
  characterId: CharacterId;
  characterName: string;
  correct: number;
  total: number;
  earnedMastery: number;
  baseDifficulty: Difficulty;
  effectiveDifficulty: Difficulty;
  action: ActionId | null;
  skipStory: boolean;
  completedAt: number;
  reviews: Array<{ concept: string; question: string; nextReviewAt: number; outcome: AnswerOutcome }>;
}

export type AiSceneStatus = 'idle' | 'loading' | 'ready' | 'error';

/** Optional AI-written scene for the active lesson. Stored with its session id so an old scene never shows on a new lesson. */
export interface AiSceneState {
  status: AiSceneStatus;
  text: string;
  at: number | null;
  error: string | null;
  sessionId: string | null;
  sourceTitle: string | null;
}

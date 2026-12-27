/**
 * Saved story-lesson state (S3-01). One persisted store keeps the chosen guide, lesson settings, progress per subject
 * and character, spaced-review records and any session in progress. A session is saved after every answer, so a killed
 * app resumes at the same question.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { actionById, CHARACTERS, characterById, DEFAULT_LESSON_ID, lessonById } from './catalog';
import {
  advanceSession, answerQuestion, chooseAction as applyAction, createSession, reviewKey, scheduleReview,
} from './engine';
import { generateGroundedScene } from './aiScene';
import type {
  ActionId, AiSceneState, AnswerOutcome, CharacterId, CharacterSubjectProgress, Difficulty, ReviewRecord, SessionLength,
  SessionSummary, VisualNovelSession,
} from './types';

export const VISUAL_NOVEL_STORAGE_KEY = 'atlas-visual-novel-v1';
export const VISUAL_NOVEL_STORE_VERSION = 2;

let sceneRequest = 0;

export function emptyAiScene(): AiSceneState {
  return { status: 'idle', text: '', at: null, error: null, sessionId: null, sourceTitle: null };
}

const isCharacterId = (value: unknown): value is CharacterId => CHARACTERS.some((character) => character.id === value);

export interface VisualNovelData {
  characterId: CharacterId | null;
  lessonId: string;
  difficulty: Difficulty;
  length: SessionLength;
  romance: boolean;
  skipStory: boolean;
  progress: Record<string, CharacterSubjectProgress>;
  reviews: Record<string, ReviewRecord>;
  activeSession: VisualNovelSession | null;
  /** True after "Save and exit" on a lesson in progress. */
  paused: boolean;
  lastSummary: SessionSummary | null;
  /** Optional source-grounded AI scene for the active lesson. Off by default; built-in scenes work offline. */
  aiScenes: boolean;
  sceneNarration: AiSceneState;
  /** Optional visual-novel presentation for ordinary chat. */
  chatPresentation: boolean;
  chatGuideId: CharacterId;
}

export interface VisualNovelActions {
  selectCharacter: (characterId: CharacterId) => void;
  selectLesson: (lessonId: string) => void;
  setDifficulty: (difficulty: Difficulty) => void;
  setLength: (length: SessionLength) => void;
  setRomance: (romance: boolean) => void;
  setSkipStory: (skipStory: boolean) => void;
  /** Starts a new session from the chosen settings. Does nothing until a character is chosen. */
  start: (now?: number) => void;
  /** Continues a paused session. */
  resume: () => void;
  /** Keeps the session in storage and shows the setup screen with a Resume card. */
  pauseAndExit: () => void;
  /** Throws away a paused session. Progress already earned and review cards stay. */
  discardPaused: () => void;
  chooseAction: (action: ActionId) => void;
  answer: (choiceIndex: number, now?: number) => void;
  /** Leaves feedback and moves to the next question, or finishes the session on the last question. */
  advance: (now?: number) => void;
  /** Starts the same lesson again with the same guide. */
  restart: (now?: number) => void;
  dismissSummary: () => void;
  setAiScenes: (enabled: boolean) => void;
  /** Writes one short scene from the lesson's own source; keeps built-in scene on failure. */
  generateAiScene: () => Promise<void>;
  clearAiScene: () => void;
  setChatPresentation: (enabled: boolean) => void;
  setChatGuideId: (characterId: CharacterId) => void;
}

export type VisualNovelState = VisualNovelData & VisualNovelActions;

export const progressKey = (subjectId: string, characterId: CharacterId): string => `${subjectId}:${characterId}`;

export function emptyProgress(subjectId: string, subject: string, characterId: CharacterId): CharacterSubjectProgress {
  return {
    subjectId, subject, characterId, total: 0, correct: 0, earnedMastery: 0, sessions: 0, bestStreak: 0, lastAt: 0, lessons: {},
  };
}

export function initialVisualNovelData(): VisualNovelData {
  return {
    characterId: null,
    lessonId: DEFAULT_LESSON_ID,
    difficulty: 'standard',
    length: 5,
    romance: false,
    skipStory: false,
    progress: {},
    reviews: {},
    activeSession: null,
    paused: false,
    lastSummary: null,
    aiScenes: false,
    sceneNarration: emptyAiScene(),
    chatPresentation: false,
    chatGuideId: 'shelly',
  };
}

function normalizeAiScene(raw: unknown): AiSceneState {
  if (!raw || typeof raw !== 'object') return emptyAiScene();
  const value = raw as Partial<AiSceneState>;
  const status = value.status === 'loading' || value.status === 'ready' || value.status === 'error' ? value.status : 'idle';
  if (status === 'loading') return emptyAiScene();
  return {
    status,
    text: typeof value.text === 'string' ? value.text : '',
    at: typeof value.at === 'number' && Number.isFinite(value.at) ? value.at : null,
    error: typeof value.error === 'string' ? value.error : null,
    sessionId: typeof value.sessionId === 'string' ? value.sessionId : null,
    sourceTitle: typeof value.sourceTitle === 'string' ? value.sourceTitle : null,
  };
}

/** Additive migration: every v1 field is preserved and the new optional features default to off. Pure. */
export function migrateVisualNovelData(persisted: unknown): VisualNovelData {
  const base = initialVisualNovelData();
  if (!persisted || typeof persisted !== 'object') return base;
  const raw = persisted as Partial<VisualNovelData>;
  return {
    characterId: isCharacterId(raw.characterId) ? raw.characterId : null,
    lessonId: typeof raw.lessonId === 'string' ? lessonById(raw.lessonId).id : base.lessonId,
    difficulty: raw.difficulty === 'easy' || raw.difficulty === 'standard' || raw.difficulty === 'challenge' ? raw.difficulty : base.difficulty,
    length: raw.length === 3 || raw.length === 5 || raw.length === 7 ? raw.length : base.length,
    romance: raw.romance === true,
    skipStory: raw.skipStory === true,
    progress: raw.progress && typeof raw.progress === 'object' ? raw.progress : {},
    reviews: raw.reviews && typeof raw.reviews === 'object' ? raw.reviews : {},
    activeSession: raw.activeSession ?? null,
    paused: raw.paused === true,
    lastSummary: raw.lastSummary ?? null,
    aiScenes: raw.aiScenes === true,
    sceneNarration: normalizeAiScene(raw.sceneNarration),
    chatPresentation: raw.chatPresentation === true,
    chatGuideId: isCharacterId(raw.chatGuideId) ? raw.chatGuideId : base.chatGuideId,
  };
}

const round1 = (value: number): number => Math.round(value * 10) / 10;

/** Saved progress for one subject and character, or an empty record when none exists yet. */
export function progressFor(data: VisualNovelData, subjectId: string, characterId: CharacterId): CharacterSubjectProgress {
  const lesson = lessonById(data.lessonId);
  return data.progress[progressKey(subjectId, characterId)] ?? emptyProgress(subjectId, lesson.subjectId === subjectId ? lesson.subject : subjectId, characterId);
}

/** Review records due now, for one subject and character, most overdue first. */
export function dueReviewsFor(
  data: VisualNovelData, target: { subjectId: string; characterId: CharacterId; now: number; limit?: number },
): ReviewRecord[] {
  return Object.values(data.reviews)
    .filter((review) => review.subjectId === target.subjectId && review.characterId === target.characterId && review.nextReviewAt <= target.now)
    .sort((a, b) => a.nextReviewAt - b.nextReviewAt || a.strength - b.strength)
    .slice(0, target.limit ?? 5);
}

export const useVisualNovelStore = create<VisualNovelState>()(
  persist(
    (set, get) => ({
      ...initialVisualNovelData(),

      selectCharacter: (characterId) => set({ characterId }),
      selectLesson: (lessonId) => set({ lessonId: lessonById(lessonId).id }),
      setDifficulty: (difficulty) => set({ difficulty }),
      setLength: (length) => set({ length }),
      setRomance: (romance) => set({ romance }),
      setSkipStory: (skipStory) => set({ skipStory }),

      start: (now = Date.now()) => {
        const state = get();
        if (!state.characterId) return;
        const lesson = lessonById(state.lessonId);
        const character = characterById(state.characterId);
        const key = progressKey(lesson.subjectId, character.id);
        const previous = state.progress[key] ?? emptyProgress(lesson.subjectId, lesson.subject, character.id);
        const session = createSession({
          lessonId: lesson.id, characterId: character.id, difficulty: state.difficulty, length: state.length,
          skipStory: state.skipStory, romance: state.romance, now, attempt: previous.sessions,
        });
        sceneRequest += 1;
        set({
          activeSession: session,
          paused: false,
          lastSummary: null,
          sceneNarration: emptyAiScene(),
          progress: { ...state.progress, [key]: { ...previous, sessions: previous.sessions + 1, lastAt: now } },
        });
      },

      resume: () => {
        if (get().activeSession) set({ paused: false });
      },

      pauseAndExit: () => {
        if (get().activeSession) set({ paused: true });
      },

      discardPaused: () => {
        sceneRequest += 1;
        set({ activeSession: null, paused: false, sceneNarration: emptyAiScene() });
      },

      chooseAction: (action) => {
        const session = get().activeSession;
        if (!session) return;
        set({ activeSession: applyAction(session, action) });
      },

      answer: (choiceIndex, now = Date.now()) => {
        const state = get();
        const session = state.activeSession;
        if (!session || session.phase !== 'question') return;
        const lesson = lessonById(session.lessonId);
        const question = lesson.questions.find((item) => item.id === session.questionIds[session.index]);
        if (!question) return;
        const correct = choiceIndex === question.answer;
        const outcome: AnswerOutcome = correct ? 'correct' : 'wrong';
        const key = reviewKey(lesson.subjectId, session.characterId, question.prompt);
        const scheduled = scheduleReview(state.reviews[key], {
          subjectId: lesson.subjectId, characterId: session.characterId, lessonId: lesson.id, question, outcome, now,
        });
        const nextSession = answerQuestion(session, lesson, { choiceIndex, nextReviewAt: scheduled.nextReviewAt });
        if (nextSession === session) return;
        const answer = nextSession.answers[nextSession.answers.length - 1];
        const pKey = progressKey(lesson.subjectId, session.characterId);
        const previous = state.progress[pKey] ?? emptyProgress(lesson.subjectId, lesson.subject, session.characterId);
        const updatedProgress: CharacterSubjectProgress = {
          ...previous,
          total: previous.total + 1,
          correct: previous.correct + (answer.correct ? 1 : 0),
          earnedMastery: round1(previous.earnedMastery + answer.earnedMastery),
          bestStreak: Math.max(previous.bestStreak, nextSession.bestStreak),
          lastAt: now,
        };
        set({
          activeSession: nextSession,
          reviews: { ...state.reviews, [key]: scheduled },
          progress: { ...state.progress, [pKey]: updatedProgress },
        });
      },

      advance: (now = Date.now()) => {
        const state = get();
        const session = state.activeSession;
        if (!session || session.phase !== 'feedback') return;
        const result = advanceSession(session, now);
        if (result.session) {
          set({ activeSession: result.session });
          return;
        }
        const summary = result.summary;
        if (!summary) return;
        const lesson = lessonById(summary.lessonId);
        const character = characterById(summary.characterId);
        const pKey = progressKey(lesson.subjectId, character.id);
        const previous = state.progress[pKey] ?? emptyProgress(lesson.subjectId, lesson.subject, character.id);
        const priorLesson = previous.lessons[lesson.id];
        const updatedProgress: CharacterSubjectProgress = {
          ...previous,
          lastAt: now,
          lessons: {
            ...previous.lessons,
            [lesson.id]: {
              completed: (priorLesson?.completed ?? 0) + 1,
              bestCorrect: Math.max(priorLesson?.bestCorrect ?? 0, summary.correct),
              lastAt: now,
            },
          },
        };
        set({
          activeSession: null,
          paused: false,
          lastSummary: summary,
          progress: { ...state.progress, [pKey]: updatedProgress },
        });
      },

      restart: (now = Date.now()) => {
        const state = get();
        const summary = state.lastSummary;
        if (summary) set({ lessonId: summary.lessonId, characterId: summary.characterId });
        get().start(now);
      },

      dismissSummary: () => set({ lastSummary: null }),

      setAiScenes: (aiScenes) => set({ aiScenes }),

      generateAiScene: async () => {
        const state = get();
        const session = state.activeSession;
        if (!session || session.phase !== 'scene') return;
        const lesson = lessonById(session.lessonId);
        const character = characterById(session.characterId);
        const sessionId = session.id;
        const requestId = ++sceneRequest;
        set({ sceneNarration: { status: 'loading', text: '', at: null, error: null, sessionId, sourceTitle: lesson.source.title } });
        try {
          const text = await generateGroundedScene(lesson, character);
          if (requestId !== sceneRequest) return;
          set({
            sceneNarration: {
              status: 'ready', text, at: Date.now(), error: null, sessionId, sourceTitle: lesson.source.title,
            },
          });
        } catch (error) {
          if (requestId !== sceneRequest) return;
          const message = error instanceof Error ? error.message : 'Could not write the AI scene. The built-in scene still works offline.';
          set({ sceneNarration: { status: 'error', text: '', at: null, error: message, sessionId, sourceTitle: lesson.source.title } });
        }
      },

      clearAiScene: () => {
        sceneRequest += 1;
        set({ sceneNarration: emptyAiScene() });
      },

      setChatPresentation: (chatPresentation) => set({ chatPresentation }),
      setChatGuideId: (characterId) => set({ chatGuideId: isCharacterId(characterId) ? characterId : get().chatGuideId }),
    }),
    {
      name: VISUAL_NOVEL_STORAGE_KEY,
      storage: createJSONStorage(() => AsyncStorage),
      version: VISUAL_NOVEL_STORE_VERSION,
      migrate: (persistedState) => migrateVisualNovelData(persistedState),
      partialize: (state): VisualNovelData => ({
        characterId: state.characterId,
        lessonId: state.lessonId,
        difficulty: state.difficulty,
        length: state.length,
        romance: state.romance,
        skipStory: state.skipStory,
        progress: state.progress,
        reviews: state.reviews,
        activeSession: state.activeSession,
        paused: state.paused,
        lastSummary: state.lastSummary,
        aiScenes: state.aiScenes,
        sceneNarration: state.sceneNarration.status === 'loading' ? emptyAiScene() : state.sceneNarration,
        chatPresentation: state.chatPresentation,
        chatGuideId: state.chatGuideId,
      }),
    },
  ),
);

/** Pure label for saved characters and progress, used by the summary and tests. */
export const describeGuide = (characterId: CharacterId): string => {
  const character = characterById(characterId);
  return `${character.name} (${character.role})`;
};

/** Pure label for the effect of an educational action choice, shown before the learner picks it. */
export const describeAction = (action: ActionId): string => {
  const def = actionById(action);
  return `${def.label}. ${def.detail}`;
};

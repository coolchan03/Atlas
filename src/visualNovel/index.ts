export { VisualNovelScreen } from './VisualNovelScreen';
export type { VisualNovelScreenProps } from './VisualNovelScreen';
export { CHARACTERS, SCENES, ACTIONS, LESSONS, SUBJECTS, DIFFICULTIES, DIFFICULTY_INFO, SESSION_LENGTHS, DEFAULT_LESSON_ID, allLessons, subjectsWith, characterById, lessonById, sceneById, actionById } from './catalog';
export {
  MASTERY_WEIGHT, MAX_DIALOGUE_CHARS, selectQuestionIds, workingDifficulty, masteryEarned, hintAvailable, portraitFor,
  moodFor, createSession, chooseAction, reviewKey, scheduleReview, answerQuestion, advanceSession, buildSummary,
} from './engine';
export {
  VISUAL_NOVEL_STORAGE_KEY, VISUAL_NOVEL_STORE_VERSION, useVisualNovelStore, initialVisualNovelData, progressFor,
  progressKey, dueReviewsFor, emptyProgress, emptyAiScene, migrateVisualNovelData, describeGuide, describeAction,
} from './store';
export { buildScenePrompt, cleanSceneText, generateGroundedScene, MAX_SCENE_CHARS, MAX_SCENE_WORDS } from './aiScene';
export { VisualNovelChatStage } from './VisualNovelChatStage';
export type { VisualNovelChatMessage } from './VisualNovelChatStage';
export type { VisualNovelState, VisualNovelData, VisualNovelActions, MaterialInput, AddMaterialResult } from './store';
export {
  IMPORTED_SUBJECT_ID, IMPORTED_SUBJECT_LABEL, MAX_MATERIAL_CHARS, MIN_MATERIAL_CHARS, MIN_MATERIAL_QUESTIONS, MAX_MATERIAL_QUESTIONS,
  MATERIAL_CHOICE_COUNT, cleanMaterialText, materialLessonTitle, validateMaterialText, createLessonFromMaterial,
  lessonFromImportedMaterial, isImportedMaterial,
} from './materials';
export { VisualNovelMaterials } from './VisualNovelMaterials';
export type * from './types';

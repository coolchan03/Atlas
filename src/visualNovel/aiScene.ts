/**
 * Optional source-grounded AI scenes for story lessons. The built-in lesson and its offline scene
 * always work without a model. When the person asks for an AI scene, one short prompt is sent to the
 * selected local text model with only the lesson's own source note and question notes as facts.
 */
import { runBackgroundJob } from '../services/llmJobQueue';
import { sanitizeLocalAnswer } from '../services/llmOutputSanitizer';
import type { VisualNovelCharacter, VisualNovelLesson } from './types';

export type SceneGenerator = (system: string, user: string) => Promise<string>;
export const MAX_SCENE_WORDS = 90;
export const MAX_SCENE_CHARS = 560;
export const SCENE_SOURCE_LIMIT = 4;

/** Prompt text built only from the lesson's own source and question notes. Pure. */
export function buildScenePrompt(lesson: VisualNovelLesson, character: VisualNovelCharacter): { system: string; user: string } {
  const system = [
    `You write a short visual-novel scene for a study lesson with ${character.name}, ${character.role}.`,
    'Use ONLY the lesson source and question notes below. Do not add facts, names, numbers, dates or places that are not in them.',
    'Do not claim anything is right or wrong; the lesson questions decide that.',
    'Write 2 or 3 short lines of natural dialogue or narration, at most 70 words in total.',
    'No markdown, no headings, no lists, no stage directions in brackets, no mention of AI, models or prompts.',
  ].join(' ');
  const points = lesson.questions.slice(0, SCENE_SOURCE_LIMIT).map((question) =>
    `- ${question.topic}: ${question.sourceNote} (${question.concept})`);
  const user = [
    `LESSON: ${lesson.title} (${lesson.subject})`,
    `SUMMARY: ${lesson.summary}`,
    `SOURCE TITLE: ${lesson.source.title}`,
    `SOURCE NOTE: ${lesson.source.note}`,
    ...(lesson.source.excerpt ? [`SOURCE EXCERPT: ${lesson.source.excerpt}`] : []),
    'QUESTION NOTES:',
    ...points,
    `GUIDE: ${character.name}. Start with the guide speaking or narrating.`,
  ].join('\n');
  return { system, user };
}

/** Clean one model scene: remove any reasoning/control markup, markdown and overlong tails. Pure. */
export function cleanSceneText(raw: string): string {
  const answer = sanitizeLocalAnswer(raw || '');
  const tidy = answer
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\[[^\]\n]{1,160}\]/g, '')
    .replace(/[#>*_`]/g, '')
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .slice(0, 4)
    .join('\n');
  const words = tidy.split(/\s+/).filter(Boolean).slice(0, MAX_SCENE_WORDS).join(' ');
  return words.length > MAX_SCENE_CHARS ? `${words.slice(0, MAX_SCENE_CHARS - 1)}…` : words;
}

function friendlySceneError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error ?? '');
  if (/no model|no text model|download a text model|load a text model|model did not load/i.test(message)) {
    return 'No text model is ready. Pick or download a model in Models, then try again.';
  }
  if (/busy|already in progress/i.test(message)) return 'The AI is busy. Wait for the current reply to finish, then try again.';
  if (/context.*full|too long/i.test(message)) return 'The lesson note is too long for the loaded model. Try again with a larger context model.';
  return message.replace(/\s+/g, ' ').trim().slice(0, 180) || 'The model did not return a scene.';
}

async function defaultGenerate(system: string, user: string): Promise<string> {
  const { llmService } = require('../services/llm') as typeof import('../services/llm');
  const { liteRTService } = require('../services/litert') as typeof import('../services/litert');
  if (!llmService.isModelLoaded() && !liteRTService.isModelLoaded()) {
    const { ensureTextModel } = require('../atlasTools/models') as typeof import('../atlasTools/models');
    await ensureTextModel();
  }
  if (!llmService.isModelLoaded() && liteRTService.isModelLoaded()) {
    return liteRTService.generateToolSelection(system, user);
  }
  const messages = [
    { id: 'vn-scene-system', role: 'system' as const, content: system, timestamp: 0 },
    { id: 'vn-scene-user', role: 'user' as const, content: user, timestamp: 0 },
  ];
  return llmService.generateResponse(messages as any, { disableThinking: true, maxTokens: 180 });
}

/** Generate one short scene grounded in the lesson source. Throws a plain, actionable error on failure. */
export async function generateGroundedScene(
  lesson: VisualNovelLesson,
  character: VisualNovelCharacter,
  generate: SceneGenerator = defaultGenerate,
): Promise<string> {
  const { system, user } = buildScenePrompt(lesson, character);
  let raw: string;
  try {
    raw = await runBackgroundJob(() => generate(system, user), {
      label: 'Visual novel AI scene',
      maxWaitMs: 180_000,
    });
  } catch (error) {
    throw new Error(`Could not write the AI scene: ${friendlySceneError(error)} The built-in scene still works offline.`);
  }
  const text = cleanSceneText(raw);
  if (!text) throw new Error('The model returned no usable scene text. Try again, or keep the built-in scene.');
  return text;
}

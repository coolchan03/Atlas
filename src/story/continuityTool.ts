/**
 * The check_continuity tool: reads the story documents of the chat's project and checks a new chapter against them. The model is
 * asked through the study engine's askModel, and its answer goes through the pure reader in continuity.ts.
 */
import { exportStoryParts } from './storyParts';
import { CONTINUITY_SYSTEM, continuityQuestion, continuityText, parseContinuity } from './continuity';

export async function checkContinuity(args: { chapter?: unknown }, projectId: string | undefined): Promise<string> {
  const chapter = String(args.chapter ?? '').trim();
  if (!chapter) return 'Give the chapter text to check.';
  if (!projectId) return 'This chat is not in a project, so there is no story to check against. Save the chapter to a project first.';
  const parts = await exportStoryParts(projectId);
  if (parts.length === 0) return 'The project has no story documents yet, so there is nothing to check the chapter against. It can be saved.';
  const { askModel } = require('../study/engine');
  const reply: string = await askModel(CONTINUITY_SYSTEM, continuityQuestion(parts, chapter));
  return continuityText(parseContinuity(reply));
}

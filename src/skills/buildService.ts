/** Runs the skill builder's two requests on the loaded model: write a draft, and try a skill on one example. */
import { llmService } from '../services/llm';
import { runBackgroundJob } from '../services/llmJobQueue';
import { ensureTextModel } from '../atlasTools/models';
import type { ParsedSkill } from './parseSkill';
import { draftMessages, parseDraft, trialMessages } from './builder';

async function ask(messages: unknown[], label: string): Promise<string> {
  await ensureTextModel(null);
  return runBackgroundJob(() => llmService.generateResponse(messages as never, { disableThinking: true }), { label, maxWaitMs: 5 * 60_000 });
}

export async function draftSkill(description: string): Promise<ReturnType<typeof parseDraft>> {
  if (description.trim().length < 8) return { error: 'Say what the skill should do in a sentence or two.' };
  return parseDraft(await ask(draftMessages(description), 'Writing a skill'));
}

export async function tryExample(skill: ParsedSkill, example: string): Promise<string> {
  return (await ask(trialMessages(skill, example), 'Trying a skill')).replace(/<think>[\s\S]*?<\/think>/g, '').trim();
}

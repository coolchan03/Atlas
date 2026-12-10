/**
 * The reader check on a draft: the loaded model reads the draft as one reader and reports where they get confused, bored or lost.
 * The prompt is built in researchDraft/readerRole.ts; this only asks the model, in the background queue like the other one-shot asks.
 */
import { buildReaderPrompt, type ReaderProfile } from '../researchDraft/readerRole';
import { runBackgroundJob } from '../services/llmJobQueue';
import { llmService } from '../services/llm';
import { ensureTextModel } from '../atlasTools/models';

/** The reader used when the person has not described one: a general reader with no specialist background. */
export const DEFAULT_READER: ReaderProfile = {
  name: 'a general reader who knows the subject loosely',
  background: 'Everyday knowledge, no specialist terms.',
  goal: 'Understand the point and follow how the piece argues it.',
};

export async function runReaderCheck(draft: string, reader: ReaderProfile = DEFAULT_READER): Promise<string> {
  const prompt = buildReaderPrompt(reader, draft);
  await ensureTextModel(null);
  return runBackgroundJob(
    () => llmService.generateResponse([{ id: 'reader-check', role: 'user', content: prompt, timestamp: Date.now() }] as never, { disableThinking: true }),
    { label: 'Reader check', maxWaitMs: 5 * 60_000 },
  );
}

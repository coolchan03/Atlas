/** Writes code with the loaded model, runs it in the sandbox, and lets the model fix it up to twice. */
import { llmService } from '../services/llm';
import { runBackgroundJob } from '../services/llmJobQueue';
import { ensureTextModel } from '../atlasTools/models';
import { runCode } from '../sandbox/run';
import { explainMessages, extractCode, fixMessages, parseInput, writeMessages } from './helper';

async function ask(messages: unknown[], label: string): Promise<string> {
  await ensureTextModel(null);
  return runBackgroundJob(() => llmService.generateResponse(messages as never, { disableThinking: true }), { label, maxWaitMs: 5 * 60_000 });
}

export interface Outcome { code: string; note: string; attempts: number; result: { ok: true; value: unknown; logs: string[] } | { ok: false; error: string; logs: string[] } }

/** Runs code on the sample input and returns what happened (never throws). */
export function runOn(code: string, input: string): Outcome['result'] {
  const parsed = parseInput(input);
  if ('error' in parsed) return { ok: false, error: parsed.error, logs: [] };
  const r = runCode(code, { input: parsed.value, limits: undefined });
  return r.ok ? { ok: true, value: r.value, logs: r.logs } : { ok: false, error: `${r.kind}: ${r.error}`, logs: r.logs };
}

export async function writeAndRun(task: string, input: string, progress?: (text: string) => void): Promise<Outcome | { error: string }> {
  if (task.trim().length < 5) return { error: 'Say what the code should do.' };
  progress?.('Writing the code...');
  let made = extractCode(await ask(writeMessages(task, input), 'Writing code'));
  if (!made) return { error: 'The AI did not write any code. Try again with more detail.' };
  let attempts = 1;
  let result = runOn(made.code, input);
  while (!result.ok && attempts < 3) {
    progress?.(`That failed (${result.error.slice(0, 80)}). Fixing it...`);
    const fixed = extractCode(await ask(fixMessages(task, made.code, result.error), 'Fixing code'));
    if (!fixed) break;
    made = fixed; attempts++; result = runOn(made.code, input);
  }
  return { code: made.code, note: made.note, attempts, result };
}

export async function explain(code: string): Promise<string> {
  return (await ask(explainMessages(code), 'Explaining code')).replace(/<think>[\s\S]*?<\/think>/g, '').trim();
}

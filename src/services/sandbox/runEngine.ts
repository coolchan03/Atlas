/** Runs Ruby, R, Lua or SQL: each engine's page goes through the same one-at-a-time runner as Python. */
import { enginePage, type EngineLanguage } from './enginePages';
import { pythonSandbox } from './pythonSandbox';
import { SANDBOX_LIMITS } from './sandboxPage';
import type { SandboxResult } from './codeSandbox';

/** R is a large download the first time. */
const ENGINE_WAIT_MS = 240_000;

const ENGINES: readonly string[] = ['ruby', 'r', 'lua', 'sql'];
export const isEngineLanguage = (id: string): id is EngineLanguage => ENGINES.includes(id);

export function runEngine(language: EngineLanguage, code: string, input = ''): Promise<SandboxResult> {
  if (code.length > SANDBOX_LIMITS.maxCodeChars) return Promise.resolve({ ok: false, output: '', error: 'The code is too long. Split it into smaller programs.' });
  return pythonSandbox.runPage((id) => enginePage(language, { id, code, input }), { python: false, waitMs: ENGINE_WAIT_MS });
}

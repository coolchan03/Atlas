/**
 * Debug mode for code: instead of guessing a fix, it reproduces the bug with a saved test suite (when one is given),
 * reads the error and the files it names, lists likely causes with the evidence for each, fixes one cause at a time,
 * and proves the fix by running the tests again. It stops when the tests pass, when a fix leaves the same failure
 * twice, or after three causes, and says plainly what it could not prove.
 */
import type { ToolDefinition } from '../services/tools/types';
import type { TestRunResult } from './testFirstLoop';
import { parseRecord } from '../utils/parseRecord';

export interface Cause { cause: string; evidence: string }
export interface DebugDeps {
  /** One model call with a prompt; returns the reply text. */
  ask: (prompt: string) => Promise<string>;
  /** Reads the files the error names (workspace paths); returns path and text for each it found. */
  readFiles: (paths: string[]) => Promise<{ path: string; text: string }[]>;
  /** Writes a fix for one cause through the coding tool; returns its chat lines. */
  fix: (task: string) => Promise<string>;
  runTests?: (command: string) => Promise<TestRunResult>;
}
export interface DebugInput { error: string; task?: string; testCommand?: string }

export const MAX_CAUSES = 3;
const FILE_CHARS = 6000;

/** Workspace paths named in an error or stack trace, like src/app.ts:12 or (lib/util.py, line 4). */
export function pathsInError(error: string): string[] {
  const found = error.match(/[\w@./-]+\.(?:tsx?|jsx?|mjs|cjs|py|rb|go|rs|java|kt|swift|c|cc|cpp|h|cs|php|html|css|json|ya?ml|sh)\b/g) ?? [];
  return [...new Set(found.map((p) => p.replace(/^\.?\//, '')).filter((p) => !/node_modules|^https?:/.test(p)))].slice(0, 4);
}

export function diagnosisPrompt(input: DebugInput, files: { path: string; text: string }[]): string {
  return [
    'You are debugging. Do not write a fix yet. Read the error and the code, then list the most likely root causes, most likely first.',
    'For each cause give the exact evidence from the error or the code that points to it. Do not guess without evidence.',
    'Reply with only JSON: {"causes":[{"cause":"one sentence","evidence":"the line or message that shows it"}]} with at most 3 causes.',
    input.task ? `What the code should do: ${input.task}` : '',
    `Error:\n${input.error.slice(0, 4000)}`,
    ...files.map((f) => `File ${f.path}:\n${f.text.slice(0, FILE_CHARS)}`),
  ].filter(Boolean).join('\n\n');
}

export function parseCauses(reply: string): Cause[] {
  const start = reply.indexOf('{');
  const end = reply.lastIndexOf('}');
  if (start < 0 || end <= start) return [];
  try {
    const parsed = parseRecord(reply.slice(start, end + 1), 'The diagnosis') as { causes?: unknown };
    if (!Array.isArray(parsed.causes)) return [];
    return parsed.causes
      .map((c: any) => ({ cause: String(c?.cause ?? '').trim(), evidence: String(c?.evidence ?? '').trim() }))
      .filter((c) => c.cause)
      .slice(0, MAX_CAUSES);
  } catch {
    return [];
  }
}

export function fixPrompt(input: DebugInput, cause: Cause, lastFailure: string): string {
  return [
    input.task ? `The code should: ${input.task}` : 'Fix the bug below.',
    `Root cause to fix: ${cause.cause}`,
    cause.evidence ? `Evidence: ${cause.evidence}` : '',
    'Fix only this cause, with the smallest change. Do not refactor or change unrelated code, and do not weaken or skip a test.',
    `Error:\n${lastFailure.slice(0, 3000)}`,
  ].filter(Boolean).join('\n');
}

const same = (a: string, b: string) => a.replace(/\s+/g, ' ').trim() === b.replace(/\s+/g, ' ').trim();

/** Runs the debug loop and returns the chat text. */
export async function runDebug(input: DebugInput, deps: DebugDeps): Promise<string> {
  const out: string[] = [];
  let failure = input.error;
  const testing = !!(input.testCommand?.trim() && deps.runTests);
  if (testing) {
    const first = await deps.runTests!(input.testCommand!);
    if (first.passed) return `The tests in "${input.testCommand}" pass before any change, so the bug did not show. Nothing was changed. Add a test that fails the way the bug does, then try again.`;
    failure = `${input.error}\n\nTest output:\n${first.output}`;
    out.push('Reproduced: the tests fail before any change.');
  }
  const files = await deps.readFiles(pathsInError(failure));
  const causes = parseCauses(await deps.ask(diagnosisPrompt(input, files)));
  if (!causes.length) return 'The model gave no cause it could back with evidence, so nothing was changed. Add the full error and the file it comes from, then try again.';
  out.push(`Likely causes:\n${causes.map((c, i) => `${i + 1}. ${c.cause}${c.evidence ? ` (evidence: ${c.evidence})` : ''}`).join('\n')}`);
  let previous = '';
  for (const [i, cause] of causes.entries()) {
    out.push(`Fix for cause ${i + 1}:\n${await deps.fix(fixPrompt(input, cause, failure))}`);
    if (!testing) {
      out.push('Not proven: no test suite was given, so the fix was not run. Run your tests or the app to check it.');
      return out.join('\n\n');
    }
    const run = await deps.runTests!(input.testCommand!);
    if (run.passed) return [...out, `Proven: the tests in "${input.testCommand}" pass after the fix for cause ${i + 1}.`].join('\n\n');
    if (previous && same(previous, run.output)) return [...out, `Stopped: the last two fixes left the same failure, so the cause is likely elsewhere. Last failure:\n${run.output.slice(0, 1500)}`].join('\n\n');
    previous = run.output;
    failure = `${input.error}\n\nTest output after fix ${i + 1}:\n${run.output}`;
  }
  return [...out, `Still failing after ${causes.length} fixes. Last failure:\n${previous.slice(0, 1500)}`].join('\n\n');
}

/** The tool: wires the loop to the model, the workspace, the coding tool and saved test suites. */
export async function runDebugTool(args: Record<string, unknown>, context?: { projectId?: string; conversationId?: string }): Promise<string> {
  const error = typeof args.error === 'string' ? args.error.trim() : '';
  if (!error) throw new Error('Give the error message, stack trace or wrong behaviour to debug.');
  const { completeSmallTask } = require('../services/engines') as typeof import('../services/engines');
  const DT = require('../atlasTools/deviceTools') as typeof import('../atlasTools/deviceTools');
  const { runCodingTask } = require('./codingTool') as typeof import('./codingTool');
  const { runCodingTests } = require('./sandboxTestRunner') as typeof import('./sandboxTestRunner');
  const { pathForChat } = require('./workFolder') as typeof import('./workFolder');
  return runDebug({ error, task: typeof args.task === 'string' ? args.task : undefined, testCommand: typeof args.test_command === 'string' ? args.test_command : undefined }, {
    ask: (prompt) => completeSmallTask([{ id: `debug-${Date.now()}`, role: 'user', content: prompt, timestamp: Date.now() }], 'The model is busy writing a chat answer. Try again when it finishes.'),
    readFiles: async (paths) => {
      const read = await Promise.all(paths.map(async (path) => ({ path, text: await pathForChat(path, context?.conversationId).then((p) => DT.readWholeText(p)).catch(() => null) })));
      return read.filter((f): f is { path: string; text: string } => !!f.text);
    },
    fix: (task) => runCodingTask(task, { projectId: context?.projectId, conversationId: context?.conversationId }),
    runTests: (command) => runCodingTests(command, context?.conversationId),
  });
}

export const DEBUG_TOOL_SPECS: ToolDefinition[] = [{
  id: 'debug_code',
  name: 'debug_code',
  displayName: 'Debug code',
  description: 'Find and fix a bug properly: reproduce it with a saved test suite, list likely root causes with evidence, fix one cause at a time and prove the fix by running the tests again. Use it when code throws an error, a test fails or the code does the wrong thing. The user approves first, because it writes files.',
  icon: 'tool',
  parameters: {
    error: { type: 'string', description: 'The error message, stack trace, failing test output or a description of the wrong behaviour', required: true },
    task: { type: 'string', description: 'Optional. What the code should do' },
    test_command: { type: 'string', description: 'Optional. The name of a saved test suite (save one with run_code and save_as) that shows the bug, or on the Windows app a test command such as npm test or pytest tests/test_cart.py. Without one the fix is not proven.' },
  },
}];

/**
 * The run_code tool: the model writes a program, runs it in the playground, and reads what happened.
 * With `tests`, it runs many cases in one call and reports each one as PASS or FAIL.
 */
import { codeSandbox, SandboxResult } from './codeSandbox';
import { withActivity } from '../agentActivity';

export const MAX_TEST_CASES = 20;

interface TestCase { name?: string; code?: string; input?: string }

/** One program's result as the model reads it. */
function describeRun(result: SandboxResult): string {
  if (result.ok) return result.output || 'The code ran and printed nothing.';
  const before = result.output ? `\nOutput before the error:\n${result.output}` : '';
  return `The code failed.\n${result.error ?? 'Unknown error.'}${before}`;
}

/** Runs each case on its own, so one failure does not hide the rest. */
async function runTestCases(raw: unknown): Promise<string> {
  let cases: TestCase[];
  try { cases = JSON.parse(String(raw)) as TestCase[]; } catch { throw new Error('tests must be a JSON list of {"name", "code", "input"} objects.'); }
  if (!Array.isArray(cases) || cases.length === 0) throw new Error('tests must be a non-empty JSON list.');
  if (cases.length > MAX_TEST_CASES) throw new Error(`Run at most ${MAX_TEST_CASES} test cases in one call.`);
  const lines: string[] = [];
  let passed = 0;
  for (const [i, c] of cases.entries()) {
    const name = c.name || `test ${i + 1}`;
    const result = await codeSandbox.run(String(c.code ?? ''), String(c.input ?? '')).catch((e: Error) => ({ ok: false, output: '', error: e.message }));
    if (result.ok) { passed++; lines.push(`PASS ${name}`); }
    else lines.push(`FAIL ${name}: ${result.error ?? 'unknown error'}`);
  }
  lines.push(`${passed} of ${cases.length} passed.`);
  return lines.join('\n');
}

/** One line for the activity log: the first line of the program, or how many test cases. */
function codeSummary(args: Record<string, unknown>): string {
  if (args.tests !== undefined && args.tests !== '') {
    try { const n = (JSON.parse(String(args.tests)) as unknown[]).length; return `${n} test case${n === 1 ? '' : 's'}`; } catch { return 'test cases'; }
  }
  const first = String(args.code ?? '').split('\n').find((l) => l.trim()) ?? '';
  return first.trim().slice(0, 120) || '(empty program)';
}

export function runSandboxTool(args: Record<string, unknown>): Promise<string> {
  return withActivity({ area: 'code', tool: 'run_code', summary: codeSummary(args), run: () => dispatchSandboxTool(args), failed: (r) => r.startsWith('The code failed.') });
}

async function dispatchSandboxTool(args: Record<string, unknown>): Promise<string> {
  if (args.tests !== undefined && args.tests !== '') return runTestCases(args.tests);
  const code = String(args.code ?? '');
  if (!code.trim()) throw new Error('Missing required parameter: code');
  return describeRun(await codeSandbox.run(code, String(args.input ?? '')));
}

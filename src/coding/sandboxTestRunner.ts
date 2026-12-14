/**
 * The test runner for test-first coding on the phone: the test command is the name of a saved test suite (saved with run_code and
 * save_as). The suite runs in the playground, and it passes only when every case passes. Pure apart from the playground call.
 */
import { runSavedSuite } from '../services/sandbox/sandboxTools';
import type { TestRunResult } from './testFirstLoop';

/** The count line, optionally followed by the CHECKS PASSED or CHECKS FAILED line that run_checks adds. */
const COUNT = /(\d+) of (\d+) passed\.(?:\s*CHECKS (?:PASSED|FAILED))?$/;

/** Reads the suite report: passed only when the last line counts every case as passed. */
export function verdictOf(report: string): TestRunResult {
  const counted = COUNT.exec(report.trim());
  return { passed: !!counted && counted[1] === counted[2], output: report };
}

export async function runSuiteTests(command: string): Promise<TestRunResult> {
  const name = command.trim();
  if (!name) return { passed: false, output: 'Name a saved test suite as the test command.' };
  try {
    return verdictOf(await runSavedSuite(name));
  } catch (error) {
    return { passed: false, output: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * The test runner for coding on any device. A saved suite of that name runs in the sandbox, as before. On the Windows app any
 * other command (npm test, pytest, dotnet test) runs in the shell, in the work folder, and passes when it exits with code 0, so
 * test-first coding and debug mode prove a fix with the project's own tests. Elsewhere only saved suites can run.
 * A shell test goes through the same gate as run_shell: it runs only in a chat where the person allowed commands, never with the
 * kill switch on, and it is audited, so a coding tool cannot run commands the person did not allow.
 */
export async function runCodingTests(command: string, chatId?: string): Promise<TestRunResult> {
  const name = command.trim();
  const { findSuite } = require('../services/sandbox/testSuites') as typeof import('../services/sandbox/testSuites');
  const isSuite = !!name && findSuite(name) !== null;
  const shell = require('../services/tools/shellTool') as typeof import('../services/tools/shellTool');
  if (isSuite || !name || !shell.shellAvailable()) return runSuiteTests(name);
  const { runGatedTool } = require('../services/tools/toolGate') as typeof import('../services/tools/toolGate');
  const started = Date.now();
  const result = await runGatedTool({ id: `tests-${started}`, name: 'run_shell', arguments: { command: name } }, chatId, async () => ({
    name: 'run_shell', content: await shell.runShellCommand(name), durationMs: Date.now() - started,
  }));
  if (result.error) throw new Error(`The test command did not run: ${result.error} Allow commands in this chat, or use a saved test suite.`);
  const code = /^Exit code (-?\d+)\./.exec(result.content);
  return { passed: !!code && code[1] === '0', output: result.content };
}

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

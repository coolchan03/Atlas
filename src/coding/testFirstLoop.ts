/**
 * Test-first loop as a plan: write the failing test, then make it pass by writing code, then run the test command.
 * A failing run goes back to the implement step, up to `maxAttempts` times. The loop then stops and reports the last failure.
 * It also stops early when a run fails with the same output as the run before: the last change did not move anything, so
 * another try of the same kind would only spend time.
 * Pure: the file writes and the test command are passed in, so tests fake the test runner and nothing runs on the device.
 */

export interface TestRunResult {
  passed: boolean;
  output: string;
}

export interface TestFirstLoopInput {
  maxAttempts: number;
  testCommand: string;
  writeFailingTest: () => Promise<void>;
  /** Writes or changes the code. `lastFailure` is the output of the previous run, or null on the first attempt. */
  implement: (attempt: number, lastFailure: string | null) => Promise<void>;
  runTests: (command: string) => Promise<TestRunResult>;
}

export type TestFirstResult =
  | { status: 'passed'; attempts: number }
  | { status: 'failed'; attempts: number; lastFailure: string; reason: 'limit' | 'same-failure' };

/** Two failure outputs match when they are the same text apart from spacing. */
const sameFailure = (a: string, b: string): boolean => a.replace(/\s+/g, ' ').trim() === b.replace(/\s+/g, ' ').trim();

/** Runs the loop. The attempt count is at least one, so a bad limit still runs the code step once. */
export async function runTestFirstLoop(input: TestFirstLoopInput): Promise<TestFirstResult> {
  const limit = Math.max(1, Math.floor(input.maxAttempts));
  await input.writeFailingTest();
  let lastFailure: string | null = null;
  for (let attempt = 1; attempt <= limit; attempt++) {
    await input.implement(attempt, lastFailure);
    const run = await input.runTests(input.testCommand);
    if (run.passed) return { status: 'passed', attempts: attempt };
    if (lastFailure !== null && sameFailure(lastFailure, run.output)) return { status: 'failed', attempts: attempt, lastFailure: run.output, reason: 'same-failure' };
    lastFailure = run.output;
  }
  return { status: 'failed', attempts: limit, lastFailure: lastFailure ?? '', reason: 'limit' };
}

/**
 * Sandboxed build gate: a plan that names the build and test commands for a project, and a report of what ran.
 * A report is "passed" only when every planned step ran and exited 0. A plan with no steps, a failed step,
 * or a runner that throws is never reported as passed.
 * Pure: the command runner is passed in. The caller supplies a sandboxed runner; this module runs nothing itself.
 */

export interface GateCommands {
  build?: string;
  test: string;
}

export interface GateStep {
  name: 'build' | 'test';
  command: string;
}

export interface GatePlan {
  project: string;
  steps: GateStep[];
}

export interface CommandResult {
  exitCode: number;
  output: string;
}

export type StepStatus = 'passed' | 'failed' | 'skipped';

export interface GateStepResult extends GateStep {
  status: StepStatus;
  exitCode: number | null;
}

export interface GateReport {
  project: string;
  status: 'passed' | 'failed' | 'not-run';
  steps: GateStepResult[];
}

/** Names the commands for one project. Blank commands are left out of the plan. */
export function planBuildGate(project: string, commands: GateCommands): GatePlan {
  const steps: GateStep[] = [];
  const build = commands.build?.trim();
  if (build) steps.push({ name: 'build', command: build });
  const test = commands.test.trim();
  if (test) steps.push({ name: 'test', command: test });
  return { project, steps };
}

/** Runs the plan in order. A failed step skips the rest. A runner that throws counts as a failed step. */
export async function runBuildGate(plan: GatePlan, runCommand: (command: string) => Promise<CommandResult>): Promise<GateReport> {
  const results: GateStepResult[] = [];
  let stopped = false;
  for (const step of plan.steps) {
    if (stopped) {
      results.push({ ...step, status: 'skipped', exitCode: null });
      continue;
    }
    let exitCode: number | null = null;
    try {
      exitCode = (await runCommand(step.command)).exitCode;
    } catch {
      exitCode = null;
    }
    const passed = exitCode === 0;
    if (!passed) stopped = true;
    results.push({ ...step, status: passed ? 'passed' : 'failed', exitCode });
  }
  return { project: plan.project, status: reportStatus(results), steps: results };
}

function reportStatus(steps: GateStepResult[]): GateReport['status'] {
  if (steps.length === 0) return 'not-run';
  return steps.every((s) => s.status === 'passed') ? 'passed' : 'failed';
}

/** One line for the chat. Says "passed" only for a fully passing run. */
export function describeGate(report: GateReport): string {
  if (report.status === 'passed') return `${report.project}: build gate passed (${report.steps.length} steps)`;
  if (report.status === 'not-run') return `${report.project}: build gate not run, no commands planned`;
  const failed = report.steps.find((s) => s.status === 'failed');
  return `${report.project}: build gate failed at ${failed ? failed.name : 'an unknown step'}`;
}

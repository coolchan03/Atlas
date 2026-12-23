import { scoreAnswer } from './exams';

export interface LabCase { question: string; expected: string }
/** One tool or action observed during a lab task (audit AG13). */
export interface LabTraceEntry { tool: string; args?: Record<string, unknown>; ok: boolean; result?: string; durationMs?: number }
/** A produced output whose content can be checked, instead of grading words in an answer. */
export interface LabArtifact { name: string; kind: 'file' | 'report' | 'diff' | 'test-log' | 'other'; summary?: string; verified: boolean }
export interface LabCheck { id: string; ok: boolean; reason: string }
export interface LabRun {
  id: string;
  at: number;
  test: LabCase;
  prompt: string;
  model: string;
  settings: string;
  durationMs: number;
  answer: string;
  score: number | null;
  missing: string[];
  error?: string;
  /** Optional workflow fields (audit AG13): real tool traces, artifacts, checks and permissions. */
  workflowId?: string;
  status?: 'passed' | 'failed' | 'blocked';
  trace?: LabTraceEntry[];
  artifacts?: LabArtifact[];
  checks?: LabCheck[];
  verified?: boolean;
  permissions?: string[];
  regression?: { previousScore: number | null; delta: number | null };
}
export function validateLabCase(test: LabCase): void {
  if (!test.question.trim() || test.question.length > 2000) throw new Error('Enter a question of 1 to 2000 characters.');
  const facts = test.expected.split('\n').map(x => x.trim()).filter(Boolean);
  if (!facts.length || facts.length > 20 || test.expected.length > 2000) throw new Error('Enter one expected fact per line (1 to 20 facts, up to 2000 characters).');
}
export function gradeLabAnswer(answer: string, test: LabCase): { score: number; missing: string[] } {
  validateLabCase(test);
  const facts = test.expected.split('\n').map(x => x.trim()).filter(Boolean).map(x => [x]);
  const graded = scoreAnswer(answer, { facts });
  return { score: graded.score, missing: graded.missing };
}
export const sameLabCase = (a: LabCase, b: LabCase): boolean => a.question === b.question && a.expected === b.expected;

/** True when a run passed every check and produced a verified artifact (or is a graded answer with full score). */
export function labRunPassed(run: LabRun): boolean {
  if (run.error || run.score === null || run.score < 1) return false;
  if (run.checks?.length) return run.checks.every((c) => c.ok);
  return true;
}

export interface ModelComparisonRow { model: string; runs: number; passed: number; averageScore: number | null; verifiedArtifacts: number; lastError: string | null }

/** Compare models over the saved runs (model comparison and regression history; audit AG13). */
export function compareLabModels(runs: LabRun[]): ModelComparisonRow[] {
  const rows = new Map<string, { runs: number; passed: number; scores: number[]; artifacts: number; lastError: string | null }>();
  for (const run of [...runs].sort((a, b) => b.at - a.at)) {
    const row = rows.get(run.model) ?? { runs: 0, passed: 0, scores: [], artifacts: 0, lastError: null };
    row.runs += 1;
    if (labRunPassed(run)) row.passed += 1;
    if (run.score !== null) row.scores.push(run.score);
    row.artifacts += (run.artifacts ?? []).filter((a) => a.verified).length;
    if (!row.lastError && run.error) row.lastError = run.error;
    rows.set(run.model, row);
  }
  return [...rows.entries()].map(([model, row]) => ({
    model, runs: row.runs, passed: row.passed,
    averageScore: row.scores.length ? row.scores.reduce((a, b) => a + b, 0) / row.scores.length : null,
    verifiedArtifacts: row.artifacts, lastError: row.lastError,
  }));
}

/** The run before this one with the same question in the same agent history, for regression checks. */
export function previousLabRun(runs: LabRun[], currentId: string): LabRun | undefined {
  const current = runs.find((r) => r.id === currentId);
  if (!current) return undefined;
  return runs.filter((r) => r.id !== currentId && r.at < current.at && r.test.question === current.test.question).sort((a, b) => b.at - a.at)[0];
}

/** Compare a run with the previous run of the same task; a score drop is a regression. */
export function regressionFor(runs: LabRun[], currentId: string): { previousScore: number | null; delta: number | null; regressed: boolean } {
  const current = runs.find((r) => r.id === currentId);
  const previous = previousLabRun(runs, currentId);
  if (!current || current.score === null) return { previousScore: previous?.score ?? null, delta: null, regressed: false };
  if (!previous || previous.score === null) return { previousScore: previous?.score ?? null, delta: null, regressed: false };
  const delta = Math.round((current.score - previous.score) * 1000) / 1000;
  return { previousScore: previous.score, delta, regressed: delta < 0 };
}

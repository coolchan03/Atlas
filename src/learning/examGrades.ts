/**
 * Graded checks per model and per role. A model is graded as the learner (the model that answers the exam) and as the judge (the model
 * that gives the second opinion); each is a pass rate over the questions that could be graded. Built from the saved exam history with
 * the same grading as the exam itself (isAccepted, NOT_GRADED), so the numbers match the Learning screen. Pure.
 */
import { BENCHMARK_VERSION, isAccepted, NOT_GRADED, type ExamResult } from './exams';

export interface PassRate { graded: number; passed: number; /** 0 to 1, or null when no question was graded for this role yet. */ rate: number | null }
export type GradeRole = 'learner' | 'judge';
export const GRADE_ROLE_LABEL: Record<GradeRole, string> = { learner: 'Answering', judge: 'Judging' };

/** Pass rate for one model in one role, over the current exam version and full runs only (a retest asks only some questions). */
export function passRateFor(history: ExamResult[], role: GradeRole, modelId: string): PassRate {
  let graded = 0;
  let passed = 0;
  for (const r of history) {
    const ctx = r.metrics.context;
    if (r.version !== BENCHMARK_VERSION || r.metrics.retest || !ctx) continue;
    const used = role === 'learner' ? ctx.model : ctx.judgeModel;
    if (!used || used !== modelId) continue;
    for (const item of r.metrics.items) {
      if (item.reason && NOT_GRADED.includes(item.reason)) continue;
      graded++;
      if (isAccepted(item)) passed++;
    }
  }
  return { graded, passed, rate: graded ? passed / graded : null };
}

/** Both roles for one model, in the order the screen shows them. */
export function gradesForModel(history: ExamResult[], modelId: string): Array<{ role: GradeRole; label: string } & PassRate> {
  return (['learner', 'judge'] as const).map((role) => ({ role, label: GRADE_ROLE_LABEL[role], ...passRateFor(history, role, modelId) }));
}

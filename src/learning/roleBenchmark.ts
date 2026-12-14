/**
 * A small benchmark set per role. Each question is graded by the exam grader (src/learning/exams.ts, runExam), so a
 * role's pass rate is measured the same way as the model's exams. The answer comes from the caller: the model screen
 * passes in the text model, the tests pass in a fake.
 */
import { runExam, type ExamItem, type ExamMetrics } from './exams';

export type BenchmarkRole = 'role' | 'coding';

export const ROLE_LABEL: Record<BenchmarkRole, string> = {
  role: 'Helper role',
  coding: 'Coding role',
};

interface ItemSpec { role: BenchmarkRole; n: number; question: string; facts: string[][]; forbid?: string[] }
const item = ({ role, n, question, facts, forbid }: ItemSpec): ExamItem => ({
  id: `${role}-${n}`, subjectId: `benchmark-${role}`, topic: role, question, expected: { facts, forbid },
});

/** Questions a helper role answers in a step. Short, checkable facts. */
const HELPER_ITEMS: ExamItem[] = [
  item({ role: 'role', n: 1, question: 'How many seconds are in one minute? Answer with the number.', facts: [['60', 'sixty']] }),
  item({ role: 'role', n: 2, question: 'What is the chemical formula for water? Answer in one line.', facts: [['H2O', 'H₂O']] }),
  item({ role: 'role', n: 3, question: 'What is the capital of France? Answer in one word.', facts: [['paris']] }),
  item({ role: 'role', n: 4, question: 'How many days are in a leap year?', facts: [['366']], forbid: ['365'] }),
  item({ role: 'role', n: 5, question: 'Which gas do plants take in for photosynthesis?', facts: [['carbon dioxide', 'co2']] }),
];

/** Questions a coding role answers when it writes or checks code. */
const CODING_ITEMS: ExamItem[] = [
  item({ role: 'coding', n: 1, question: 'In JavaScript, what does Array.prototype.map return?', facts: [['new array', 'a new array']] }),
  item({ role: 'coding', n: 2, question: 'Which keyword declares a block-scoped constant in JavaScript?', facts: [['const']] }),
  item({ role: 'coding', n: 3, question: 'What does JSON.parse do when the text is not valid JSON?', facts: [['throw', 'throws']] }),
  item({ role: 'coding', n: 4, question: 'What is the time complexity of a binary search on a sorted array?', facts: [['log', 'logarithmic']] }),
  item({ role: 'coding', n: 5, question: 'Which git command creates a new branch and switches to it?', facts: [['checkout -b', 'switch -c']] }),
];

export const ROLE_BENCHMARKS: Record<BenchmarkRole, ExamItem[]> = { role: HELPER_ITEMS, coding: CODING_ITEMS };

export interface RoleBenchmarkResult { correct: number; total: number; at: string; /** The model that took the check, when known. */ modelId?: string }

/** Runs a role's benchmark through the exam grader. `ask` is the model call: it gets a question and returns the answer. */
export async function measureRole(role: BenchmarkRole, ask: (question: string) => Promise<string>, now: () => Date = () => new Date()): Promise<RoleBenchmarkResult> {
  const metrics: ExamMetrics = await runExam({
    items: ROLE_BENCHMARKS[role],
    mode: 'baseline',
    answer: async (q) => ({ text: await ask(q.question), sourceCount: 0 }),
    giveUpAfter: ROLE_BENCHMARKS[role].length + 1,
  });
  return { correct: metrics.correct, total: metrics.total, at: now().toISOString() };
}

/** Below this share of right answers, a role run on the model starts with a warning. */
export const ROLE_PASS_MARK = 0.6;

/**
 * The warning a role run starts with when the model it runs on is weak at the role, or was never checked. Null when the model
 * passed. A grade taken by another model does not count for this one.
 */
export function roleGradeWarning(role: BenchmarkRole, result: RoleBenchmarkResult | undefined, modelId: string | null): string | null {
  const label = ROLE_LABEL[role].toLowerCase();
  if (!result || result.total === 0 || (modelId && result.modelId && result.modelId !== modelId)) {
    return `This model has not taken the ${label} check yet, so check its results closely. You can measure it on the Models screen under Pass rate by role.`;
  }
  if (result.correct / result.total < ROLE_PASS_MARK) {
    return `Warning: this model got only ${passRateText(result)} on the ${label} check, so its work may be wrong. A stronger model is safer for this role.`;
  }
  return null;
}

/** "3 of 5 (60%)", or the words "Not measured" when there is no result yet. */
export function passRateText(result: RoleBenchmarkResult | undefined): string {
  if (!result || result.total === 0) return 'Not measured yet';
  return `${result.correct} of ${result.total} (${Math.round((result.correct / result.total) * 100)}%)`;
}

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

export interface RoleBenchmarkResult { correct: number; total: number; at: string }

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

/** "3 of 5 (60%)", or the words "Not measured" when there is no result yet. */
export function passRateText(result: RoleBenchmarkResult | undefined): string {
  if (!result || result.total === 0) return 'Not measured yet';
  return `${result.correct} of ${result.total} (${Math.round((result.correct / result.total) * 100)}%)`;
}

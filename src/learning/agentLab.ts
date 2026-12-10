import { scoreAnswer } from './exams';

export interface LabCase { question: string; expected: string }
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

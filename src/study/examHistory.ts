/** Kept results of mock exams: what was scored, how it compares, and what was answered against what was right. Pure. */
import { answerText, type Exercise } from './exercises';
import type { Exam, ExamResult } from './exam';
import type { ExamRecord } from './examRecords';

export interface ExamScope { projectId?: string; examCode?: string }

export function examRecord(exam: Exam, result: ExamResult, scope: ExamScope): ExamRecord {
  const { correct, total, unanswered, byTopic, wrong } = result;
  const now = Date.now();
  return { id: `exam-${exam.startedAt}-${now}`, at: now, ...scope, correct, total, unanswered, byTopic, ids: exam.ids, wrong };
}

/** One exam's results by its code; otherwise this project's and those that belong to none. */
export const historyFor = (records: ExamRecord[] = [], { projectId, examCode }: ExamScope): ExamRecord[] =>
  records.filter((r) => (examCode ? r.examCode === examCode : !r.projectId || r.projectId === projectId));

export const percentOf = (r: { correct: number; total: number }): number => (r.total ? Math.round((r.correct / r.total) * 100) : 0);

/** How this score compares with the one before it, in words. `history` is newest first and already holds this one. */
export function trendLine(history: ExamRecord[]): string {
  if (history.length < 2) return '';
  const [now, before] = history;
  const change = percentOf(now) - percentOf(before);
  const recent = history.slice(0, 5);
  const average = Math.round(recent.reduce((n, r) => n + percentOf(r), 0) / recent.length);
  const moved = change === 0 ? 'Same score as last time.' : `${change > 0 ? 'Up' : 'Down'} ${Math.abs(change)} points from last time.`;
  return `${moved} Average of your last ${recent.length}: ${average}%.`;
}

/** What the person answered, in words. */
export function givenText(ex: Exercise, res: unknown): string {
  const blank = res === undefined || res === null || res === '' || (Array.isArray(res) && res.length === 0);
  if (blank) return 'Left blank';
  switch (ex.kind) {
    case 'mcq': return ex.choices[Number(res)] ?? String(res);
    case 'truefalse': return res === true ? 'True' : 'False';
    case 'order': return (res as string[]).join(' > ');
    case 'match': return Object.entries(res as Record<string, string>).map(([k, v]) => `${k} = ${v}`).join('; ');
    case 'table': return (res as Array<{ account?: string; amount?: string } | undefined>).map((row, i) => `${row?.account ?? ex.rows[i]?.label}: ${row?.amount ?? ''}`).join('; ');
    case 'testlet': return ex.items.map((item, i) => `${i + 1}. ${givenText(item, (res as unknown[])[i])}`).join('  ');
    default: return String(res);
  }
}

/** The result as text to keep or send. */
export function resultText(result: ExamResult): string {
  return [`Mock exam: ${result.correct} of ${result.total} correct (${result.percent}%)`,
    result.unanswered ? `${result.unanswered} left blank` : '',
    ...result.byTopic.map((t) => `${t.topic}: ${t.correct} of ${t.total}`)].filter(Boolean).join('\n');
}

export const questionText = (ex: Exercise): string => (ex.kind === 'testlet' ? ex.stem : ex.prompt);

/** A message asking the assistant to teach one missed question. */
export const askAboutMiss = (ex: Exercise, given: unknown): string =>
  `I got this practice question wrong. Explain the right answer and why mine is not, then ask me one similar question.\n\nQuestion: ${questionText(ex)}\nMy answer: ${givenText(ex, given)}\nRight answer: ${answerText(ex)}`;

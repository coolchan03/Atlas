/** The kept shape of a mock exam result, and how two devices' results combine. No imports from the question bank, which imports this. */
export interface ExamRecord {
  id: string; at: number; projectId?: string; examCode?: string;
  correct: number; total: number; unanswered: number;
  byTopic: Array<{ topic: string; correct: number; total: number }>;
  /** The questions asked and the ones missed, so the same paper can be sat again. */
  ids: string[]; wrong: string[];
}
export const MAX_EXAM_RECORDS = 100;

/** Both phones' results, each once, newest first. */
export function mergeExamRecords(a: ExamRecord[] = [], b: ExamRecord[] = []): ExamRecord[] {
  const byId = new Map([...b, ...a].map((r) => [r.id, r]));
  return [...byId.values()].sort((x, y) => y.at - x.at).slice(0, MAX_EXAM_RECORDS);
}

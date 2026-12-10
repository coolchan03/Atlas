import { BENCHMARK_VERSION, type ExamResult } from '../../../src/learning/exams';
import { gradesForModel, passRateFor } from '../../../src/learning/examGrades';

const context = (model: string, judgeModel?: string) => ({ subjectId: 'tax', questionSet: 'q', model, grading: 'g', ...(judgeModel ? { judgeModel } : {}) });
const item = (id: string, correct: boolean, reason?: string) => ({ id, correct, score: correct ? 1 : 0, outdated: false, seconds: 1, ...(reason ? { reason } : {}) }) as ExamResult['metrics']['items'][number];
const run = (ctx: ReturnType<typeof context> | undefined, items: ReturnType<typeof item>[], extra: Partial<ExamResult> & { retest?: boolean } = {}): ExamResult => ({
  id: `r${Math.random()}`, version: BENCHMARK_VERSION, mode: 'baseline', at: '2026-12-01T00:00:00Z',
  metrics: { total: items.length, correct: 0, accuracy: 0, outdatedAnswers: 0, unsupportedCitations: 0, repeatFailures: 0, averageSeconds: 1, context: ctx, items, retest: extra.retest },
  ...extra,
});

describe('graded checks per model and role', () => {
  const history: ExamResult[] = [
    run(context('model-a', 'model-b'), [item('a', true), item('b', false, 'wrong-answer'), item('c', false, 'stopped')]),
    run(context('model-a', 'model-a'), [item('a', true), item('b', true)]),
    run(context('model-b', 'model-a'), [item('a', false, 'wrong-answer')]),
    run(context('model-a', 'model-b'), [item('a', true)], { retest: true }),
    run(context('model-a', 'model-b'), [item('a', true)], { version: '2' }),
    run(undefined, [item('a', true)]),
  ];

  it('counts only graded questions of current full runs, as the answering model', () => {
    expect(passRateFor(history, 'learner', 'model-a')).toEqual({ graded: 4, passed: 3, rate: 0.75 });
    expect(passRateFor(history, 'learner', 'model-b')).toEqual({ graded: 1, passed: 0, rate: 0 });
  });

  it('counts the same runs as the judge, by the judge model', () => {
    expect(passRateFor(history, 'judge', 'model-a')).toEqual({ graded: 3, passed: 2, rate: 2 / 3 });
    expect(passRateFor(history, 'judge', 'model-b')).toEqual({ graded: 2, passed: 1, rate: 0.5 });
  });

  it('says there is no rate yet for a model that was never graded', () => {
    expect(gradesForModel(history, 'nobody')).toEqual([
      { role: 'learner', label: 'Answering', graded: 0, passed: 0, rate: null },
      { role: 'judge', label: 'Judging', graded: 0, passed: 0, rate: null },
    ]);
  });
});

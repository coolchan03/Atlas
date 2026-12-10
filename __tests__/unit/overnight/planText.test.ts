import { parsePlanText, planToText } from '../../../src/overnight/planText';
import type { PlanItem } from '../../../src/overnight/plan';

const names: Record<string, string> = { 'c1': 'Spanish basics', 'j1': 'Garden notes', 'p1': 'Work project' };
const resolve = (kind: string, name: string) => ({ 'Spanish basics': 'c1', 'Garden notes': 'j1', 'Work project': 'p1' } as Record<string, string>)[name];

it('writes a plan as one line per step and reads the same steps back', () => {
  const items: PlanItem[] = [
    { kind: 'briefing', notBefore: '07:30' },
    { kind: 'course', courseId: 'c1', limit: { count: 3 } },
    { kind: 'longrun', jobId: 'j1', limit: { minutes: 20 } },
    { kind: 'summaries', projectId: 'p1' },
    { kind: 'vacation', language: 'French' },
  ];
  const text = planToText(items, (item) => names[('courseId' in item ? item.courseId : 'jobId' in item ? item.jobId : 'projectId' in item ? item.projectId : '')]);
  expect(text).toBe('briefing at 07:30\ncourse: Spanish basics, 3 levels\nlongrun: Garden notes, 20 minutes\nsummaries: Work project\nvacation: French');
  expect(parsePlanText(text, resolve)).toEqual({ items, problems: [] });
});

it('reports the lines it cannot use instead of dropping them', () => {
  const result = parsePlanText('course: Unknown thing\nmusic: rain\nvacation:\nbriefing', resolve);
  expect(result.items).toEqual([{ kind: 'briefing' }]);
  expect(result.problems).toHaveLength(3);
  expect(result.problems[0]).toContain('no course called "Unknown thing"');
});

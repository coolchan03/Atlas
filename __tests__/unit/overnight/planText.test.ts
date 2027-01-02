import { parsePlanText, planToText } from '../../../src/overnight/planText';
import type { PlanItem } from '../../../src/overnight/plan';

const names: Record<string, string> = { 'c1': 'Spanish basics', 'j1': 'Garden notes', 'p1': 'Work project' };
const resolve = (kind: string, name: string) => (({ 'Spanish basics': 'c1', 'Garden notes': 'j1', 'Work project': 'p1' } as Record<string, string>)[name] ?? (kind === 'project' && name === 'Spring launch' ? 'proj-1' : undefined));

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

it('keeps every social schedule field through a text round trip', () => {
  const items: PlanItem[] = [{
    kind: 'social', name: 'Spring plan', brief: 'Promote the bakery spring menu',
    platforms: 'Instagram, Facebook', weeks: 6, startDate: '2026-03-02', project: 'proj-1',
  }];
  const text = planToText(items, (item) => (item.kind === 'social' && item.project ? 'Spring launch' : ''));
  expect(text).toBe('social: Spring plan | Promote the bakery spring menu | Instagram, Facebook | 6 weeks | 2026-03-02 | Spring launch');
  expect(parsePlanText(text, resolve)).toEqual({ items, problems: [] });
});

it('reports a social line with an unknown project or a bad start date', () => {
  const result = parsePlanText('social: Plan | Brief | Instagram | 4 weeks | March 2 | Missing', resolve);
  expect(result.items).toEqual([]);
  expect(result.problems[0]).toContain('YYYY-MM-DD');
  const impossible = parsePlanText('social: Plan | Brief | Instagram | 4 weeks | 2026-02-30', resolve);
  expect(impossible.items).toEqual([]);
  expect(impossible.problems[0]).toContain('real YYYY-MM-DD');
  const missing = parsePlanText('social: Plan | Brief | Instagram | 4 weeks | 2026-03-02 | Missing', resolve);
  expect(missing.problems[0]).toContain('no project called "Missing"');
});

it('reports the lines it cannot use instead of dropping them', () => {
  const result = parsePlanText('course: Unknown thing\nmusic: rain\nvacation:\nbriefing', resolve);
  expect(result.items).toEqual([{ kind: 'briefing' }]);
  expect(result.problems).toHaveLength(3);
  expect(result.problems[0]).toContain('no course called "Unknown thing"');
});

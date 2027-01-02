import { parseExamLines } from '../../../src/study/planStore';
import { studyHelpers } from '../../../src/study/helperTool';
import { pauseFromDates } from '../../../src/schedule/vacation';
import { parsePlanText } from '../../../src/overnight/planText';

describe('study and schedule dates work together', () => {
  it('refuses impossible dates across the planner tool, exam lines, vacation pauses and overnight plans', () => {
    expect(() => studyHelpers({
      action: 'plan', today: '2026-01-01',
      exams: JSON.stringify([{ name: 'REG', date: '2026-02-30', topics: ['Basis'] }]),
    })).toThrow(/Not a real date/);
    const lines = parseExamLines('REG | 2026-02-30 | Basis\nTCP | 2026-04-31 | Planning\nAUD | 2026-05-15 | Ethics');
    expect(lines.exams.map((e) => e.name)).toEqual(['AUD']);
    expect(lines.errors).toHaveLength(2);
    expect(() => pauseFromDates('2026-02-30', '2026-03-02')).toThrow(/not a real date/);
    expect(parsePlanText('social: Plan | Brief | Instagram | 4 weeks | 2026-02-30', () => undefined).problems[0]).toContain('real YYYY-MM-DD');
  });

  it('keeps a valid study plan working when no pause or bad date is present', () => {
    const out = JSON.parse(studyHelpers({
      action: 'plan', today: '2026-11-05',
      exams: JSON.stringify([{ name: 'REG', date: '2026-12-20', topics: ['Basis', 'Gains'] }]),
    }));
    expect(out.today).toMatch(/REG: Basis/);
    const pause = pauseFromDates('2026-12-20', '2026-12-27');
    expect(pause.end).toBeGreaterThan(pause.start);
    expect(parseExamLines('REG | 2026-12-20 | Basis, Gains').errors).toEqual([]);
  });
});

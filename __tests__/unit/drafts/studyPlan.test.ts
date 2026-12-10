import { tripStudyPlan } from '../../../src/vacation/studyPlan';

describe('trip study targets', () => {
  it('counts the days and the study minutes from today to the trip', () => {
    expect(tripStudyPlan('2026-12-10', '2026-12-20', 30)).toEqual({
      days: 10,
      weeks: 2,
      totalMinutes: 300,
      minutesPerWeek: 210,
      minutesPerMonth: 900,
    });
  });

  it('has no plan for a trip today, in the past, on a non-date, or with no daily time', () => {
    expect(tripStudyPlan('2026-12-10', '2026-12-10', 30)).toBeNull();
    expect(tripStudyPlan('2026-12-10', '2026-11-01', 30)).toBeNull();
    expect(tripStudyPlan('2026-12-10', '2026-02-30', 30)).toBeNull();
    expect(tripStudyPlan('2026-12-10', '2026-12-20', 0)).toBeNull();
  });
});

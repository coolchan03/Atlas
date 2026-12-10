import { buildLearningPath } from '../../../src/study/learningPath';

it('turns a goal into a weekly plan with at least two checkpoints', () => {
  const path = buildLearningPath('Learn basic German', 4, { hoursPerWeek: 3, prerequisites: ['Know the alphabet'] });
  expect(path.weeks).toHaveLength(4);
  expect(path.prerequisites).toEqual(['Know the alphabet']);
  expect(path.checkpoints.length).toBeGreaterThanOrEqual(2);
});

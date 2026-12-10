import { createStepPlan, setStepState, planProgress, nextPendingStep } from '../../../src/tasks/stepPlan';

describe('a step plan shows how far it has got', () => {
  it('a failed step leaves the plan partly done, not complete', () => {
    let plan = createStepPlan(['Gather notes', 'Draft outline', 'Write summary']);
    plan = setStepState(plan, 'step-1', 'done');
    plan = setStepState(plan, 'step-2', 'failed');
    plan = setStepState(plan, 'step-3', 'done');

    expect(planProgress(plan)).toEqual({ done: 2, total: 3, percent: 67, complete: false });
    expect(nextPendingStep(plan)).toBeNull();
  });
});

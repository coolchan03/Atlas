import { applyPlanAction, planText, planPromptNote, runWorkPlanTool, usePlanStore } from '../../../src/plans/workPlan';

describe('work plan', () => {
  beforeEach(() => usePlanStore.setState({ plans: {} }));

  it('sets a goal and steps, ticks them off and keeps notes', () => {
    let p = applyPlanAction(undefined, { action: 'set', goal: 'Launch the site', steps: '1. Pick a host\n- Write the pages\n[ ] Publish' }, 1)!;
    expect(p.steps.map((s) => s.text)).toEqual(['Pick a host', 'Write the pages', 'Publish']);
    p = applyPlanAction(p, { action: 'done', step: 1 }, 2)!;
    p = applyPlanAction(p, { action: 'note', text: 'Chose a static host to keep costs at zero' }, 3)!;
    expect(planText(p)).toContain('[x] 1. Pick a host');
    expect(planText(p)).toContain('Steps (1 of 3 done)');
    expect(planText(p)).toContain('- Chose a static host');
  });

  it('explains bad calls in plain words', () => {
    expect(() => applyPlanAction(undefined, { action: 'set', steps: 'a' })).toThrow('goal');
    expect(() => applyPlanAction(undefined, { action: 'show' })).toThrow('no plan');
    const p = applyPlanAction(undefined, { action: 'set', goal: 'g', steps: ['a'] })!;
    expect(() => applyPlanAction(p, { action: 'done', step: 4 })).toThrow('There is no step 4');
  });

  it('puts the plan in the prompt for its chat only, with the next step', async () => {
    await runWorkPlanTool({ action: 'set', goal: 'Write a report', steps: 'Outline\nDraft' }, { conversationId: 'c1' });
    expect(planPromptNote('c1')).toContain('WORK PLAN');
    expect(planPromptNote('c1')).toContain('Work on step 1 next');
    expect(planPromptNote('c2')).toBe('');
    await runWorkPlanTool({ action: 'clear' }, { conversationId: 'c1' });
    expect(planPromptNote('c1')).toBe('');
  });
});

import { addStep, counts, move, newPlan, nextStep, parsePlanSteps, planSummary, reword, setInclude } from '../../src/agent/plan';

describe('agent plan', () => {
  const plan = () => newPlan('Prepare the Friday report', ['Collect the sales figures', 'Work out the totals', 'Write the summary', 'Send it to the team']);

  it('reads numbered or bulleted steps and drops headings and scraps', () => {
    expect(parsePlanSteps('Plan:\n1. Collect the sales figures\n2) Work out the totals\n- Write the summary\n**Steps**\n3. ok')).toEqual(['Collect the sales figures', 'Work out the totals', 'Write the summary']);
    expect(parsePlanSteps('')).toEqual([]);
    expect(parsePlanSteps(Array.from({ length: 15 }, (_v, i) => `${i + 1}. Step number ${i} here`).join('\n'))).toHaveLength(10);
  });
  it('lists every step with its number, marking the skipped ones', () => {
    const p = setInclude(plan(), 4, false);
    expect(planSummary(p)).toBe('1. Collect the sales figures\n2. Work out the totals\n3. Write the summary\n4. (skipped) Send it to the team');
    expect(counts(p)).toEqual({ total: 3, done: 0, skipped: 1, failed: 0 });
  });
  it('lets steps be reworded, moved and added before they run, but not once they are done', () => {
    let p = reword(plan(), 2, '  Add up the totals by region ');
    expect(p.steps[1].text).toBe('Add up the totals by region');
    p = move(p, 3, -1);
    expect(p.steps.map((s) => s.id)).toEqual([1, 3, 2, 4]);
    expect(move(p, 1, -1)).toBe(p); // already first
    p = addStep(p, 'Check the numbers once more');
    expect(p.steps).toHaveLength(5);
    expect(addStep(p, '   ')).toBe(p);
    const done = { ...p, steps: p.steps.map((s) => (s.id === 1 ? { ...s, status: 'done' as const } : s)) };
    expect(reword(done, 1, 'changed').steps[0].text).toBe('Collect the sales figures');
    expect(setInclude(done, 1, false).steps[0].status).toBe('done');
    expect(move(done, 3, -1)).toBe(done); // would swap with the finished step
  });
  it('picks the next step that is switched on and not done, trying a failed one again', () => {
    let p = setInclude(plan(), 1, false);
    expect(nextStep(p)!.id).toBe(2);
    p = { ...p, steps: p.steps.map((s) => (s.id === 2 ? { ...s, status: 'failed' as const } : s)) };
    expect(nextStep(p)!.id).toBe(2);
    p = { ...p, steps: p.steps.map((s) => ({ ...s, status: 'done' as const })) };
    expect(nextStep(p)).toBeUndefined();
  });
});

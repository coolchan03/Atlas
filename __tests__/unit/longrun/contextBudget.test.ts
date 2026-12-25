import {
  MAX_CONTEXT_CHECKPOINTS, MAX_MILESTONES, addMilestone, appendContextCheckpoint, boundedClosingContext, budgetSummaryLine,
  chargeCompletion, chargeModelCall, checkpointForUnit, formatCheckpointEntry, initialContextState,
} from '../../../src/longrun/contextBudget';
import type { LongJob, LongUnit, UnitResult } from '../../../src/longrun/types';

const unit: LongUnit = { id: 'u1', name: 'policy.txt', path: '/docs/policy.txt', chars: 300 };

it('refuses a model call before it starts when the token, work or call budget would be exceeded', () => {
  const base = initialContextState(undefined, { tokenBudget: 100, energyUnits: 10, maxModelCalls: 5 });
  const first = chargeModelCall(base, 200);
  expect(first.ok).toBe(true);
  expect(first.context.usage).toMatchObject({ modelCalls: 1, energyUnits: 1, promptChars: 200, estimatedTokens: 50 });
  const afterReply = chargeCompletion(first.context, 80);
  expect(afterReply.usage.estimatedTokens).toBe(70);
  const second = chargeModelCall(afterReply, 80);
  expect(second.ok).toBe(true);
  expect(second.context.usage.estimatedTokens).toBe(90);
  const third = chargeModelCall(second.context, 80);
  expect(third.ok).toBe(false);
  expect(third.reason).toMatch(/context budget of about 100 tokens \(estimated from characters\)/);
  expect(third.context.usage.modelCalls).toBe(2);

  const workLimited = initialContextState(undefined, { tokenBudget: 100000, energyUnits: 1, maxModelCalls: 9 });
  const w1 = chargeModelCall(workLimited, 10);
  expect(w1.ok).toBe(true);
  const w2 = chargeModelCall(w1.context, 10);
  expect(w2.ok).toBe(false);
  expect(w2.reason).toMatch(/work budget of 1 units/);

  const callLimited = initialContextState(undefined, { tokenBudget: 100000, energyUnits: 9, maxModelCalls: 1 });
  const c1 = chargeModelCall(callLimited, 10);
  expect(c1.ok).toBe(true);
  expect(chargeModelCall(c1.context, 10).reason).toMatch(/budget of 1 model calls/);
});

it('builds a checkpoint with durable citations and marks a shortened summary', () => {
  const result: UnitResult = { summary: 'A long finding about the policy. '.repeat(40) };
  const checkpoint = checkpointForUnit({ jobId: 'lr1', unit, result, budget: 600, now: 1234 });
  expect(checkpoint).not.toBeNull();
  expect(checkpoint?.truncated).toBe(true);
  expect(checkpoint?.summary).toMatch(/shortened for context budget/);
  expect(checkpoint?.citations).toEqual(expect.arrayContaining([
    expect.objectContaining({ kind: 'result', id: 'lr1:unit:u1', location: 'longrun:lr1#unit:u1' }),
    expect.objectContaining({ kind: 'document', id: 'u1', label: 'policy.txt', location: '/docs/policy.txt' }),
  ]));
  const entry = formatCheckpointEntry(checkpoint!);
  expect(entry).toContain('result lr1:unit:u1');
  expect(entry).toContain('ledger step unit:u1');
  expect(entry).toContain('file /docs/policy.txt');
  expect(checkpointForUnit({ jobId: 'lr1', unit, result: { error: 'failed' }, budget: 600, now: 1 })).toBeNull();
});

it('caps checkpoints and milestones and keeps citations for the dropped checkpoints', () => {
  let context = initialContextState();
  for (let i = 0; i < MAX_CONTEXT_CHECKPOINTS + 3; i += 1) {
    const item: LongUnit = { id: `u${i}`, name: `doc${i}.txt`, path: `/docs/doc${i}.txt`, chars: 10 };
    const checkpoint = checkpointForUnit({ jobId: 'lr', unit: item, result: { summary: `Summary ${i}` }, budget: 4000, now: i })!;
    context = appendContextCheckpoint(context, checkpoint);
    context = addMilestone(context, { at: i, kind: 'unit-done', label: `Finished doc${i}.txt` });
  }
  expect(context.checkpoints).toHaveLength(MAX_CONTEXT_CHECKPOINTS);
  expect(context.checkpoints[0].unitId).toBe('u3');
  expect(context.omittedCheckpoints).toBe(3);
  expect(context.omittedCitations.map((c) => c.id)).toEqual(['lr:unit:u0', 'lr:unit:u1', 'lr:unit:u2']);
  let milestoneContext = initialContextState();
  for (let i = 0; i < MAX_MILESTONES + 5; i += 1) milestoneContext = addMilestone(milestoneContext, { at: i, kind: 'pass-done', label: `m${i}` });
  expect(milestoneContext.milestones).toHaveLength(MAX_MILESTONES);
  expect(milestoneContext.omittedMilestones).toBe(5);
  expect(milestoneContext.milestones[milestoneContext.milestones.length - 1].label).toBe('m64');
  expect(budgetSummaryLine({ id: 'lr', instruction: 'x', units: [], results: {}, posted: [], status: 'running', conversationId: '', progressMessageId: '', startedAt: 0, context }))
    .toMatch(/3 older left out of prompts/);
});

it('bounds closing context and names every omitted document instead of pretending the pass covered them', () => {
  const units: LongUnit[] = Array.from({ length: 30 }, (_, i) => ({ id: `u${i}`, name: `doc${i}.txt`, path: `/docs/doc${i}.txt`, chars: 10 }));
  const results: Record<string, UnitResult> = Object.fromEntries(units.map((u, i) => [u.id, { summary: `Key duty number ${i} must be checked against the policy. `.repeat(6) }]));
  const job: LongJob = {
    id: 'lr-big', instruction: 'Summarise each document', units, results, posted: [], status: 'running',
    conversationId: '', progressMessageId: '', startedAt: 0,
  };
  const bounded = boundedClosingContext(job, 900);
  expect(bounded.truncated).toBe(true);
  expect(bounded.omitted).toBeGreaterThan(0);
  expect(bounded.included + bounded.omitted).toBe(30);
  expect(bounded.material).toMatch(/^Context budget note: \d+ of 30 document checkpoints were left out/);
  expect(bounded.material).toContain('Omitted:');
  expect(bounded.material).toContain('result lr-big:unit:');
  expect(bounded.material).toContain('file /docs/doc');
  expect(bounded.material.length).toBeLessThanOrEqual(900 * 6 + 900);
  // With a tiny number of short documents nothing is left out and there is no truncation note.
  const small = boundedClosingContext({ ...job, units: units.slice(0, 2), results: { u0: { summary: 'First summary.' }, u1: { summary: 'Second summary.' } } }, 4000);
  expect(small.truncated).toBe(false);
  expect(small.omitted).toBe(0);
  expect(small.material).not.toMatch(/Context budget note/);
});

/**
 * AG-017: a long run stays within its small-model context and work budget, keeps bounded checkpoints with
 * citations to durable artifacts, caps milestones and shows an explicit truncation note instead of silently
 * dropping documents from closing passes.
 */
import { runLongJob } from '../../../src/longrun/engine';
import { MAX_CONTEXT_CHECKPOINTS, MAX_MILESTONES } from '../../../src/longrun/contextBudget';
import type { LongJob, LongUnit, RunDeps } from '../../../src/longrun/types';

const SMALL_BUDGET = 900;

function makeUnits(count: number): LongUnit[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `u${i}`, name: `document-${String(i + 1).padStart(2, '0')}.txt`, path: `/docs/document-${i + 1}.txt`, chars: 120,
  }));
}

function makeDeps(input: { prompts: string[]; received: Array<{ system: string; user: string; label: string }>; overrideAsk?: RunDeps['ask'] }): RunDeps {
  return {
    budget: SMALL_BUDGET,
    shouldStop: () => false,
    readText: async (unit) => `This document ${unit.name} records a duty to keep records for seven years and to report changes within thirty days.`,
    ask: async (system, user, label) => {
      input.received.push({ system, user, label });
      input.prompts.push(user);
      if (input.overrideAsk) return input.overrideAsk(system, user, label);
      if (user.includes('Document:')) return `Summary of ${label}: records must be kept for seven years and changes reported within thirty days, as stated in this document. `.repeat(3).trim();
      if (user.includes('brief overview')) return 'Overview: every document sets a seven year record duty and a thirty day change report.';
      if (user.includes('disagree, repeat')) return 'No conflicts found between the summaries.';
      return 'records: documents that keep the facts of the case.';
    },
    save: () => {},
  };
}

describe('long-run bounded context and budgets (AG-017)', () => {
  it('keeps a small-model run with 30 documents bounded: capped checkpoints with citations, truncated closing note and milestones', async () => {
    const units = makeUnits(30);
    const job: LongJob = {
      id: 'lr-30', instruction: 'Summarise every document in plain words', units, results: {}, posted: [], status: 'running',
      conversationId: '', progressMessageId: '', startedAt: 0,
    };
    const prompts: string[] = [];
    const received: Array<{ system: string; user: string; label: string }> = [];
    const saved: LongJob[] = [];
    const deps = makeDeps({ prompts, received });
    const ended = await runLongJob(job, { ...deps, save: (next) => saved.push(next) });

    expect(ended.status).toBe('done');
    expect(ended.results.u0.summary).toMatch(/seven years/);
    // Checkpoints are bounded and keep references to the durable result, ledger step and source file.
    const context = ended.context!;
    expect(context.checkpoints.length).toBe(MAX_CONTEXT_CHECKPOINTS);
    expect(context.omittedCheckpoints).toBe(30 - MAX_CONTEXT_CHECKPOINTS);
    expect(context.omittedCitations).toHaveLength(30 - MAX_CONTEXT_CHECKPOINTS);
    const first = context.checkpoints[0];
    expect(first.truncated).toBe(true);
    expect(first.citations).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'result', id: 'lr-30:unit:u6', location: 'longrun:lr-30#unit:u6' }),
      expect.objectContaining({ kind: 'document', id: 'u6', location: '/docs/document-7.txt' }),
    ]));
    // Token and work counters are recorded; the run did not silently call the model without counting.
    expect(context.usage.modelCalls).toBeGreaterThan(0);
    expect(context.usage.modelCalls).toBeLessThanOrEqual(context.limits.maxModelCalls);
    expect(context.usage.estimatedTokens).toBeGreaterThan(0);
    expect(context.usage.energyUnits).toBe(context.usage.modelCalls);
    // Milestones are human-readable and bounded.
    expect(context.milestones.length).toBeLessThanOrEqual(MAX_MILESTONES);
    expect(context.milestones[0].label).toBe('Run started');
    expect(context.milestones.some((m) => m.label === 'Finished document-01.txt')).toBe(true);
    expect(context.milestones[context.milestones.length - 1].label).toBe('Run finished');
    // Prompts stay near the small model's budget and never include every full summary.
    const longest = Math.max(...prompts.map((p) => p.length));
    expect(longest).toBeLessThan(SMALL_BUDGET * 2.2);
    // The closing pass states that it left checkpoints out instead of claiming full coverage.
    const passLabels = ['Writing the overview', 'Checking the documents against each other', 'Writing the glossary'];
    const closing = received.filter((r) => passLabels.some((name) => r.label === name || r.label.startsWith(`${name}:`)));
    expect(closing.length).toBeGreaterThan(0);
    expect(received.some((r) => r.label === 'Writing the overview' && r.user.includes('Summaries:'))).toBe(true);
    expect(closing.some((r) => /Context budget note: \d+ of 30 document checkpoints were left out/.test(r.user))).toBe(true);
    expect(ended.overview).toMatch(/Note: this closing check used \d+ of 30 document checkpoints/);
    expect(ended.conflicts).toMatch(/Note: this closing check used \d+ of 30 document checkpoints/);
    // Every save carries the bounded context so a pause or crash keeps it.
    expect(saved.every((entry) => entry.context && entry.context.checkpoints.length <= MAX_CONTEXT_CHECKPOINTS)).toBe(true);
  });

  it('pauses before exceeding the model-call budget and never calls the model again', async () => {
    const units = makeUnits(6);
    const job: LongJob = {
      id: 'lr-budget-calls', instruction: 'Summarise', units, results: {}, posted: [], status: 'running',
      conversationId: '', progressMessageId: '', startedAt: 0,
    };
    const prompts: string[] = [];
    let calls = 0;
    const deps = makeDeps({
      prompts, received: [],
      overrideAsk: async () => { calls += 1; return 'A summary with enough words to be accepted by the engine.'; },
    });
    const ended = await runLongJob(job, { ...deps, limits: { maxModelCalls: 2 } });
    expect(calls).toBe(2);
    expect(ended.status).toBe('paused');
    expect(ended.note).toMatch(/budget of 2 model calls/);
    expect(ended.results.u0.summary).toBeTruthy();
    expect(ended.results.u1.summary).toBeTruthy();
    expect(ended.results.u2).toBeUndefined();
    expect(ended.context?.usage.modelCalls).toBe(2);
    expect(ended.context?.milestones[ended.context.milestones.length - 1].kind).toBe('budget');
    expect(ended.overview).toBeUndefined();
  });

  it('pauses before the first call when the estimated token budget is too small, and reports the reason', async () => {
    const job: LongJob = {
      id: 'lr-budget-tokens', instruction: 'Summarise', units: makeUnits(1), results: {}, posted: [], status: 'running',
      conversationId: '', progressMessageId: '', startedAt: 0,
    };
    let calls = 0;
    const deps = makeDeps({ prompts: [], received: [], overrideAsk: async () => { calls += 1; return 'A summary that is long enough to count.'; } });
    const ended = await runLongJob(job, { ...deps, limits: { tokenBudget: 5 } });
    expect(calls).toBe(0);
    expect(ended.status).toBe('paused');
    expect(ended.note).toMatch(/context budget of about 5 tokens \(estimated from characters\)/);
    expect(ended.context?.usage.modelCalls).toBe(0);
    expect(ended.context?.milestones.some((m) => m.kind === 'budget')).toBe(true);
  });

  it('resumes with the stored counters and checkpoints and does not redo finished work', async () => {
    const units = makeUnits(3);
    const job: LongJob = {
      id: 'lr-resume', instruction: 'Summarise', units, results: {}, posted: [], status: 'running',
      conversationId: '', progressMessageId: '', startedAt: 0,
    };
    let stop = false;
    const prompts: string[] = [];
    const base = makeDeps({ prompts, received: [] });
    const first = await runLongJob(job, {
      ...base, shouldStop: () => stop,
      onReceipt: (r) => { if (r.tool === 'model_summary' && r.ok) stop = true; },
    });
    expect(first.status).toBe('paused');
    expect(first.context?.checkpoints.length).toBe(1);
    const callsAfterFirst = first.context!.usage.modelCalls;
    const resumed = await runLongJob(first, { ...makeDeps({ prompts, received: [] }), limits: { tokenBudget: 100000, maxModelCalls: 100, energyUnits: 100 } });
    expect(resumed.status).toBe('done');
    expect(resumed.context!.usage.modelCalls).toBeGreaterThan(callsAfterFirst);
    expect(resumed.context!.checkpoints.map((c) => c.unitId)).toEqual(['u0', 'u1', 'u2']);
  });
});

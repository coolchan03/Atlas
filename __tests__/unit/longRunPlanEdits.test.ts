import { assertRunnablePlan, reviseLongRunPlan } from '../../src/longrun/planEdits';
import { reportMarkdown } from '../../src/longrun/format';
import type { LongJob, LongUnit } from '../../src/longrun/types';
const unit = (id: string): LongUnit => ({ id, name: id, path: id, chars: 100 });
const base: LongJob = {
  id: 'run', instruction: 'Original task', units: [unit('complete'), unit('pending')], status: 'paused',
  results: { complete: { summary: 'Completed result stays unchanged.' } }, posted: ['complete', 'overview'],
  overview: 'Old overview', closingPasses: ['overview'], reportPath: '/old.docx',
  sourceProjectIds: ['old-source'], conversationId: 'chat', progressMessageId: 'p', startedAt: 1,
};
it('edits future work and preserves the original scope of completed work', () => {
  const next = reviseLongRunPlan(base, { instruction: '  New task  ', removeUnitIds: ['pending'], pauseOnPowerPressure: true },
    { units: [unit('new')], sourceProjectIds: ['new-source'] });
  expect(next.instruction).toBe('New task');
  expect(next.units.map(u => u.id)).toEqual(['complete', 'new']);
  expect(next.results.complete).toEqual({ ...base.results.complete, instructionUsed: 'Original task' });
  expect(base.results.complete.instructionUsed).toBeUndefined();
  expect(next.sourceProjectIds).toEqual(['old-source', 'new-source']);
  expect(next.closingPasses).toBeUndefined();
  expect(next.overview).toBeUndefined();
  expect(next.reportPath).toBeUndefined();
  expect(next.posted).toEqual(['complete']);
  expect(next.pauseOnPowerPressure).toBe(true);
  expect(reportMarkdown(next)).toContain('Result produced under earlier instructions: Original task');
  const again = reviseLongRunPlan(next, { instruction: 'Third task' });
  expect(again.results.complete.instructionUsed).toBe('Original task');
});
it('preserves closing results and completed records when only power settings change', () => {
  const next = reviseLongRunPlan(base, { instruction: base.instruction, pauseOnPowerPressure: true });
  expect(next.results).toBe(base.results);
  expect(next.overview).toBe(base.overview);
});
it('rejects editing running or completed jobs, deleting completed results, and colliding IDs', () => {
  for (const status of ['running', 'done', 'cancelled'] as const)
    expect(() => reviseLongRunPlan({ ...base, status }, { instruction: 'new' })).toThrow('Pause');
  expect(() => reviseLongRunPlan(base, { instruction: 'new', removeUnitIds: ['complete'] })).toThrow('pending');
  expect(() => reviseLongRunPlan(base, { instruction: 'new' }, { units: [unit('complete')], sourceProjectIds: [] })).toThrow('ID');
});
it('allows incomplete saved drafts but not starting them', () => {
  const draft: LongJob = { ...base, savedDraft: true, instruction: '', units: [unit('pending')], results: {}, posted: [] };
  expect(reviseLongRunPlan(draft, { instruction: 'Draft task', removeUnitIds: ['pending'] }).units).toEqual([]);
  expect(() => assertRunnablePlan(draft)).toThrow('Say what');
  expect(() => assertRunnablePlan({ instruction: 'Draft task', units: [] })).toThrow('Choose');
  expect(() => reviseLongRunPlan(draft, { instruction: '', removeUnitIds: ['pending'] })).toThrow('Keep an instruction');
});

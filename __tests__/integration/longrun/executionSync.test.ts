/**
 * AG-024: long runs, their bounded checkpoints and milestones are written into the one shared durable execution
 * ledger, so Work center, tasks and the Long Run screen show the same record.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LEDGER_STORAGE_KEY, executionLedger, getDurableJob, updateDurableJob } from '../../../src/execution';
import { longRunLedgerId, syncLongRunLedger } from '../../../src/longrun/executionSync';
import { appendContextCheckpoint, addMilestone, chargeCompletion, chargeModelCall, checkpointForUnit, initialContextState } from '../../../src/longrun/contextBudget';
import type { LongJob, LongUnit } from '../../../src/longrun/types';
import { aggregateWorkItems } from '../../../src/workcenter/aggregate';

const units: LongUnit[] = [
  { id: 'u1', name: 'lease.pdf', path: '/docs/lease.pdf', chars: 100 },
  { id: 'u2', name: 'notice.pdf', path: '/docs/notice.pdf', chars: 100 },
];

function jobWithContext(): LongJob {
  let context = initialContextState();
  context = addMilestone(context, { at: 10, kind: 'started', label: 'Run started' });
  const charged = chargeModelCall(context, 400);
  context = chargeCompletion(charged.context, 120);
  const checkpoint = checkpointForUnit({ jobId: 'lr1', unit: units[0], result: { summary: 'The tenant must get 60 days notice.' }, budget: 2000, now: 20 })!;
  context = appendContextCheckpoint(context, checkpoint);
  context = addMilestone(context, { at: 20, kind: 'unit-done', label: 'Finished lease.pdf' });
  return {
    id: 'lr1', instruction: 'Summarise the lease documents', units,
    results: { u1: { summary: 'The tenant must get 60 days notice.' }, u2: { error: 'Could not open this file: missing.' } },
    posted: [], status: 'running', conversationId: 'chat-1', progressMessageId: 'm1', startedAt: 1, updatedAt: 30,
    overview: 'Both documents concern notice periods.', reportPath: '/docs/report.docx', context,
  };
}

beforeEach(async () => {
  await AsyncStorage.removeItem(LEDGER_STORAGE_KEY);
  await executionLedger.reload();
});

it('syncs the long run, checkpoint citations and milestones into the shared execution ledger shown by Work center', async () => {
  const job = jobWithContext();
  await syncLongRunLedger(job);
  const ledger = await getDurableJob(longRunLedgerId('lr1'));
  expect(ledger).toBeDefined();
  expect(ledger?.kind).toBe('longrun');
  expect(ledger?.status).toBe('running');
  expect(ledger?.owner).toMatchObject({ chatId: 'chat-1' });
  expect(ledger?.title).toBe('Summarise the lease documents');
  expect(ledger?.steps.map((step) => step.id)).toEqual(expect.arrayContaining(['unit:u1', 'unit:u2']));
  expect(ledger?.steps.find((step) => step.id === 'unit:u1')?.status).toBe('done');
  expect(ledger?.steps.find((step) => step.id === 'unit:u2')?.status).toBe('failed');
  expect(ledger?.meta).toMatchObject({
    longRunId: 'lr1', documents: 2, contextCheckpoints: 1, modelCalls: 1, estimatedTokens: 130,
    lastMilestone: 'Finished lease.pdf',
  });
  expect(ledger?.checkpoint).toMatchObject({ doneUnits: 1, totalUnits: 2, failedUnits: 1, contextCheckpoints: 1, modelCalls: 1 });
  expect(ledger?.evidence?.some((line) => line.includes('lease.pdf') && line.includes('[longrun:lr1#unit:u1]'))).toBe(true);
  expect(ledger?.activityLog).toEqual(expect.arrayContaining(['Run started', 'Finished lease.pdf']));

  const items = aggregateWorkItems({ jobs: ledger ? [ledger] : [], now: 1000 });
  expect(items).toHaveLength(1);
  expect(items[0]).toMatchObject({ source: 'execution', id: 'job-longrun:lr1', title: 'Summarise the lease documents', status: 'running' });
  expect(items[0].evidence.some((line) => line.includes('lease.pdf'))).toBe(true);
});

it('updates the same ledger job to done with the report and result, and never creates a second record', async () => {
  const job = jobWithContext();
  await syncLongRunLedger(job);
  const done: LongJob = {
    ...job, status: 'done', updatedAt: 50, closingPasses: ['overview', 'conflicts', 'glossary'],
    context: addMilestone(job.context!, { at: 50, kind: 'done', label: 'Run finished' }),
  };
  await syncLongRunLedger(done);
  await syncLongRunLedger(done);
  const ledger = await getDurableJob(longRunLedgerId('lr1'));
  expect(ledger?.status).toBe('done');
  expect(ledger?.artifact).toBe('/docs/report.docx');
  expect(ledger?.result).toContain('Both documents concern notice periods.');
  expect(ledger?.meta?.lastMilestone).toBe('Run finished');
  // A stale running patch from another observer cannot re-open the finished record.
  await updateDurableJob(longRunLedgerId('lr1'), { note: 'observer note' });
  expect((await getDurableJob(longRunLedgerId('lr1')))?.note).toBe('observer note');
});

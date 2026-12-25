/** Long runs keep structured receipts for reads and model attempts, and resume after a pause without redoing work. */
import { runLongJob } from '../../../src/longrun/engine';
import type { LongJob, LongUnit, RunDeps } from '../../../src/longrun/types';
import { runWithReceipt, type LongToolReceipt } from '../../../src/longrun/toolReceipts';

const units: LongUnit[] = [
  { id: 'u1', name: 'policy.txt', path: '/tmp/policy.txt', chars: 100 },
  { id: 'u2', name: 'notes.txt', path: '/tmp/notes.txt', chars: 100 },
];
const job: LongJob = { id: 'job-receipts', instruction: 'Summarise the documents', units, results: {}, posted: [], status: 'running', conversationId: '', progressMessageId: '', startedAt: 0 };

function deps(overrides: Partial<RunDeps>): RunDeps {
  return {
    budget: 4000,
    shouldStop: () => false,
    readText: async (unit) => `This is the full text of ${unit.name}, with enough characters to summarise.`,
    ask: async (_system, user) => user.includes('Document:') ? 'The document was reviewed and the key duty is recorded.' : 'Combined summary of all the documents with the main duties recorded.',
    save: () => {},
    ...overrides,
  };
}

it('records receipts for read + failed model attempt + successful retry', async () => {
  const receipts: LongToolReceipt[] = [];
  let attempts = 0;
  const ended = await runLongJob(job, deps({
    onReceipt: (r) => receipts.push(r),
    ask: async (_system, user) => {
      if (user.includes('Document:') && attempts++ === 0) throw new Error('Temporary model timeout');
      return user.includes('Document:') ? 'The document was reviewed and the key duty is recorded.' : 'Combined summary of all the documents with the main duties recorded.';
    },
  }));
  expect(ended.status).toBe('done');
  expect(ended.results.u1.summary).toContain('key duty');
  expect(ended.receipts?.some((r) => r.tool === 'read_document' && r.ok)).toBe(true);
  const summaries = ended.receipts?.filter((r) => r.tool === 'model_summary' && r.argsHash === receipts.find((x) => x.tool === 'model_summary')?.argsHash) ?? [];
  expect(summaries.map((r) => r.ok)).toEqual([false, true]);
  expect(ended.receipts?.some((r) => r.tool === 'model_closing_pass')).toBe(true);
  expect(receipts.length).toBeGreaterThanOrEqual(ended.receipts?.length ?? 0);
});

it('records a failed document read and carries on with the next document', async () => {
  const ended = await runLongJob(job, deps({
    readText: async (unit) => { if (unit.id === 'u1') throw new Error('File moved'); return `This is the full text of ${unit.name}, with enough characters to summarise.`; },
  }));
  expect(ended.status).toBe('done');
  expect(ended.results.u1.error).toMatch(/Could not open this file/);
  expect(ended.receipts?.[0]).toMatchObject({ tool: 'read_document', ok: false });
  expect(ended.receipts?.some((r) => r.tool === 'read_document' && r.ok)).toBe(true);
});

it('keeps receipts across a pause and resume without redoing finished documents', async () => {
  let stop = false;
  const reads: string[] = [];
  const first = await runLongJob(job, deps({
    shouldStop: () => stop,
    readText: async (unit) => { reads.push(unit.id); return `This is the full text of ${unit.name}, with enough characters to summarise.`; },
    onReceipt: (r) => { if (r.tool === 'model_summary' && r.ok) stop = true; },
  }));
  expect(first.status).toBe('paused');
  expect(first.results.u1?.summary).toBeTruthy();
  expect(first.results.u2).toBeUndefined();
  expect(reads).toEqual(['u1']);
  const firstReceipts = first.receipts?.length ?? 0;

  const resumed = await runLongJob(first, deps({
    readText: async (unit) => { reads.push(unit.id); return `This is the full text of ${unit.name}, with enough characters to summarise.`; },
  }));
  expect(resumed.status).toBe('done');
  expect(resumed.results.u2?.summary).toBeTruthy();
  expect(reads).toEqual(['u1', 'u2']);
  expect(resumed.receipts?.length ?? 0).toBeGreaterThan(firstReceipts);
  expect(resumed.receipts?.slice(0, firstReceipts)).toEqual(first.receipts);
});

it('classifies timeout, missing target, permission, needs-person and incomplete tool receipts', async () => {
  const receipts: LongToolReceipt[] = [];
  const record = (r: LongToolReceipt) => receipts.push(r);
  const timeout = runWithReceipt({
    tool: 'read_document', args: { path: 'a.pdf' }, permission: () => true, timeoutMs: 5, onReceipt: record,
    run: () => new Promise<string>(() => { /* never resolves before the timeout */ }),
  });
  await expect(timeout).rejects.toMatchObject({ code: 'STEP_TIMEOUT' });
  expect(receipts[receipts.length - 1]).toMatchObject({ ok: false, failureClass: 'timed_out' });

  const missing = runWithReceipt({
    tool: 'read_document', args: { path: 'missing.pdf' }, permission: () => true, onReceipt: record,
    run: async () => { throw new Error('File not found: missing.pdf'); },
  });
  await expect(missing).rejects.toThrow('File not found');
  expect(receipts[receipts.length - 1]).toMatchObject({ ok: false, failureClass: 'not_found' });

  const revoked = runWithReceipt({ tool: 'send_email', args: {}, permission: () => false, onReceipt: record, run: async () => 'sent' });
  await expect(revoked).rejects.toMatchObject({ code: 'PERMISSION_REVOKED' });
  expect(receipts[receipts.length - 1]).toMatchObject({ ok: false, permission: 'revoked', failureClass: 'permission_denied' });

  const needsPerson = runWithReceipt({
    tool: 'send_email', args: {}, permission: () => true, irreversible: true, approval: () => false, onReceipt: record, run: async () => 'sent',
  });
  await expect(needsPerson).rejects.toMatchObject({ code: 'APPROVAL_REQUIRED' });
  expect(receipts[receipts.length - 1]).toMatchObject({ ok: false, permission: 'approval_required', failureClass: 'needs_user' });

  const partial = runWithReceipt({
    tool: 'write_files', args: {}, permission: () => true, onReceipt: record, run: async () => 'wrote 2 of 4',
    verify: () => ({ verified: false, detail: 'Partially completed: 2 of 4 files were saved.' }),
  });
  await expect(partial).rejects.toMatchObject({ code: 'OUTCOME_NOT_VERIFIED' });
  expect(receipts[receipts.length - 1]).toMatchObject({ ok: false, failureClass: 'incomplete' });
});

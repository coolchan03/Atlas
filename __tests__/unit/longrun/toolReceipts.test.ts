/** Long-run guard receipts: revoked permission, timeout, human approval and failure-then-recovery. */
import { LongRunPermissionError, runWithReceipt, receiptHash, type LongToolReceipt } from '../../../src/longrun/toolReceipts';

const base = { tool: 'summarise_document', args: { unitId: 'u1', token: 'do-not-log-this' }, summarize: (r: { summary: string }) => r.summary };

it('records a structured success receipt with hashes, no raw arguments or secrets', async () => {
  const receipts: LongToolReceipt[] = [];
  const { result, receipt } = await runWithReceipt({ ...base, permission: () => true, run: async () => ({ summary: 'Audit fee is 43210 pounds.' }), onReceipt: (r) => receipts.push(r) });
  expect(result?.summary).toContain('43210');
  expect(receipt.ok).toBe(true);
  expect(receipt.permission).toBe('granted');
  expect(receipt.argsHash).toBe(receiptHash(base.args));
  expect(receipt.resultHash).toMatch(/^[a-f0-9]{8}$/);
  expect(receipt.summary).toContain('43210');
  expect(JSON.stringify(receipts)).not.toContain('do-not-log-this');
  expect(receipts).toHaveLength(1);
});

it('stops the next call after permission is revoked mid-run and emits a revoked receipt', async () => {
  let allowed = true;
  const receipts: LongToolReceipt[] = [];
  const permission = () => allowed;
  const first = await runWithReceipt({ ...base, permission, run: async () => ({ summary: 'first' }), onReceipt: (r) => receipts.push(r) });
  expect(first.receipt.ok).toBe(true);
  allowed = false;
  let ran = false;
  await expect(runWithReceipt({ ...base, permission, run: async () => { ran = true; return { summary: 'second' }; }, onReceipt: (r) => receipts.push(r) }))
    .rejects.toMatchObject({ code: 'PERMISSION_REVOKED' });
  expect(ran).toBe(false);
  expect(receipts.map((r) => [r.ok, r.permission])).toEqual([[true, 'granted'], [false, 'revoked']]);
});

it('stops a timed-out step and records the failure instead of hanging', async () => {
  const receipts: LongToolReceipt[] = [];
  await expect(runWithReceipt({ ...base, permission: () => true, timeoutMs: 5, run: () => new Promise<{ summary: string }>(() => {}), onReceipt: (r) => receipts.push(r) }))
    .rejects.toMatchObject({ code: 'STEP_TIMEOUT' });
  expect(receipts[0].ok).toBe(false);
  expect(receipts[0].summary).toMatch(/ran out of time/);
});

it('requires explicit human approval for an irreversible action', async () => {
  const receipts: LongToolReceipt[] = [];
  const irreversible = { ...base, permission: () => true, irreversible: true };
  await expect(runWithReceipt({ ...irreversible, approval: () => false, run: async () => ({ summary: 'posted' }), onReceipt: (r) => receipts.push(r) }))
    .rejects.toMatchObject({ code: 'APPROVAL_REQUIRED' });
  expect(receipts[0]).toMatchObject({ ok: false, permission: 'approval_required' });
  const approved = await runWithReceipt({ ...irreversible, approval: () => true, run: async () => ({ summary: 'posted' }), onReceipt: (r) => receipts.push(r) });
  expect(approved.receipt.ok).toBe(true);
  expect(approved.receipt.permission).toBe('granted');
});

it('records a failed attempt and a later successful retry', async () => {
  const receipts: LongToolReceipt[] = [];
  const permission = () => true;
  await expect(runWithReceipt({ ...base, permission, run: async () => { throw new Error('Temporary model timeout'); }, onReceipt: (r) => receipts.push(r) })).rejects.toThrow('Temporary');
  const retried = await runWithReceipt({ ...base, permission, run: async () => ({ summary: 'Recovered summary for the document.' }), onReceipt: (r) => receipts.push(r) });
  expect(retried.receipt.ok).toBe(true);
  expect(receipts).toHaveLength(2);
  expect(receipts[0]).toMatchObject({ ok: false });
  expect(receipts[1]).toMatchObject({ ok: true });
  expect(new LongRunPermissionError('x', 'X').code).toBe('X');
});

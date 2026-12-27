/** A timed-out feature check stops its model probe, waits for it, and the next check starts clean. */
jest.mock('../../../src/services/tools/toolApprovals', () => ({ useToolApprovals: { getState: () => ({ allowForChat: jest.fn(), revokeForChat: jest.fn() }) } }));
jest.mock('../../../src/services/tools/toolAudit', () => ({ useToolAudit: { getState: () => ({ forgetChat: jest.fn() }) } }));
jest.mock('../../../src/stores/chatStore', () => ({ useChatStore: { getState: () => ({ setIsThinking: jest.fn() }) } }));
const mockStopGeneration = jest.fn(async () => undefined);
jest.mock('../../../src/services/llm', () => ({ llmService: { isModelLoaded: () => true, stopGeneration: () => mockStopGeneration() } }));
jest.mock('../../../src/services/litert', () => ({ liteRTService: { isModelLoaded: () => false, stopGeneration: jest.fn(async () => undefined) } }));
jest.mock('../../../src/services/engines', () => ({ isRemoteTextModelActive: () => false }));
let abortSeen = false;
const mockInner = jest.fn(async (ctx: { isAborted: () => boolean }) => {
  while (!ctx.isAborted()) await new Promise((resolve) => setTimeout(resolve, 2));
  abortSeen = true;
  return { interrupted: true };
});
jest.mock('../../../src/services/generationToolLoop', () => ({
  runToolLoop: (ctx: { isAborted: () => boolean }) => mockInner(ctx),
}));

import { runChecks } from '../../../src/diagnostics/selfCheck';
import { qualityChecks } from '../../../src/diagnostics/qualityChecks';
import { hasActiveProbes } from '../../../src/diagnostics/probeControl';

it('aborts a timed-out model probe, waits for it to stop, and then runs the next check', async () => {
  const checks = qualityChecks();
  const probeCheck = checks.find((c) => c.id === 'model')!;
  const probe = { ...probeCheck, timeoutMs: 30 };
  const order: string[] = [];
  const results = await runChecks([
    { ...probe, run: async () => { order.push('probe-start'); return probe.run(); } },
    { id: 'next', name: 'next', run: async () => { order.push('next-start'); return { status: 'pass', detail: 'ok' }; } },
  ]);
  expect(order).toEqual(['probe-start', 'next-start']);
  expect(results[0].status).toBe('fail');
  expect(results[0].detail).toMatch(/no answer after/);
  expect(results[1].status).toBe('pass');
  expect(mockStopGeneration).toHaveBeenCalled();
  expect(hasActiveProbes()).toBe(false);
  expect(abortSeen).toBe(true);
}, 10000);

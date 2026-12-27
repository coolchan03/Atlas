/** Audit A03: harmless representative action, typed result, independent postcondition and evidence receipt. */
import {
  ACCEPTANCE_TOOL_PROBES, blockedReceipt, buildToolProbe, notApplicableReceipt, runProbe, runSkillReadiness,
  runToolReadiness, type ProbeExecutor,
} from '../../../src/acceptance/probes';
import { skillReceiptMap, useAcceptanceStore } from '../../../src/acceptance/store';
import { evaluateSkillHealth } from '../../../src/skills/skillHealth';
import type { ParsedSkill } from '../../../src/skills/parseSkill';
import '../../../src/services/tools/registry';

const calc = (value: unknown, type = 'string', ok = true): ProbeExecutor =>
  jest.fn(async () => ({ ok, type, value }));

const skill = (over: Partial<ParsedSkill> & { name: string }): ParsedSkill => ({
  description: 'Run the workflow.', body: 'Follow the steps.', userInvocable: true, needs: [], license: 'MIT', ...over,
});

describe('acceptance probes and receipts', () => {
  it('passes only when the typed result and independent postcondition pass', async () => {
    const receipt = await runToolReadiness({ toolId: 'calculator', execute: calc('2 + 2 = 4') });
    expect(receipt.status).toBe('pass');
    expect(receipt.kind).toBe('tool');
    expect(receipt.targetId).toBe('calculator');
    expect(receipt.resultType).toBe('string');
    expect(receipt.postcondition).toMatchObject({ id: 'calculator-sum', passed: true });
    expect(receipt.evidence.executed).toBe(true);
    expect(Date.parse(receipt.startedAt)).toBeLessThanOrEqual(Date.parse(receipt.finishedAt));
    expect(receipt.id).toBeTruthy();
  });

  it('fails on a wrong typed result, a wrong value, a thrown error and cancellation', async () => {
    const wrongType = await runToolReadiness({ toolId: 'calculator', execute: calc(4, 'number') });
    expect(wrongType.status).toBe('fail');
    expect(wrongType.error).toMatch(/Expected result type string/);

    const wrongSum = await runToolReadiness({ toolId: 'calculator', execute: calc('2 + 2 = 5') });
    expect(wrongSum.status).toBe('fail');
    expect(wrongSum.postcondition.passed).toBe(false);
    expect(wrongSum.evidence.executed).toBe(true);

    const thrown = await runToolReadiness({ toolId: 'calculator', execute: jest.fn(async () => { throw new Error('backend failed'); }) });
    expect(thrown.status).toBe('fail');
    expect(thrown.error).toBe('backend failed');

    const controller = new AbortController();
    controller.abort();
    const probe = buildToolProbe({ toolId: 'calculator', execute: calc('2 + 2 = 4') })!;
    const cancelled = await runProbe(probe, { signal: controller.signal });
    expect(cancelled.status).toBe('fail');
    expect(cancelled.cancelled).toBe(true);
    expect(cancelled.evidence.note).toMatch(/Cancelled/);
  });

  it('records an ok:false result as a failure and never pass', async () => {
    const failed = await runToolReadiness({
      toolId: 'get_current_datetime', execute: jest.fn(async () => ({ ok: false, type: 'string', error: 'time unavailable' })),
    });
    expect(failed.status).toBe('fail');
    expect(failed.error).toBe('time unavailable');
    expect(ACCEPTANCE_TOOL_PROBES.get_current_datetime.postcondition.verify({ ok: true, type: 'string', value: 'ISO 8601: 2026-12-26T10:00:00.000Z' }).passed).toBe(true);
  });

  it('fails closed for an unregistered tool and for ready skills without a supplied action', async () => {
    const unknown = await runToolReadiness({ toolId: 'made_up_tool', execute: calc('ok') });
    expect(unknown.status).toBe('blocked');
    expect(unknown.evidence.executed).toBe(false);
    expect(unknown.postcondition.passed).toBe(false);

    const readySkill = skill({ name: 'node-runner', body: 'Run node.', needs: ['node'] });
    const blocked = await runSkillReadiness({
      skill: readySkill, runtime: { availablePrograms: ['node'], platform: 'windows', approvedActions: ['execute'], model: { parameterBillions: 7, contextTokens: 8192, tier: 'medium' } },
    });
    expect(blocked.status).toBe('blocked');
    expect(blocked.error).toMatch(/No harmless representative action/);
  });

  it('marks a recipe as not applicable and a script skill as blocked, never pass', async () => {
    const recipe = await runSkillReadiness({ skill: skill({ name: 'recipe' }) });
    expect(recipe.status).toBe('not-applicable');
    expect(recipe.evidence.executed).toBe(false);
    expect(recipe.postcondition.passed).toBe(true);

    const script = await runSkillReadiness({ skill: skill({ name: 'scripted', body: 'Run scripts/fetch.py.' }) });
    expect(script.status).toBe('blocked');
    expect(script.error).toMatch(/script/i);
    expect(blockedReceipt({ kind: 'tool', targetId: 'x', action: 'test', reason: 'missing' }).status).toBe('blocked');
    expect(notApplicableReceipt({ kind: 'skill', targetId: 'x', action: 'test', reason: 'recipe' }).status).toBe('not-applicable');
  });

  it('passes a ready skill only with a supplied action and independent postcondition', async () => {
    const s = skill({ name: 'node-runner', body: 'Run node.', needs: ['node'] });
    const runtime = { availablePrograms: ['node'], platform: 'windows', approvedActions: ['execute'], model: { parameterBillions: 7, contextTokens: 8192, tier: 'medium' as const } };
    const passed = await runSkillReadiness({
      skill: s, runtime, action: 'Run node --version',
      execute: async () => ({ ok: true, type: 'string', value: 'v22.0.0' }),
      expectedType: 'string',
      postcondition: { id: 'node-version', description: 'Version starts with v', verify: (result) => ({ passed: typeof result.value === 'string' && result.value.startsWith('v'), detail: 'checked version' }) },
    });
    expect(passed.status).toBe('pass');
  });

  it('stores, exports and maps receipts into skill health without faking a pass', () => {
    useAcceptanceStore.setState({ receipts: [] });
    const recipeBlocked = blockedReceipt({ kind: 'skill', targetId: 'scripted', action: 'run', reason: 'needs script' });
    const recipe = blockedReceipt({ kind: 'skill', targetId: 'plain', action: 'run', reason: 'not run' });
    useAcceptanceStore.getState().record(recipeBlocked);
    useAcceptanceStore.getState().record(recipe);
    expect(useAcceptanceStore.getState().latestFor('skill', 'scripted')).toBe(recipeBlocked);
    expect(JSON.parse(useAcceptanceStore.getState().exportReceipts()).receipts).toHaveLength(2);
    const map = skillReceiptMap(useAcceptanceStore.getState().receipts);
    expect(map.scripted).toMatchObject({ status: 'not-run', detail: 'needs script' });
    const health = evaluateSkillHealth(skill({ name: 'scripted', body: 'Run scripts/fetch.py.' }), { receipts: map });
    expect(health.verifiedLive).toBe(false);
    useAcceptanceStore.setState({ receipts: [] });
  });
});

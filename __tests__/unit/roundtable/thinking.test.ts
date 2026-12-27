import {
  EFFORT_LABEL, effortBudget, normalizeRoleThinking, resolveRoleRequest, roleThinkingSetting,
} from '../../../src/roundtable/thinking';

it('keeps only valid per-role efforts and treats unset roles as off', () => {
  expect(normalizeRoleThinking({ pro: 'high', con: 'off', judge: 'bogus', bad: 3 })).toEqual({ pro: 'high' });
  expect(normalizeRoleThinking(null)).toEqual({});
  expect(roleThinkingSetting({ pro: 'high' }, 'pro')).toEqual({ effort: 'high', budgetTokens: 2048 });
  expect(roleThinkingSetting({ pro: 'high' }, 'con')).toEqual({ effort: 'off', budgetTokens: 0 });
  expect(EFFORT_LABEL).toMatchObject({ off: 'Off', low: 'Low', medium: 'Medium', high: 'High' });
  expect(effortBudget('low')).toBe(512);
  expect(effortBudget('medium')).toBe(1024);
});

it('applies thinking only when the model supports it and reports unsupported as off with a reason', () => {
  const applied = resolveRoleRequest({ pro: 'medium' }, 'pro', { engine: 'llama', supportsNative: true });
  expect(applied.status).toBe('applied');
  expect(applied.request).toMatchObject({ disableThinking: false, reasoningEffort: 'medium', thinkingBudget: 1024, maxTokens: 1024 });
  expect(applied.options).toMatchObject({ disableThinking: false, maxTokens: 1024, reasoningEffort: 'medium', thinkingBudget: 1024 });

  const unsupported = resolveRoleRequest({ pro: 'high' }, 'pro', { engine: 'llama', supportsNative: false });
  expect(unsupported.status).toBe('unsupported');
  expect(unsupported.request.disableThinking).toBe(true);
  expect(unsupported.request.reason).toMatch(/does not support/);
  expect(unsupported.options).toEqual({ disableThinking: true });

  const litert = resolveRoleRequest({ pro: 'high' }, 'pro', { engine: 'litert' });
  expect(litert.status).toBe('unsupported');
  expect(litert.request.disableThinking).toBe(true);
  expect(litert.request.reason).toMatch(/LiteRT/);

  const off = resolveRoleRequest({ pro: 'high' }, 'con', { engine: 'llama', supportsNative: true });
  expect(off.status).toBe('off');
  expect(off.request.disableThinking).toBe(true);
});

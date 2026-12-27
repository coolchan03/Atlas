import {
  MAX_THINKING_BUDGET, MIN_THINKING_BUDGET, clampThinkingBudget, defaultThinkingSetting, normalizeThinkingSetting,
  resolveThinkingRequest, thinkingCapabilities, thinkingGenerationOptions,
} from '../../../src/learning/roleThinking';

it('normalizes each role setting and clamps its token budget', () => {
  expect(defaultThinkingSetting()).toEqual({ effort: 'off', budgetTokens: 1024 });
  expect(normalizeThinkingSetting({ effort: 'high', budgetTokens: 10 })).toEqual({ effort: 'high', budgetTokens: MIN_THINKING_BUDGET });
  expect(normalizeThinkingSetting({ effort: 'medium', budgetTokens: 999999 })).toEqual({ effort: 'medium', budgetTokens: MAX_THINKING_BUDGET });
  expect(normalizeThinkingSetting({ effort: 'bogus', budgetTokens: 'nope' })).toEqual({ effort: 'off', budgetTokens: 1024 });
  expect(clampThinkingBudget(1500)).toBe(1500);
});

it('reports LiteRT and non-thinking llama models as unsupported and fails closed', () => {
  const litert = thinkingCapabilities({ engine: 'litert' });
  expect(litert).toMatchObject({ backend: 'litert', supported: false, checked: true });
  expect(litert.reason).toMatch(/LiteRT/);

  const noThinking = thinkingCapabilities({ engine: 'llama', supportsNative: false });
  expect(noThinking).toMatchObject({ backend: 'llama', supported: false, checked: true });
  const request = resolveThinkingRequest({ effort: 'high', budgetTokens: 2048 }, noThinking);
  expect(request).toMatchObject({ status: 'unsupported', applied: false, disableThinking: true });
  expect(request.reason).toMatch(/does not support/);
  expect(thinkingGenerationOptions(request)).toEqual({ disableThinking: true });
});

it('applies independent effort and budget options only for a supported model', () => {
  const caps = thinkingCapabilities({ engine: 'llama', supportsNative: true });
  expect(caps).toMatchObject({ supported: true, checked: true });
  const off = resolveThinkingRequest({ effort: 'off', budgetTokens: 2048 }, caps);
  expect(off).toMatchObject({ status: 'off', applied: false, disableThinking: true });
  expect(thinkingGenerationOptions(off)).toEqual({ disableThinking: true });

  const request = resolveThinkingRequest({ effort: 'medium', budgetTokens: 1536 }, caps);
  expect(request).toMatchObject({ status: 'applied', applied: true, disableThinking: false, maxTokens: 1536, reasoningEffort: 'medium', thinkingBudget: 1536 });
  expect(thinkingGenerationOptions(request)).toEqual({ disableThinking: false, maxTokens: 1536, reasoningEffort: 'medium', thinkingBudget: 1536 });
});

it('marks model support as unchecked before the model loads and never assumes support', () => {
  const unknown = thinkingCapabilities({ engine: 'llama' });
  expect(unknown).toMatchObject({ supported: false, checked: false });
  expect(resolveThinkingRequest({ effort: 'low', budgetTokens: 512 }, unknown).status).toBe('unsupported');
  expect(thinkingCapabilities({}).checked).toBe(false);
});

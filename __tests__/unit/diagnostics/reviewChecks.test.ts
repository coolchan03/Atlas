jest.mock('../../../src/services/llm', () => ({ llmService: { isModelLoaded: jest.fn(() => false) } }));
jest.mock('../../../src/services/litert', () => ({ liteRTService: { isModelLoaded: jest.fn(() => false) } }));
jest.mock('../../../src/services/engines', () => ({ isRemoteTextModelActive: jest.fn(() => false) }));
jest.mock('../../../src/services/generationToolLoop', () => ({ runToolLoop: jest.fn() }));

import { reviewChecks } from '../../../src/diagnostics/reviewChecks';
import { runChecks } from '../../../src/diagnostics/selfCheck';
import { runToolLoop } from '../../../src/services/generationToolLoop';

it('lists the overnight review checks in order', () => {
  expect(reviewChecks().map((check) => check.id)).toEqual([
    'review-instructions', 'review-honesty', 'review-reading', 'review-writing', 'review-science',
    'review-datetime', 'review-memory', 'review-files', 'review-web-search', 'review-read-url',
  ]);
});

it('skips every review check when no model is loaded and calls no tool loop', async () => {
  const results = await runChecks(reviewChecks());
  expect(results).toHaveLength(10);
  expect(results.every((result) => result.status === 'skip')).toBe(true);
  expect(results.every((result) => /No model is loaded/.test(result.detail))).toBe(true);
  expect(runToolLoop).not.toHaveBeenCalled();
});

it('gives each review check a long timeout for overnight runs', () => {
  expect(reviewChecks().every((check) => check.timeoutMs === 180_000)).toBe(true);
});

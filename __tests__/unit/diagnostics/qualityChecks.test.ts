jest.mock('../../../src/services/llm', () => ({ llmService: { isModelLoaded: jest.fn(() => false) } }));
jest.mock('../../../src/services/litert', () => ({ liteRTService: { isModelLoaded: jest.fn(() => false) } }));
jest.mock('../../../src/services/engines', () => ({ isRemoteTextModelActive: jest.fn(() => false) }));
jest.mock('../../../src/windowsHost/host', () => ({ desktopExtrasAvailable: jest.fn(() => false) }));
jest.mock('../../../src/services/generationToolLoop', () => ({ runToolLoop: jest.fn() }));

import { qualityChecks } from '../../../src/diagnostics/qualityChecks';
import { runChecks } from '../../../src/diagnostics/selfCheck';
import { runToolLoop } from '../../../src/services/generationToolLoop';

it('lists the model-driven feature checks in order', () => {
  expect(qualityChecks().map((check) => check.id)).toEqual([
    'model', 'coding-run', 'coding-tests', 'coding-agent', 'tools', 'agent-switch', 'steps', 'book', 'agent-activity', 'browser-control',
  ]);
});

it('skips every model-driven check when no model is loaded and calls no tool loop', async () => {
  const results = await runChecks(qualityChecks());
  expect(results).toHaveLength(10);
  expect(results.every((result) => result.status === 'skip')).toBe(true);
  expect(results.every((result) => /No model is loaded/.test(result.detail))).toBe(true);
  expect(runToolLoop).not.toHaveBeenCalled();
});

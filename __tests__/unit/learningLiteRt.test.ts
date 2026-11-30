const mockAsk = jest.fn(async (_s: string, _u: string) => 'answer from LiteRT');
const mockLoadText = jest.fn(async (_id: string) => undefined);
const mockGenerate = jest.fn(async () => 'llama answer');
jest.mock('../../src/study/engine', () => ({ askModel: (s: string, u: string) => mockAsk(s, u) }));
jest.mock('../../src/services/litert', () => ({ liteRTService: { isModelLoaded: () => true } }));
jest.mock('../../src/services/activeModelService', () => ({ activeModelService: { loadTextModel: (id: string) => mockLoadText(id) } }));
jest.mock('../../src/services/llm', () => ({ llmService: {
  isModelLoaded: () => false, isCurrentlyGenerating: () => false, generateResponse: () => mockGenerate(),
  getPerformanceSettings: () => ({ contextLength: 4096 }),
} }));

import { modelAsker } from '../../src/knowledge/model';
import { liteRtOnly } from '../../src/services/llmJobQueue';

describe('background jobs with a LiteRT model loaded', () => {
  it('use the loaded LiteRT model and never load a second copy of the active model', async () => {
    expect(liteRtOnly()).toBe(true);
    const out = await modelAsker()('system', 'question');
    expect(out).toBe('answer from LiteRT');
    expect(mockLoadText).not.toHaveBeenCalled();
    expect(mockGenerate).not.toHaveBeenCalled();
  });
});

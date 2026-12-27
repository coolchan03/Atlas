/**
 * Integration: a finished Deep Research chat reply gets the deterministic source list and citation audit appended,
 * even when the model omits its own bibliography. The research search is faked; the chat store and generation
 * finalization are real.
 */
import { installNativeBoundary, GB } from '../../harness/nativeBoundary';
import { makeGenDeps } from '../../harness/genDeps';

jest.mock('../../../src/services/deepResearch', () => {
  const actual = jest.requireActual('../../../src/services/deepResearch');
  return { ...actual, buildDeepResearchBrief: jest.fn() };
});

describe('Deep Research chat answer evidence', () => {
  it('adds the source list and citation check to the saved assistant reply', async () => {
    const boundary = installNativeBoundary({ llama: true, fs: true, ram: { platform: 'android', totalBytes: 12 * GB, availBytes: 8 * GB } });
    const { llmService } = require('../../../src/services/llm');
    const { hardwareService } = require('../../../src/services/hardware');
    const { startGenerationFn } = require('../../../src/screens/ChatScreen/useChatGenerationActions');
    const { useChatStore } = require('../../../src/stores');
    const { buildDeepResearchBrief } = require('../../../src/services/deepResearch');

    boundary.fs!.seedFile('/models/small.gguf', 500 * 1024 * 1024);
    await hardwareService.refreshMemoryInfo();
    await llmService.loadModel('/models/small.gguf');

    buildDeepResearchBrief.mockResolvedValue({
      context: 'SOURCES:\n[1] Official report\nURL: https://gov.example.org/report\nExcerpt: The fee is 20 percent.',
      sources: [{
        id: 1, title: 'Official report', url: 'https://gov.example.org/report',
        excerpt: 'The fee is 20 percent.', evidenceType: 'webpage',
        publishedAt: '2026-11-02', retrievedAt: '2026-12-24T10:00:00.000Z',
      }],
    });

    const convId = useChatStore.getState().createConversation('txt', 'Research');
    useChatStore.getState().addMessage(convId, { role: 'user', content: 'What is the fee?' });
    boundary.llama!.calls.completion.length = 0;
    boundary.llama!.scriptCompletion({ text: 'The fee is 20 percent [1].' });
    const { deps } = makeGenDeps({ activeConversationId: convId, researchMode: true, researchDepth: 'deep' });
    await startGenerationFn(deps, { targetConversationId: convId, messageText: 'What is the fee?', setDebugInfo: () => {} });

    const conversation = useChatStore.getState().conversations.find((c: { id: string }) => c.id === convId);
    const reply = conversation.messages[conversation.messages.length - 1];
    expect(reply.role).toBe('assistant');
    expect(reply.content).toContain('The fee is 20 percent [1].');
    expect(reply.content).toContain('## Sources and evidence');
    expect(reply.content).toContain('[1] Official report <https://gov.example.org/report> — Full page read; published 2026-11-02; retrieved 2026-12-24');
    expect(reply.content).toContain('Cited sources: [1].');
  });
});

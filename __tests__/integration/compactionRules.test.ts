/**
 * Compaction rules by project type: a therapy chat is not compacted without a yes, and a story
 * project without a story bible is not compacted. The model and the document index are faked at
 * their boundaries; the chat store and the compaction service are real.
 */

const mockProjectDocs: { name: string }[] = [];

jest.mock('../../src/services/llm', () => ({
  llmService: {
    getPerformanceSettings: () => ({ contextLength: 4096 }),
    generateWithMaxTokens: jest.fn(() => Promise.resolve('Short summary of the talk.')),
    clearKVCache: jest.fn(() => Promise.resolve()),
    getTokenCount: jest.fn((text: string) => Promise.resolve(Math.ceil(text.length / 4))),
  },
}));

jest.mock('../../src/services/rag/database', () => ({
  ragDatabase: { getDocumentsByProject: jest.fn(() => mockProjectDocs.map((d, i) => ({ id: i, ...d }))) },
}));

jest.mock('../../src/utils/logger', () => ({
  __esModule: true,
  default: { log: jest.fn(), error: jest.fn(), warn: jest.fn(), info: jest.fn(), debug: jest.fn() },
}));

import { useChatStore } from '../../src/stores/chatStore';
import { useProjectStore } from '../../src/stores/projectStore';
import { contextCompactionService } from '../../src/services/contextCompaction';
import { llmService } from '../../src/services/llm';

const messages = (n: number) => Array.from({ length: n }, (_, i) => ({
  id: `m${i}`, role: i % 2 ? 'assistant' : 'user', content: `Message ${i} with some words in it.`, timestamp: i,
}));

function seedChat(agentId: string | null, projectId?: string) {
  useChatStore.setState({
    conversations: [{ id: 'c1', title: 'Chat', messages: messages(14), agentId, projectId, createdAt: 0, updatedAt: 0 } as any],
  });
}

describe('compaction rules by project type', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockProjectDocs.length = 0;
    useProjectStore.setState({ projects: [{ id: 'p1', name: 'Novel', defaultAgentId: 'writer', createdAt: 0, updatedAt: 0 }] } as any);
    seedChat(null);
  });

  it('does not compact a therapy chat without an explicit yes', async () => {
    seedChat('counselor');

    expect(await contextCompactionService.compactNow('c1', 4)).toBe(false);
    expect(useChatStore.getState().conversations[0].compactionSummary).toBeUndefined();
    expect(llmService.generateWithMaxTokens).not.toHaveBeenCalled();

    expect(await contextCompactionService.compactNow('c1', 4, true)).toBe(true);
    expect(useChatStore.getState().conversations[0].compactionSummary).toBe('Short summary of the talk.');
  });

  it('does not compact a story project chat until it has a story bible and a running summary', async () => {
    seedChat(null, 'p1');
    mockProjectDocs.push({ name: 'Chapter 1' });

    expect(await contextCompactionService.compactNow('c1', 4)).toBe(false);
    expect(useChatStore.getState().conversations[0].compactionSummary).toBeUndefined();
    expect(contextCompactionService.refusalReason('c1', false)).toMatch(/story bible/);

    mockProjectDocs.push({ name: 'Story bible' }, { name: 'Running summary' });
    expect(await contextCompactionService.compactNow('c1', 4)).toBe(true);
  });
});

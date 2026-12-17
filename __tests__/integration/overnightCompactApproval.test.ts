/**
 * Overnight chat selection: an overnight run suggests which chats to compact, and nothing changes
 * until the person approves the list. The model and the document index are faked at their boundaries.
 */

jest.mock('../../src/services/llm', () => ({
  llmService: {
    getPerformanceSettings: () => ({ contextLength: 4096 }),
    generateWithMaxTokens: jest.fn(() => Promise.resolve('Summary of the long chat.')),
    clearKVCache: jest.fn(() => Promise.resolve()),
    getTokenCount: jest.fn((text: string) => Promise.resolve(Math.ceil(text.length / 4))),
  },
}));

jest.mock('../../src/services/rag/database', () => ({
  ragDatabase: { getDocumentsByProject: jest.fn(() => []) },
}));

jest.mock('../../src/utils/logger', () => ({
  __esModule: true,
  default: { log: jest.fn(), error: jest.fn(), warn: jest.fn(), info: jest.fn(), debug: jest.fn() },
}));

import { useChatStore } from '../../src/stores/chatStore';
import { approveCompactions, proposeCompactions, pruneCompactionProposal, useCompactionProposal } from '../../src/overnight/compactionProposal';
import { runOvernight, type OvernightActions } from '../../src/overnight/overnight';
import { useOvernight } from '../../src/overnight/overnight';

const longChat = {
  id: 'long', title: 'Long chat', agentId: null, createdAt: 0, updatedAt: 0,
  messages: Array.from({ length: 16 }, (_, i) => ({ id: `m${i}`, role: i % 2 ? 'assistant' : 'user', content: `Line ${i} of the talk.`, timestamp: i })),
};

const neverCalled = () => Promise.reject(new Error('not part of this plan'));
const actions: OvernightActions = {
  briefing: neverCalled, course: neverCalled, longRun: neverCalled, summaries: neverCalled, vacation: neverCalled,
  compact: () => Promise.resolve(proposeCompactions()),
  stopStep: () => undefined,
} as unknown as OvernightActions;

describe('overnight chat selection', () => {
  beforeEach(() => {
    useChatStore.setState({ conversations: [longChat as any] });
    useCompactionProposal.setState({ chatIds: null });
  });

  it('suggests a chat overnight and changes nothing until the person approves it', async () => {
    await runOvernight([{ id: 'compact-chats', kind: 'compact', label: 'Suggest chats to compact' }], actions);

    expect(useOvernight.getState().steps[0].detail).toMatch(/1 chat waiting for your approval/);
    expect(useCompactionProposal.getState().chatIds).toEqual(['long']);
    const untouched = useChatStore.getState().conversations[0];
    expect(untouched.compactionSummary).toBeUndefined();
    expect(untouched.messages).toHaveLength(16);

    expect(await approveCompactions(['long'])).toBe(1);
    expect(useChatStore.getState().conversations[0].compactionSummary).toBe('Summary of the long chat.');
    expect(useCompactionProposal.getState().chatIds).toBeNull();
  });

  it('does not persist incognito chat IDs in a background compaction proposal or honor stale approval', async () => {
    const privateChat = { ...longChat, id: 'private', title: 'Temporary chat', isPrivate: true };
    useChatStore.setState({ conversations: [longChat as any, privateChat as any] });

    expect(proposeCompactions()).toBe(1);
    expect(useCompactionProposal.getState().chatIds).toEqual(['long']);

    useCompactionProposal.setState({ chatIds: ['private'] });
    expect(await approveCompactions(['private'])).toBe(0);
    expect(useChatStore.getState().conversations.find((chat) => chat.id === 'private')?.compactionSummary).toBeUndefined();
  });

  it('prunes private and orphaned IDs left in a proposal by an older version', () => {
    const privateChat = { ...longChat, id: 'private', title: 'Temporary chat', isPrivate: true };
    useChatStore.setState({ conversations: [longChat as any, privateChat as any] });
    useCompactionProposal.setState({ chatIds: ['long', 'private', 'deleted'] });

    pruneCompactionProposal();

    expect(useCompactionProposal.getState().chatIds).toEqual(['long']);
  });
});

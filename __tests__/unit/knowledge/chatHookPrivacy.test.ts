jest.mock('../../../src/knowledge/agents', () => ({
  listProfiles: jest.fn(),
  routeSubject: jest.fn(),
  expertContext: jest.fn(),
}));

import { expertKnowledgeNote } from '../../../src/knowledge/chatHook';

const { listProfiles, routeSubject, expertContext } = require('../../../src/knowledge/agents');

describe('expert knowledge in session-only chats', () => {
  beforeEach(() => jest.clearAllMocks());

  it('does not inspect or inject saved expert knowledge', async () => {
    await expect(expertKnowledgeNote('Tell me about the accounting notes', { sessionOnly: true })).resolves.toBe('');
    expect(listProfiles).not.toHaveBeenCalled();
    expect(routeSubject).not.toHaveBeenCalled();
    expect(expertContext).not.toHaveBeenCalled();
  });
});

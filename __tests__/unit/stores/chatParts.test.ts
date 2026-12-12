import { nextPartTitle, startNextPartChat } from '../../../src/stores/chatParts';
import type { Conversation } from '../../../src/types';

const conv = (id: string, title: string, projectId = 'p1'): Conversation =>
  ({ id, title, projectId, modelId: 'm', messages: [], createdAt: '', updatedAt: '' } as unknown as Conversation);

describe('next part of a drafting chat', () => {
  it('numbers the next part after the parts that exist in the same project', () => {
    const list = [conv('1', 'Book'), conv('2', 'Book (part 2)'), conv('3', 'Other')];
    expect(nextPartTitle(list, list[0])).toBe('Book (part 3)');
  });

  it('opens it in the same project with the same agent and drafting on', () => {
    const calls: string[] = [];
    const list = [{ ...conv('1', 'Book'), agentId: 'writer' } as Conversation];
    const id = startNextPartChat({
      conversations: list,
      createConversation: (_m, title, projectId) => { calls.push(`create:${title}:${projectId}`); return 'new'; },
      setConversationAgent: (cid, agent) => calls.push(`agent:${cid}:${agent}`),
      setStoryMode: (cid, mode) => calls.push(`mode:${cid}:${mode}`),
    }, '1');
    expect(id).toBe('new');
    expect(calls).toEqual(['create:Book (part 2):p1', 'agent:new:writer', 'mode:new:draft']);
  });

  it('returns null when the chat does not exist', () => {
    expect(startNextPartChat({ conversations: [], createConversation: () => 'x', setConversationAgent: () => undefined, setStoryMode: () => undefined }, 'missing')).toBeNull();
  });
});

/**
 * An approved reply-feedback rule reaches the system prompt the chat runs with. A pending item does not.
 * Real path: resolveAgentPrompt builds the prompt from the real feedback store. Nothing is faked.
 */
import { resolveAgentPrompt } from '../../../src/services/agentPrompt';
import { useReplyFeedback, FEEDBACK_RULES } from '../../../src/services/replyFeedback';
import { useChatStore } from '../../../src/stores/chatStore';

describe('approved reply rules in the prompt', () => {
  beforeEach(() => {
    useReplyFeedback.setState({ items: [], rules: [] });
    useChatStore.setState({ conversations: [] });
  });

  it('adds an approved rule to the built prompt', () => {
    const conversationId = useChatStore.getState().createConversation('m1', 'Personal chat');
    const id = useReplyFeedback.getState().submit({ kind: 'too_long', messageId: 'm1', reply: 'A very long reply.', conversationId });
    if (!id) throw new Error('Personal chat feedback was not accepted');
    expect(resolveAgentPrompt(undefined, 'Base prompt.')).not.toContain(FEEDBACK_RULES.too_long);

    useReplyFeedback.getState().approve(id);

    const prompt = resolveAgentPrompt(undefined, 'Base prompt.');
    expect(prompt).toContain('REPLY RULES (approved by the person):');
    expect(prompt).toContain(`- ${FEEDBACK_RULES.too_long}`);
  });

  it('does not retain or persist feedback from private or project chats', () => {
    const privateId = useChatStore.getState().createConversation('m1', 'Private', undefined, true);
    const projectId = useChatStore.getState().createConversation('m1', 'Project', 'project-a');
    expect(useReplyFeedback.getState().submit({ kind: 'wrong', messageId: 'private-message', reply: 'Private answer excerpt.', conversationId: privateId })).toBeNull();
    expect(useReplyFeedback.getState().submit({ kind: 'wrong', messageId: 'project-message', reply: 'Project answer excerpt.', conversationId: projectId })).toBeNull();
    expect(useReplyFeedback.getState().items).toEqual([]);
  });

  it('drops already-saved excerpts when a personal chat is moved into a project', () => {
    const conversationId = useChatStore.getState().createConversation('m1', 'Personal chat');
    expect(useReplyFeedback.getState().submit({ kind: 'wrong', messageId: 'm1', reply: 'A private excerpt.', conversationId })).toBeTruthy();
    useChatStore.getState().setConversationProject(conversationId, 'project-a');
    expect(useReplyFeedback.getState().items).toEqual([]);
  });
});

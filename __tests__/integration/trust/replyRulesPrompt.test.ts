/**
 * An approved reply-feedback rule reaches the system prompt the chat runs with. A pending item does not.
 * Real path: resolveAgentPrompt builds the prompt from the real feedback store. Nothing is faked.
 */
import { resolveAgentPrompt } from '../../../src/services/agentPrompt';
import { useReplyFeedback, FEEDBACK_RULES } from '../../../src/services/replyFeedback';

describe('approved reply rules in the prompt', () => {
  beforeEach(() => {
    useReplyFeedback.setState({ items: [], rules: [] });
  });

  it('adds an approved rule to the built prompt', () => {
    const id = useReplyFeedback.getState().submit('too_long', 'm1', 'A very long reply.');
    expect(resolveAgentPrompt(undefined, 'Base prompt.')).not.toContain(FEEDBACK_RULES.too_long);

    useReplyFeedback.getState().approve(id);

    const prompt = resolveAgentPrompt(undefined, 'Base prompt.');
    expect(prompt).toContain('REPLY RULES (approved by the person):');
    expect(prompt).toContain(`- ${FEEDBACK_RULES.too_long}`);
  });
});

/** S2-03: a running task keeps its progress and generating session when another chat is opened. */
import {
  beginRun, endRun, setPhase, startStep, useLiveProgress,
} from '../../../src/services/progress/liveProgress';
import { generationSession } from '../../../src/services/generationSession';
import { useChatStore } from '../../../src/stores/chatStore';

describe('S2-03 progress across chat navigation', () => {
  beforeEach(() => {
    useLiveProgress.setState({ runs: {} });
    generationSession._reset();
  });

  afterEach(() => {
    endRun('chat-a');
    generationSession._reset();
    useLiveProgress.setState({ runs: {} });
  });

  it('keeps the running step, phase and generating chat when the open chat changes and returns', () => {
    beginRun('chat-a', 'Reading your message');
    const stepId = startStep('chat-a', 'Running the tests');
    setPhase('chat-a', 'Writing the reply');
    generationSession.begin('chat-a');
    const before = useLiveProgress.getState().runs['chat-a'];
    const conversationBefore = useChatStore.getState().activeConversationId;

    // Open another chat: the run stays on chat A with no copy for chat B.
    useChatStore.setState({ activeConversationId: 'chat-b' });
    expect(generationSession.getConversationId()).toBe('chat-a');
    expect(useLiveProgress.getState().runs['chat-b']).toBeUndefined();
    const during = useLiveProgress.getState().runs['chat-a'];
    expect(during?.endedAt).toBeUndefined();
    expect(during?.phase).toBe('Writing the reply');
    expect(during?.steps.map((step) => step.id)).toEqual([stepId]);
    expect(during?.startedAt).toBe(before?.startedAt);

    // Return to chat A: the same single step is still there, never reset or duplicated.
    useChatStore.setState({ activeConversationId: 'chat-a' });
    const after = useLiveProgress.getState().runs['chat-a'];
    expect(after?.steps).toHaveLength(1);
    expect(after?.steps[0].id).toBe(stepId);
    expect(after?.steps[0].text).toBe('Running the tests');
    expect(after?.phase).toBe('Writing the reply');
    expect(after?.startedAt).toBe(before?.startedAt);
    if (conversationBefore === null) expect(useChatStore.getState().activeConversationId).toBe('chat-a');
  });
});

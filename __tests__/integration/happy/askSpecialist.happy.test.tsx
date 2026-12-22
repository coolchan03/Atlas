/**
 * The assistant asks a specialist agent for help, but only after the person agrees. Real ChatScreen, real tool loop, real
 * consult tool and real agents; only the native model leaf is faked.
 */
import { Alert } from 'react-native';
import { setupChatScreen } from '../../harness/chatHarness';

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: () => {}, goBack: () => {}, setOptions: () => {}, addListener: () => () => {} }),
  useRoute: () => require('../../harness/chatHarness').routeHolder,
  useFocusEffect: () => {},
  useIsFocused: () => true,
}));

const answerAlert = (button: string) => jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => { buttons?.find((b) => b.text === button)?.onPress?.(); });

describe('ask another agent', () => {
  afterEach(() => jest.restoreAllMocks());

  it('asks the person first, naming the agent and what it will see', async () => {
    const h = await setupChatScreen({ engine: 'litert' });
    h.enableToolViaUI('ask_specialist');
    const { useChatStore } = require('../../../src/stores');
    const { useToolApprovals } = require('../../../src/services/tools/toolApprovals');
    const conversationId: string = useChatStore.getState().createConversation('test-model');
    useToolApprovals.getState().allowForChat(conversationId, 'ask_specialist');
    require('../../harness/chatHarness').routeHolder.params = { conversationId };
    h.render();
    const alert = answerAlert('Deny');
    await h.send('how long should I roast a whole chicken?', {
      toolCalls: [{ name: 'ask_specialist', arguments: { question: 'How long do I roast a whole 2 kg chicken?' } }],
      content: 'About 1 hour 20 minutes at 200C.',
    });
    await h.rtl.waitFor(() => { expect(h.view!.queryByText(/1 hour 20 minutes at 200C/)).not.toBeNull(); });
    // Nothing is sent to the other agent until the person agrees, and they are told what it would see.
    expect(alert).toHaveBeenCalledWith('Ask Home Chef?', expect.stringMatching(/How long do I roast a whole 2 kg chicken\?[\s\S]*sees only this question/), expect.anything(), expect.anything());
  });

  it('llama.cpp: the specialist answers during the chat reply and the chat model passes its answer on', async () => {
    const h = await setupChatScreen({ engine: 'llama' });
    h.enableToolViaUI('ask_specialist');
    const { useChatStore } = require('../../../src/stores');
    const { useToolApprovals } = require('../../../src/services/tools/toolApprovals');
    const conversationId: string = useChatStore.getState().createConversation('test-model');
    useToolApprovals.getState().allowForChat(conversationId, 'ask_specialist');
    require('../../harness/chatHarness').routeHolder.params = { conversationId };
    h.render();
    const chefAnswer = 'Roast it for 1 hour 20 minutes at 200C.';
    // When the person taps Ask, the specialist's model call is the next one: script its answer.
    const alert = jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => {
      h.boundary.llama!.scriptCompletion({ text: chefAnswer });
      buttons?.find((b) => b.text === 'Ask')?.onPress?.();
    });
    await h.send('how long should I roast a whole chicken?', {
      // llama.rn returns tool calls in the OpenAI-compatible shape.
      toolCalls: [{ id: 'call_1', type: 'function', function: { name: 'ask_specialist', arguments: JSON.stringify({ question: 'How long do I roast a whole 2 kg chicken?' }) } }],
    });
    await h.rtl.waitFor(() => { expect(h.view!.queryAllByText(/1 hour 20 minutes at 200C/).length).toBeGreaterThan(0); }, { timeout: 10000 });
    expect(alert).toHaveBeenCalledWith('Ask Home Chef?', expect.stringMatching(/How long do I roast a whole 2 kg chicken\?/), expect.anything(), expect.anything());
    // Three model calls: the chat's tool call, the specialist's answer, and the chat's final answer built from it.
    const calls = h.boundary.llama!.calls.completion;
    expect(calls.length).toBe(3);
    expect(JSON.stringify(calls[2][0])).toContain(chefAnswer);
    const messages = useChatStore.getState().conversations.find((c: { id: string }) => c.id === conversationId)?.messages ?? [];
    expect(messages.some((m: { role: string; content: string }) => m.role === 'tool' && m.content.includes('Asked Home Chef') && m.content.includes(chefAnswer))).toBe(true);
  });

  it('does not ask the other agent when the person says no', async () => {
    const h = await setupChatScreen({ engine: 'litert' });
    h.enableToolViaUI('ask_specialist');
    h.render();
    answerAlert('Deny');
    await h.send('how long should I roast a whole chicken?', {
      toolCalls: [{ name: 'ask_specialist', arguments: { question: 'How long do I roast a chicken?' } }],
      content: 'Roughly 90 minutes at 190C.',
    });
    // The tool call first asks the person through the approval prompt; this chat has not allowed the tool yet. Deny it.
    // Read at call time: the harness resets the module registry, so a top-level import is not the instance the tool uses.
    const approvals = require('../../../src/services/tools/toolApprovalRequests');
    await h.rtl.waitFor(() => { expect(approvals.useToolApprovalRequests.getState().pending).toHaveLength(1); }, { timeout: 10000 });
    approvals.answerToolApproval(approvals.useToolApprovalRequests.getState().pending[0].id, 'deny');
    await h.rtl.waitFor(() => { expect(h.view!.queryByText(/Roughly 90 minutes/)).not.toBeNull(); });
    expect(h.view!.queryByText(/Asked Home Chef/)).toBeNull();
  });
});

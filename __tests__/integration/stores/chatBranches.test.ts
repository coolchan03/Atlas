import { useChatStore } from '../../../src/stores/chatStore';
import { useAppStore } from '../../../src/stores/appStore';
import { branchChatFromMessage, branchComparison } from '../../../src/services/chatBranches';
import { generationSession } from '../../../src/services/generationSession';

beforeEach(async () => {
  await useChatStore.persist.rehydrate();
  useChatStore.setState({ conversations: [], activeConversationId: null, isStreaming: false, isThinking: false });
  useAppStore.setState({ isGeneratingImage: false });
  generationSession.end('test');
});
it('creates an independent ordinary branch and compares the two responses', async () => {
  const st = useChatStore.getState();
  const original = st.createConversation('m', 'Original');
  const question = st.addMessage(original, { role: 'user', content: 'Question' });
  st.addMessage(original, { role: 'assistant', content: 'Original answer' });
  const id = await branchChatFromMessage(original, question.id);
  const copy = useChatStore.getState().conversations.find(c => c.id === id)!;
  expect(copy.messages).toHaveLength(1);
  st.addMessage(id, { role: 'assistant', content: 'Alternative' });
  expect(branchComparison(id)?.original.text).toBe('Original answer');
  expect(branchComparison(id)?.alternative.text).toBe('Alternative');
  expect(useChatStore.getState().conversations.find(c => c.id === original)?.messages).toHaveLength(2);
});
it('preserves private status and refuses an in-flight generation', async () => {
  const st = useChatStore.getState();
  const original = st.createConversation('m', 'Private', undefined, true);
  const question = st.addMessage(original, { role: 'user', content: 'Temporary' });
  generationSession.begin(original);
  await expect(branchChatFromMessage(original, question.id)).rejects.toThrow('generation');
  generationSession.end('test');
  const id = await branchChatFromMessage(original, question.id);
  expect(useChatStore.getState().conversations.find(c => c.id === id)?.isPrivate).toBe(true);
});

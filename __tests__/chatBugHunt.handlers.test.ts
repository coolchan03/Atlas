/**
 * Bug hunt: resend/edit must stop only the open chat's running reply and must never trim a chat when another chat is answering.
 */
jest.mock('../src/services/modelResidency', () => ({
  modelResidencyManager: { getResidents: jest.fn(() => []), reclaimSttForGeneration: jest.fn() },
}));
jest.mock('../src/services/hardware', () => ({
  hardwareService: { getAvailableMemoryGB: jest.fn(() => 4), getTotalMemoryGB: jest.fn(() => 8) },
}));
jest.mock('../src/services/foregroundRouting', () => ({
  isTextRoutingBusy: jest.fn(() => false),
  maybeRouteForegroundText: jest.fn(),
}));

import { handleRetryMessageFn, handleEditMessageFn } from '../src/screens/ChatScreen/useChatMessageHandlers';
import * as generationActions from '../src/screens/ChatScreen/useChatGenerationActions';
import { useChatStore } from '../src/stores/chatStore';
import { generationService, imageGenerationService } from '../src/services';

const makeGenDeps = (overrides: Partial<any> = {}): any => ({ setAlertState: jest.fn(), imageGenerationService, ...overrides });

function setupChat() {
  const store = useChatStore.getState();
  const convId = store.createConversation('m1', 'Handlers bug hunt');
  const user = store.addMessage(convId, { role: 'user', content: 'question' });
  const assistant = store.addMessage(convId, { role: 'assistant', content: 'answer' });
  return { convId, user, assistant };
}

describe('chatBugHunt: resend/edit reply guards', () => {
  let regenSpy: jest.SpyInstance;
  let stopSpy: jest.SpyInstance;

  beforeEach(() => {
    regenSpy = jest.spyOn(generationActions, 'regenerateResponseFn').mockResolvedValue(undefined);
    stopSpy = jest.spyOn(generationActions, 'handleStopFn').mockResolvedValue(undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it('refuses to retry (and keeps the chat intact) when a different chat is still answering', async () => {
    const { convId, user } = setupChat();
    jest.spyOn(generationService, 'isGeneratingFor').mockReturnValue(false);
    jest.spyOn(generationService, 'getState').mockReturnValue({ ...generationService.getState(), isGenerating: true, conversationId: 'other-chat' });
    jest.spyOn(imageGenerationService, 'isGeneratingFor').mockReturnValue(false);
    jest.spyOn(imageGenerationService, 'getState').mockReturnValue({ ...imageGenerationService.getState(), isGenerating: false });
    const deleteMessagesAfter = jest.fn((c: string, m: string) => useChatStore.getState().deleteMessagesAfter(c, m));
    const genDeps = makeGenDeps({ activeConversationId: convId });

    await handleRetryMessageFn(user, genDeps, {
      activeConversationId: convId, hasActiveModel: true,
      activeConversation: useChatStore.getState().conversations.find((c) => c.id === convId),
      deleteMessagesAfter, setDebugInfo: jest.fn(),
    });

    expect(stopSpy).not.toHaveBeenCalled();
    expect(deleteMessagesAfter).not.toHaveBeenCalled();
    expect(regenSpy).not.toHaveBeenCalled();
    expect(useChatStore.getState().conversations.find((c) => c.id === convId)!.messages).toHaveLength(2);
    expect(genDeps.setAlertState).toHaveBeenCalledWith(expect.objectContaining({ title: 'Still answering' }));
  });

  it('stops this chat\'s own running reply before trimming and regenerating', async () => {
    const { convId, user } = setupChat();
    jest.spyOn(generationService, 'isGeneratingFor').mockReturnValue(true);
    jest.spyOn(generationService, 'getState').mockReturnValue({ ...generationService.getState(), isGenerating: false });
    jest.spyOn(imageGenerationService, 'isGeneratingFor').mockReturnValue(false);
    jest.spyOn(imageGenerationService, 'getState').mockReturnValue({ ...imageGenerationService.getState(), isGenerating: false });
    const deleteMessagesAfter = jest.fn((c: string, m: string) => useChatStore.getState().deleteMessagesAfter(c, m));

    await handleRetryMessageFn(user, makeGenDeps({ activeConversationId: convId }), {
      activeConversationId: convId, hasActiveModel: true,
      activeConversation: useChatStore.getState().conversations.find((c) => c.id === convId),
      deleteMessagesAfter, setDebugInfo: jest.fn(),
    });

    expect(stopSpy).toHaveBeenCalledTimes(1);
    expect(deleteMessagesAfter).toHaveBeenCalledWith(convId, user.id);
    expect(regenSpy).toHaveBeenCalledTimes(1);
  });

  it('refuses to edit (and changes nothing) when a different chat is still answering', async () => {
    const { convId, user } = setupChat();
    jest.spyOn(generationService, 'isGeneratingFor').mockReturnValue(false);
    jest.spyOn(generationService, 'getState').mockReturnValue({ ...generationService.getState(), isGenerating: true, conversationId: 'other-chat' });
    jest.spyOn(imageGenerationService, 'isGeneratingFor').mockReturnValue(false);
    jest.spyOn(imageGenerationService, 'getState').mockReturnValue({ ...imageGenerationService.getState(), isGenerating: false });
    const updateMessageContent = jest.fn();
    const deleteMessagesAfter = jest.fn();
    const genDeps = makeGenDeps({ activeConversationId: convId });

    const applied = await handleEditMessageFn(genDeps, {
      message: user, newContent: 'edited', activeConversationId: convId, hasActiveModel: true,
      activeConversation: useChatStore.getState().conversations.find((c) => c.id === convId),
      updateMessageContent, deleteMessagesAfter, setDebugInfo: jest.fn(),
    });

    expect(applied).toBe(false);
    expect(updateMessageContent).not.toHaveBeenCalled();
    expect(deleteMessagesAfter).not.toHaveBeenCalled();
    expect(regenSpy).not.toHaveBeenCalled();
    expect(genDeps.setAlertState).toHaveBeenCalledWith(expect.objectContaining({ title: 'Still answering' }));
  });

  it('applies the edit and reports true when no reply is running', async () => {
    const { convId, user } = setupChat();
    jest.spyOn(generationService, 'isGeneratingFor').mockReturnValue(false);
    jest.spyOn(generationService, 'getState').mockReturnValue({ ...generationService.getState(), isGenerating: false });
    jest.spyOn(imageGenerationService, 'isGeneratingFor').mockReturnValue(false);
    jest.spyOn(imageGenerationService, 'getState').mockReturnValue({ ...imageGenerationService.getState(), isGenerating: false });
    const updateMessageContent = jest.fn((c: string, m: string, v: string) => useChatStore.getState().updateMessageContent(c, m, v));
    const deleteMessagesAfter = jest.fn((c: string, m: string) => useChatStore.getState().deleteMessagesAfter(c, m));

    const applied = await handleEditMessageFn(makeGenDeps({ activeConversationId: convId }), {
      message: user, newContent: 'edited', activeConversationId: convId, hasActiveModel: true,
      activeConversation: useChatStore.getState().conversations.find((c) => c.id === convId),
      updateMessageContent, deleteMessagesAfter, setDebugInfo: jest.fn(),
    });

    expect(applied).toBe(true);
    expect(updateMessageContent).toHaveBeenCalledWith(convId, user.id, 'edited');
    expect(deleteMessagesAfter).toHaveBeenCalledWith(convId, user.id);
    expect(regenSpy).toHaveBeenCalledTimes(1);
  });

  it('refuses to edit a message that is no longer in the chat', async () => {
    const { convId, user } = setupChat();
    const updateMessageContent = jest.fn();
    const deleteMessagesAfter = jest.fn();
    const applied = await handleEditMessageFn(makeGenDeps({ activeConversationId: convId }), {
      message: { ...user, id: 'ghost' }, newContent: 'edited', activeConversationId: convId, hasActiveModel: true,
      activeConversation: useChatStore.getState().conversations.find((c) => c.id === convId),
      updateMessageContent, deleteMessagesAfter, setDebugInfo: jest.fn(),
    });
    expect(applied).toBe(false);
    expect(updateMessageContent).not.toHaveBeenCalled();
    expect(deleteMessagesAfter).not.toHaveBeenCalled();
    expect(regenSpy).not.toHaveBeenCalled();
  });
});

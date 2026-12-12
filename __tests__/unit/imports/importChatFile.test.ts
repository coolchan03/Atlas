import { importChatFile } from '../../../src/imports/importChatFile';
import { useChatStore } from '../../../src/stores/chatStore';

describe('importChatFile', () => {
  it('adds the chat without moving the user off the chat they were in', () => {
    const store = useChatStore.getState();
    const current = store.createConversation('model-a', 'Current chat');
    useChatStore.setState({ activeConversationId: current });

    const made = importChatFile('Imported plans\n\nYou: where is the station\nAtlas: Hauptbahnhof\n');

    const after = useChatStore.getState();
    expect(after.activeConversationId).toBe(current);
    expect(after.conversations.find(c => c.id === made.conversationId)?.messages).toHaveLength(2);
  });
});

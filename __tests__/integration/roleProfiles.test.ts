import { installNativeBoundary } from '../harness/nativeBoundary';

describe('role profiles', () => {
  it('starting a chat from a role applies its tools, not the app defaults', () => {
    installNativeBoundary({ fs: true });
    const { useAgentStore } = require('../../src/stores/agentStore');
    const { useAppStore } = require('../../src/stores/appStore');
    const { useChatStore } = require('../../src/stores/chatStore');
    const { startChatFromRole } = require('../../src/chats/startFromRole');
    const { toolsForConversation } = require('../../src/services/tools/chatTools');

    useAppStore.setState({ settings: { ...useAppStore.getState().settings, safeMode: false, enabledTools: ['web_search'] } });
    useAgentStore.setState({ agents: [{ id: 'role-math', name: 'Bookkeeper', description: '', systemPrompt: 'Keep the books.', enabledTools: ['calculator'], createdAt: '', updatedAt: '' }] });

    const id = startChatFromRole('role-math');
    const conv = useChatStore.getState().conversations.find((c: { id: string }) => c.id === id);

    expect(id).toBeTruthy();
    expect(conv.agentId).toBe('role-math');
    expect(toolsForConversation(conv)).toEqual(['calculator']);
    expect(startChatFromRole('no-such-role')).toBeNull();
  });
});

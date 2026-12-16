/** Private and PIN-protected conversations must not receive persistent personal data in the assembled prompt. */
import { resolveAgentPrompt } from '../../../src/services/agentPrompt';
import { useAboutMe } from '../../../src/stores/aboutMeStore';
import { useChatStore } from '../../../src/stores/chatStore';

describe('persistent memory privacy in the assembled chat prompt', () => {
  const profile = 'PRIVATE_PROFILE_SENTINEL';
  let oldAbout: ReturnType<typeof useAboutMe.getState>;
  let oldChats: ReturnType<typeof useChatStore.getState>;

  beforeEach(() => {
    oldAbout = useAboutMe.getState();
    oldChats = useChatStore.getState();
    useAboutMe.setState({
      about: { name: profile, age: '', work: '', helpWith: '', interests: '', notes: '' },
      memories: ['PRIVATE_MEMORY_SENTINEL'], memoryMode: 'all', memoryRules: {}, allowRemoteMemories: false,
    });
  });

  afterEach(() => {
    useAboutMe.setState({ about: oldAbout.about, memories: oldAbout.memories, memoryMode: oldAbout.memoryMode,
      memoryRules: oldAbout.memoryRules, allowRemoteMemories: oldAbout.allowRemoteMemories });
    useChatStore.setState({ conversations: oldChats.conversations, activeConversationId: oldChats.activeConversationId });
  });

  it.each([
    ['incognito', { isPrivate: true }],
    ['PIN-protected', { pinVerifier: 'chat-pin' }],
  ])('omits profile and saved facts from a chat %s', (_label, privacy) => {
    useChatStore.setState({
      activeConversationId: 'private-test',
      conversations: [{ id: 'private-test', title: 'Private', messages: [], modelId: 'local', createdAt: '', updatedAt: '', ...privacy } as never],
    });

    const prompt = resolveAgentPrompt(undefined, 'Base prompt.');
    expect(prompt).not.toContain(profile);
    expect(prompt).not.toContain('PRIVATE_MEMORY_SENTINEL');
  });
});

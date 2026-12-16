import { memoryNotesForPrompt, memoryScopeRestricted, privateMemoryScope } from '../../src/services/memoryPrompt';
import type { Conversation, Project } from '../../src/types';
import { useAboutMe } from '../../src/stores/aboutMeStore';

it('fails closed for temporary, sealed, missing and remote conversations', () => {
  const chat = {id:'c',projectId:'p'} as Conversation;
  const project = {id:'p'} as Project;
  expect(memoryScopeRestricted({conversationId:'c',remote:false},{chat,project},false)).toBe(false);
  expect(memoryScopeRestricted({conversationId:'c',remote:false},{chat:{...chat,isPrivate:true},project},false)).toBe(true);
  expect(memoryScopeRestricted({conversationId:'c',remote:false},{chat,project:{...project,pinVerifier:'x'}},false)).toBe(true);
  expect(memoryScopeRestricted({conversationId:'c',remote:false},{chat},false)).toBe(true);
  expect(memoryScopeRestricted({conversationId:'other',remote:false},{chat,project},false)).toBe(true);
  expect(memoryScopeRestricted({conversationId:'c',remote:true},{chat,project},false)).toBe(true);
  expect(memoryScopeRestricted({conversationId:'c',remote:true},{chat,project},true)).toBe(false);
  expect(privateMemoryScope({conversationId:'c'},{chat,project:{...project,protectedBlob:'ciphertext'}})).toBe(true);
});

it('does not expose any persistent profile, saved fact, or journal to a private chat', () => {
  const before = useAboutMe.getState();
  useAboutMe.setState({
    about: { name: 'PRIVATE_PROFILE_SENTINEL', age: '', work: '', helpWith: '', interests: '', notes: '' },
    memories: ['PRIVATE_MEMORY_SENTINEL'], memoryMode: 'all', memoryRules: {}, allowRemoteMemories: false,
  });
  try {
    const chat = { id: 'private', isPrivate: true } as Conversation;
    expect(privateMemoryScope({ conversationId: 'private' }, { chat })).toBe(true);
    expect(memoryNotesForPrompt({ conversationId: 'private' }, { chat })).toEqual({ about: '', agentMemories: [] });
  } finally {
    useAboutMe.setState({ about: before.about, memories: before.memories, memoryMode: before.memoryMode,
      memoryRules: before.memoryRules, allowRemoteMemories: before.allowRemoteMemories });
  }
});

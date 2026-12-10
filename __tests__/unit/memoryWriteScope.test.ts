import { resolveMemoryWriteScope } from '../../src/services/memoryWriteScope';
import { generationSession } from '../../src/services/generationSession';
import { useChatStore } from '../../src/stores/chatStore';
import { useProjectStore } from '../../src/stores/projectStore';
import type { Conversation, Project } from '../../src/types';

it('follows the generating chat rather than a different active chat, and blocks protected project writes', () => {
  const c = { id:'ordinary',title:'Public',messages:[],modelId:'m',createdAt:'',updatedAt:'' } as Conversation;
  useChatStore.setState({conversations:[c,{...c,id:'private',isPrivate:true},{...c,id:'locked',projectId:'p'}],activeConversationId:'ordinary'});
  useProjectStore.setState({projects:[{id:'p',name:'Locked project',description:'',systemPrompt:'',createdAt:'',updatedAt:'',pinVerifier:'pin:v1:x',protectedBlob:'atlasitem:v1:c2VhbGVk'} as Project]});
  try {
    generationSession.begin('private');
    expect(resolveMemoryWriteScope().allowed).toBe(false);
    generationSession.end();
    generationSession.begin('locked');
    expect(resolveMemoryWriteScope('p').allowed).toBe(false);
    generationSession.end();
    expect(resolveMemoryWriteScope().allowed).toBe(true);
  } finally { generationSession.end(); }
});

import { memoryScopeRestricted } from '../../src/services/memoryPrompt';
import type { Conversation, Project } from '../../src/types';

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
});

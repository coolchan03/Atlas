import type { Conversation, Project } from '../../src/types';
import { assertNoLivePinCopies, beginPinProtection, isPublicPinSource, publicPinStorage, registerArtifactReader, registerRecoveryReader, recoveryCopies } from '../../src/pins/privacy';
const base = { id: 'ordinary', messages: [], title: 'Public', modelId: 'm', createdAt: '', updatedAt: '' } as Conversation;
const scope = { conversations: [base, { ...base, id: 'private', isPrivate: true }, { ...base, id: 'locked', pinVerifier: 'pin' }, { ...base, id: 'project-chat', projectId: 'locked-project' }], projects: [{ id: 'locked-project', pinVerifier: 'pin' } as Project] };
it('allows only existing ordinary sources and excludes restricted or unverifiable ones', () => {
  expect(isPublicPinSource('ordinary', scope)).toBe(true);
  for (const id of ['private', 'locked', 'project-chat', 'deleted', null]) expect(isPublicPinSource(id, scope)).toBe(false);
  const raw = JSON.stringify({ state: { pins: ['ordinary', 'private', 'locked', 'project-chat', 'deleted'].map(id => ({ id, conversationId: id, text: id })) } });
  expect(JSON.parse(publicPinStorage(raw, scope)!).state.pins.map((p: any) => p.id)).toEqual(['ordinary']);
  expect(publicPinStorage('bad', scope)).toBeNull();
});
it('prevents new copies while protection is pending', () => {
  const done = beginPinProtection('ordinary', 'chat');
  try { expect(isPublicPinSource('ordinary', scope)).toBe(false); } finally { done(); }
  expect(isPublicPinSource('ordinary', scope)).toBe(true);
});

it('refuses protection when a separately saved artifact exists or the artifact store is still loading', () => {
  try {
    registerArtifactReader(() => [{conversationId:'ordinary',projectId:'p'}]);
    expect(() => assertNoLivePinCopies('ordinary','chat')).toThrow(/Artifacts/);
    expect(() => assertNoLivePinCopies('p','project')).toThrow(/Artifacts/);
    registerArtifactReader(() => [], () => false);
    expect(() => assertNoLivePinCopies('ordinary','chat')).toThrow(/finish opening/);
  } finally { registerArtifactReader(() => []); }
});

it('blocks protection when deleted copies survive outside the PIN vault',()=>{
 try{
  registerRecoveryReader(()=>recoveryCopies([{kind:'chat',originalId:'gone',payload:{id:'gone',projectId:'p'}}]));
  expect(()=>assertNoLivePinCopies('p','project')).toThrow(/Recently deleted/);
  expect(()=>assertNoLivePinCopies('gone','chat')).toThrow(/Recently deleted/);
 }finally{registerRecoveryReader(()=>[]);}
});

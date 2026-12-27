import { chatRecoverable, isExpired, restoreFromTrash, TRASH_DAYS, useTrash } from '../../src/trash/trash';
import { useChatStore } from '../../src/stores';
import { useProjectStore } from '../../src/stores/projectStore';
import { assertNoLivePinCopies, beginPinProtection } from '../../src/pins/privacy';
import { deleteChatWithUndo } from '../../src/chats/undoDelete';

const chat = (over: Record<string, unknown> = {}) => ({ id: 'c1', title: 'Tax questions', modelId: 'm', messages: [], createdAt: '', updatedAt: '', ...over });
beforeEach(() => { useTrash.setState({ items: [] }); useChatStore.setState({ conversations: [] } as any); useProjectStore.setState({projects:[{id:'p-far',name:'FAR'} as any]}); });

describe('UX-17 durable recently deleted', () => {
  it('keeps a deleted ordinary chat and restores it exactly once, after the undo toast is gone', () => {
    jest.useFakeTimers();
    useChatStore.setState({ conversations: [chat() as any] } as any);
    deleteChatWithUndo('c1');
    jest.advanceTimersByTime(60_000); // the toast is long gone
    jest.useRealTimers();
    expect(useChatStore.getState().conversations).toHaveLength(0);
    const item = useTrash.getState().items[0];
    expect(item).toMatchObject({ kind: 'chat', originalId: 'c1', title: 'Tax questions' });
    expect(restoreFromTrash(item.id)).toBeNull();
    expect(useChatStore.getState().conversations.map((c) => c.id)).toEqual(['c1']);
    expect(useTrash.getState().items).toHaveLength(0);
  });
  it('never keeps a locked or private chat', () => {
    expect(chatRecoverable({ pinVerifier: 'x' })).toBe(false);
    expect(chatRecoverable({ isPrivate: true })).toBe(false);
    useChatStore.setState({ conversations: [chat({ pinVerifier: 'x' }) as any] } as any);
    deleteChatWithUndo('c1');
    expect(useTrash.getState().items).toHaveLength(0);
  });
  it('does not restore a copy of something that exists again', () => {
    useTrash.getState().add({ kind: 'chat', originalId: 'c1', title: 'Tax questions', payload: chat() });
    useChatStore.setState({ conversations: [chat() as any] } as any);
    expect(restoreFromTrash(useTrash.getState().items[0].id)).toMatch(/already exists/);
    expect(useChatStore.getState().conversations).toHaveLength(1);
  });
  it('a course comes back to its own project and an old item is gone after the keep period', () => {
    const { useTopics } = require('../../src/topics/store');
    useTopics.setState({ courses: [] });
    useTrash.getState().add({ kind: 'course', originalId: 'k1', title: 'FAR board', payload: { id: 'k1', title: 'FAR board', projectId: 'p-far', squares: [] } });
    expect(restoreFromTrash(useTrash.getState().items[0].id)).toBeNull();
    expect(useTopics.getState().courses[0]).toMatchObject({ id: 'k1', projectId: 'p-far' });
    useTrash.getState().add({ kind: 'chat', originalId: 'old', title: 'Old', payload: chat({ id: 'old' }) });
    useTrash.setState((s) => ({ items: s.items.map((i) => ({ ...i, deletedAt: Date.now() - (TRASH_DAYS + 1) * 86400000 })) }));
    expect(isExpired(useTrash.getState().items[0])).toBe(true);
    expect(restoreFromTrash(useTrash.getState().items[0].id)).toMatch(/gone/);
  });
});

it('keeps synced project and agent deletions in saved trash and restores them', () => {
  const { useAgentStore } = require('../../src/stores/agentStore');
  useProjectStore.setState({ projects: [] } as any);
  useAgentStore.setState({ agents: [], activeAgentId: null } as any);
  useTrash.getState().add({ kind: 'project', originalId: 'p-sync', title: 'Night Ferry', payload: { id: 'p-sync', name: 'Night Ferry' } });
  useTrash.getState().add({ kind: 'agent', originalId: 'a-sync', title: 'Editor', payload: { id: 'a-sync', name: 'Editor' } });
  const state = useTrash.getState();
  const merge = useTrash.persist.getOptions().merge as any;
  const kept = merge({ items: state.items }, state);
  expect(kept.items.map((i: any) => i.kind).sort()).toEqual(['agent', 'project']);
  useTrash.setState({ items: kept.items });
  const projectItem = kept.items.find((i: any) => i.kind === 'project');
  const agentItem = kept.items.find((i: any) => i.kind === 'agent');
  expect(restoreFromTrash(projectItem.id)).toBeNull();
  expect(useProjectStore.getState().projects.map((p: any) => p.id)).toContain('p-sync');
  expect(restoreFromTrash(agentItem.id)).toBeNull();
  expect(useAgentStore.getState().agents.map((a: any) => a.id)).toContain('a-sync');
});

it('never stores a restricted project chat or restores an item after protection changes',()=>{
 useProjectStore.setState({projects:[{id:'p',name:'Ordinary'} as any]});
 const ordinary=chat({projectId:'p'});
 useTrash.getState().add({kind:'chat',originalId:'c1',title:'Private title',payload:ordinary});
 const item=useTrash.getState().items[0];
 expect(()=>assertNoLivePinCopies('p','project')).toThrow(/Recently deleted/);
 // Simulate an already-sealed locked project arriving from persisted storage.
 // A PIN verifier without ciphertext is invalid and deliberately rejected by persistence.
 useProjectStore.setState({projects:[{id:'p',name:'Locked project',pinVerifier:'pin',protectedBlob:'opaque-test-ciphertext'} as any]});
 expect(chatRecoverable(ordinary)).toBe(false);
 expect(restoreFromTrash(item.id)).toMatch(/protected/);
 expect(useChatStore.getState().conversations).toHaveLength(0);
 useTrash.getState().add({kind:'chat',originalId:'other',title:'No',payload:chat({id:'other',projectId:'p'})});
 expect(useTrash.getState().items).toHaveLength(1);
 useProjectStore.setState({projects:[{id:'p',name:'Ordinary'} as any]});
 const release=beginPinProtection('p','project');
 try{expect(chatRecoverable(ordinary)).toBe(false);}finally{release();}
});

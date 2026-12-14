import { pickStrongerTarget, historyBefore, labelled } from '../../../src/quick/strongerModel';

const server = (id: string) => ({ id, name: id, endpoint: `http://${id}`, providerType: 'openai-compatible' as const, createdAt: '' });
const model = (id: string, serverId: string) => ({ id, name: `Model ${id}`, serverId, capabilities: { supportsVision: false, supportsToolCalling: false, supportsThinking: false }, lastUpdated: '' }) as any;

describe('ask a stronger model', () => {
  it('uses the active remote model, else the first model on any saved server', () => {
    const base = { servers: [server('a'), server('b')], discoveredModels: { a: [], b: [model('big', 'b')] } };
    expect(pickStrongerTarget({ ...base, activeServerId: null, activeRemoteTextModelId: null })!.model.id).toBe('big');
    const withActive = { servers: [server('a')], discoveredModels: { a: [model('x', 'a'), model('y', 'a')] }, activeServerId: 'a', activeRemoteTextModelId: 'y' };
    expect(pickStrongerTarget(withActive)!.model.id).toBe('y');
    expect(pickStrongerTarget({ servers: [], discoveredModels: {}, activeServerId: null, activeRemoteTextModelId: null })).toBeNull();
  });

  it('sends the chat up to the question, without system notes', () => {
    const m = (id: string, role: any, content: string, extra = {}) => ({ id, role, content, timestamp: 0, ...extra });
    const msgs = [m('1', 'user', 'hi'), m('2', 'assistant', 'hello'), m('s', 'assistant', 'Model loaded', { isSystemInfo: true }), m('3', 'user', 'hard question'), m('4', 'assistant', 'weak answer')];
    expect(historyBefore(msgs as any, '4').map((x) => x.id)).toEqual(['1', '2', '3']);
    expect(() => historyBefore(msgs as any, '1')).toThrow('no question');
    expect(labelled('Big', ' text ')).toBe('Answer from Big:\n\ntext');
  });
});

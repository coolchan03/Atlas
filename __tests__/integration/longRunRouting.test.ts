import { requireRTL } from '../harness/nativeBoundary';

// The phone's files: a map in memory.
const mockFiles = new Map<string, string>();
jest.mock('react-native-fs', () => ({
  DocumentDirectoryPath: '/docs', mkdir: async () => undefined, unlink: async () => undefined, exists: async () => false,
  writeFile: async (p: string, t: string) => { mockFiles.set(p, t); }, readFile: async (p: string) => mockFiles.get(p) ?? '',
}));
// A hosted model is reachable: the run would use it if routing allowed it.
jest.mock('../../src/study/remoteAsk', () => ({ remoteActive: () => true, askRemote: jest.fn(async () => null) }));
const mockAskModel = jest.fn(async () => 'hosted answer');
const mockAskShaped = jest.fn(async () => 'phone answer');
jest.mock('../../src/study/engine', () => ({ askModel: (...a: unknown[]) => mockAskModel(...(a as [])), askShaped: (...a: unknown[]) => mockAskShaped(...(a as [])) }));

describe('long run model routing', () => {
  it('with allowRemote off, a long run never picks the hosted model, even when a chat uses one', async () => {
    requireRTL();
    const { useAppStore, useChatStore, useRemoteServerStore } = require('../../src/stores');
    const { useModelRouting } = require('../../src/stores/modelRoutingStore');
    const { useLongRuns } = require('../../src/longrun/store');
    const { startLongRun } = require('../../src/longrun/service');
    useAppStore.setState({ activeModelId: 'small', downloadedModels: [{ id: 'small', name: 'Small' }, { id: 'large', name: 'Large' }] });
    useRemoteServerStore.setState({ activeServerId: 'srv', activeRemoteTextModelId: 'hosted-large' });
    useModelRouting.setState({ enabled: true, quickModelId: null, deepModelId: null, allowRemote: false });
    useLongRuns.setState({ jobs: [] });

    const { jobId, conversationId } = await startLongRun('Summarize the lease', [{ name: 'Lease.txt', text: 'The tenant pays rent on the first.' }]);

    const job = useLongRuns.getState().jobs.find((j: { id: string }) => j.id === jobId);
    expect(job.routeRemote).toBeFalsy();
    const chat = useChatStore.getState().conversations.find((c: { id: string }) => c.id === conversationId);
    expect(chat.modelId).toBe('small');
    expect(chat.modelId).not.toBe('hosted-large');
    expect(useAppStore.getState().activeModelId).toBe('small');
    await new Promise((r) => setTimeout(r, 100));
    expect(mockAskModel).not.toHaveBeenCalled();
  });
});

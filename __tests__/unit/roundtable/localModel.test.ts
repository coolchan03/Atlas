import { useAppStore } from '../../../src/stores/appStore';
import { useRemoteServerStore } from '../../../src/stores/remoteServerStore';
import { createRoundtable, roundtableModelInfo, roundtableModelNote } from '../../../src/roundtable/localModel';

const mockAskActiveModel = jest.fn();
jest.mock('../../../src/services/activeModel', () => ({
  askActiveModel: (...args: unknown[]) => mockAskActiveModel(...args),
}));
jest.mock('../../../src/services/llmJobQueue', () => ({
  runBackgroundJob: (fn: () => Promise<unknown>) => fn(),
}));
jest.mock('../../../src/services/llm', () => ({
  llmService: { isModelLoaded: jest.fn(() => false), generateResponse: jest.fn() },
}));
jest.mock('../../../src/services/litert', () => ({
  liteRTService: { isModelLoaded: jest.fn(() => false), generateToolSelection: jest.fn() },
}));
jest.mock('../../../src/services/activeModelService', () => ({
  activeModelService: { loadTextModel: jest.fn() },
}));
jest.mock('../../../src/services/providers', () => ({
  providerRegistry: { hasProvider: jest.fn(() => false) },
}));

const REMOTE_SERVER = { id: 'srv-1', name: 'My server' } as never;

beforeEach(() => {
  mockAskActiveModel.mockReset();
  useAppStore.setState({ downloadedModels: [], activeModelId: null, lastTextModelId: null, loadedTextModelId: null } as never);
  useRemoteServerStore.setState({
    servers: [], discoveredModels: {}, activeServerId: null, activeRemoteTextModelId: null, activeRemoteImageModelId: null,
  } as never);
});

describe('roundtable model choice', () => {
  it('reports no model and a clear error when neither a local nor remote model is ready', () => {
    expect(roundtableModelInfo()).toBeNull();
    expect(roundtableModelNote(null)).toBe('Download a local text model or choose a remote model before you start.');
    expect(() => createRoundtable(() => false)).toThrow('Download a local text model or choose a remote model before starting a roundtable.');
  });

  it('writes a truthful note for local and remote models', () => {
    expect(roundtableModelNote({ mode: 'local', name: 'Local Llama' })).toContain('downloaded model (Local Llama)');
    const remote = roundtableModelNote({ mode: 'remote', name: 'Remote Qwen' });
    expect(remote).toContain('connected remote model (Remote Qwen)');
    expect(remote).toContain('Prompts go to that provider.');
    expect(remote).not.toContain('stays on');
  });

  it('uses the active remote provider when no local text model is downloaded', async () => {
    useRemoteServerStore.setState({
      servers: [REMOTE_SERVER],
      activeServerId: 'srv-1',
      activeRemoteTextModelId: 'remote-model',
      discoveredModels: { 'srv-1': [{ id: 'remote-model', name: 'Remote Qwen', serverId: 'srv-1' }] },
    } as never);
    expect(roundtableModelInfo()).toEqual({ mode: 'remote', id: 'remote-model', name: 'Remote Qwen' });
    mockAskActiveModel.mockResolvedValue({ content: 'Remote role answer.', model: 'remote-model' });
    const runner = createRoundtable(() => false);
    expect(runner.mode).toBe('remote');
    const answer = await runner.ask('You are Pro.', 'Make your point.', { roleId: 'pro' });
    expect(answer).toBe('Remote role answer.');
    expect(mockAskActiveModel).toHaveBeenCalledWith(
      [{ role: 'system', content: 'You are Pro.' }, { role: 'user', content: 'Make your point.' }],
      { disableThinking: true, maxTokens: 1200 },
    );
    expect(runner.modelUsed()).toBe('remote-model');
    await expect(runner.useModel('local-other')).resolves.toBeUndefined();
    await expect(runner.restore()).resolves.toBeUndefined();
  });

  it('names the remote server when no remote model id was picked yet', () => {
    useRemoteServerStore.setState({
      servers: [REMOTE_SERVER], activeServerId: 'srv-1', activeRemoteTextModelId: null,
      discoveredModels: { 'srv-1': [{ id: 'auto-model', name: 'Auto model', serverId: 'srv-1' }] },
    } as never);
    expect(roundtableModelInfo()).toEqual({ mode: 'remote', name: 'My server' });
  });

  it('ignores a remote server that is missing and has no discovered model', () => {
    useRemoteServerStore.setState({ servers: [], activeServerId: 'missing', activeRemoteTextModelId: null, discoveredModels: {} } as never);
    expect(roundtableModelInfo()).toBeNull();
  });

  it('keeps a downloaded local model first, even when a remote model is active', () => {
    useAppStore.setState({
      downloadedModels: [{ id: 'local-1', name: 'Local Llama', engine: 'llama' }],
      activeModelId: 'local-1', lastTextModelId: 'local-1', loadedTextModelId: 'local-1',
    } as never);
    useRemoteServerStore.setState({
      servers: [REMOTE_SERVER], activeServerId: 'srv-1', activeRemoteTextModelId: 'remote-model',
      discoveredModels: { 'srv-1': [{ id: 'remote-model', name: 'Remote Qwen', serverId: 'srv-1' }] },
    } as never);
    expect(roundtableModelInfo()).toEqual({ mode: 'local', id: 'local-1', name: 'Local Llama' });
    expect(createRoundtable(() => false).mode).toBe('local');
  });
});

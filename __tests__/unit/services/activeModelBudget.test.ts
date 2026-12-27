/** F12: the tool-budget tier follows the active local or remote model and its saved override, never a stale copy. */
import {
  _resetSessionModelTierOverrides, setSessionModelTierOverride,
} from '../../../src/services/models/modelProfile';
import { activeModelBudgetProfile } from '../../../src/services/models/activeModelBudget';
import { limitToolsForModel, modelTierFor } from '../../../src/services/tools/modelToolBudget';
import type { DownloadedModel, RemoteModel } from '../../../src/types';

const localModel = (overrides: Partial<DownloadedModel> = {}): DownloadedModel => ({
  id: 'local-model', name: 'Local model', author: 'test', filePath: '/models/local.gguf', fileName: 'local.gguf',
  fileSize: 4_000_000_000, quantization: 'Q4_K_M', downloadedAt: '2026-01-01', engine: 'llama', ...overrides,
} as DownloadedModel);

const remoteModel = (overrides: Record<string, unknown> = {}): RemoteModel => ({
  id: 'qwen2.5:0.5b', name: 'Qwen2.5 0.5B', serverId: 'server-1',
  capabilities: { supportsVision: false, supportsToolCalling: true, supportsThinking: false },
  lastUpdated: '2026-01-01', ...overrides,
} as unknown as RemoteModel);

const TOOLS = ['web_search', 'calculator', 'get_current_datetime', 'read_file', 'list_files'];

afterEach(() => { _resetSessionModelTierOverrides(); });

describe('active model tool budget (F12)', () => {
  it('uses local GGUF metadata and applies an override that changes on the next read', () => {
    const tiny = localModel({ id: 'tiny-local', name: 'SmolLM2-360M' });
    const big = localModel({ id: 'big-local', name: 'Llama-3-8B' });
    expect(modelTierFor(tiny)).toBe('tiny');
    setSessionModelTierOverride('tiny-local', 'standard');
    expect(modelTierFor(tiny)).toBe('standard');
    expect(modelTierFor(big)).toBe('standard');
    setSessionModelTierOverride('tiny-local', null);
    expect(modelTierFor(tiny)).toBe('tiny');

    const withEngineMetadata = activeModelBudgetProfile({
      activeModel: localModel({ id: 'meta-local', name: 'Renamed 8B' }),
      localMetadata: { 'general.parameter_count': 360_000_000 },
    });
    expect(modelTierFor(withEngineMetadata.model, withEngineMetadata.remote)).toBe('tiny');
  });

  it('does not reuse a local model while a remote model is the active choice', () => {
    const profile = activeModelBudgetProfile({
      activeModel: localModel({ id: 'local-8b', name: 'Llama-3-8B' }),
      activeModelInfo: { isRemote: true, model: remoteModel() },
      remoteModelActive: true,
    });
    expect(profile.remote).toBe(true);
    expect(profile.model?.id).toBe('qwen2.5:0.5b');
    expect(modelTierFor(profile.model, profile.remote)).toBe('tiny');
    expect(limitToolsForModel({ tools: TOOLS, model: profile.model, remote: true }).tools).toEqual([]);
  });

  it('reads remote provider details and honors an override keyed by the remote model id', () => {
    const bySize = activeModelBudgetProfile({
      activeModelInfo: { isRemote: true, model: remoteModel({ id: 'ollama:qwen', name: 'Qwen', details: { parameter_size: '1.5B' } }) },
    });
    expect(modelTierFor(bySize.model, bySize.remote)).toBe('small');

    setSessionModelTierOverride('qwen2.5:0.5b', 'standard');
    const capped = activeModelBudgetProfile({ activeModelInfo: { isRemote: true, model: remoteModel() }, remoteModelActive: true });
    expect(modelTierFor(capped.model, capped.remote)).toBe('standard');
    expect(limitToolsForModel({ tools: TOOLS, model: capped.model, remote: true }).tools).toEqual(TOOLS);
    setSessionModelTierOverride('qwen2.5:0.5b', null);
    const restored = activeModelBudgetProfile({ activeModelInfo: { isRemote: true, model: remoteModel() }, remoteModelActive: true });
    expect(modelTierFor(restored.model, restored.remote)).toBe('tiny');
  });

  it('keeps an unknown remote model at the full tier without pretending to know its size', () => {
    const profile = activeModelBudgetProfile({
      activeModelInfo: { isRemote: true, model: remoteModel({ id: 'mystery', name: 'Mystery remote model' }) },
      remoteModelActive: true,
    });
    expect(modelTierFor(profile.model, profile.remote)).toBe('standard');
    expect(limitToolsForModel({ tools: TOOLS, model: profile.model, remote: true }).tools).toEqual(TOOLS);
    expect(activeModelBudgetProfile({})).toEqual({ model: null, remote: false });
  });
});

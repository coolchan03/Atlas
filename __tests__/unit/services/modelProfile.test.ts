import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  normalizeGgufMetadata, parameterBillionsFromText, resolveModelProfile,
  setSessionModelTierOverride, _resetSessionModelTierOverrides,
} from '../../../src/services/models/modelProfile';
import {
  MODEL_TIER_OVERRIDES_KEY, parseModelTierOverrides, useModelTierOverrides,
} from '../../../src/services/models/modelTierOverrides';
import { modelTierFor, parameterBillionsForModel } from '../../../src/services/tools/modelToolBudget';

const GGUF_QWEN_MOE = {
  'general.architecture': 'qwen3moe',
  'general.parameter_count': 30_532_122_624,
  'qwen3moe.expert_count': 128,
  'qwen3moe.expert_used_count': 8,
  'general.file_type': 15,
  'qwen3moe.context_length': 40960,
  'tokenizer.ggml.model': 'gpt2',
  'tokenizer.chat_template': '{% if tools %}{{ tool_call }}{% endif %}{{ content }}',
  'general.name': 'Qwen3-30B-A3B',
};

describe('model profile resolution (NBUG-08)', () => {
  beforeEach(() => _resetSessionModelTierOverrides());

  it('normalizes GGUF metadata: total/active params, quant, context, tokenizer and tools', () => {
    const meta = normalizeGgufMetadata(GGUF_QWEN_MOE)!;
    expect(meta.architecture).toBe('qwen3moe');
    expect(meta.totalParameters).toBe(30_532_122_624);
    expect(meta.activeParameters).toBe(Math.round(30_532_122_624 * 8 / 128));
    expect(meta.activeParametersApproximate).toBe(true);
    expect(meta.quantization).toBe('Q4_K_M');
    expect(meta.contextLength).toBe(40960);
    expect(meta.tokenizer).toBe('gpt2');
    expect(meta.supportsTools).toBe(true);
    expect(meta.supportsThinking).toBeUndefined();
  });

  it('reads explicit active parameter counts and grouped metadata', () => {
    const meta = normalizeGgufMetadata({
      architecture: 'gemma4', totalParameters: 5_100_000_000, activeParameters: 2_000_000_000,
      supportsTools: true, quantization: 'Q4_K_M', contextLength: 128000, tokenizer: 'gemma',
    })!;
    expect(meta.totalParameters).toBe(5_100_000_000);
    expect(meta.activeParameters).toBe(2_000_000_000);
    expect(meta.supportsTools).toBe(true);
    expect(meta.quantization).toBe('Q4_K_M');
    expect(normalizeGgufMetadata(null)).toBeNull();
    expect(normalizeGgufMetadata({})).toBeNull();
  });

  it('prefers GGUF metadata over a misleading tiny-looking file name', () => {
    const model = {
      id: 'gemma-4-e2b',
      name: 'Gemma 4 E2B',
      fileName: 'gemma-4-E2B-it-Q4_K_M.gguf',
      metadata: {
        'general.architecture': 'gemma4', 'general.parameter_count': 5_100_000_000,
        'tokenizer.chat_template': '{{ tools }} {{ tool_call }} {{ content }}',
      },
    };
    const profile = resolveModelProfile(model);
    expect(profile.tier).toBe('standard');
    expect(profile.source).toBe('gguf-metadata');
    expect(profile.parameterBillions).toBeCloseTo(5.1);
    expect(profile.supportsTools).toBe(true);
    expect(profile.warnings.join(' ')).toContain('GGUF metadata says standard');
    expect(parameterBillionsForModel(model)).toBeCloseTo(5.1);
  });

  it('prefers GGUF metadata even when the file name claims a much larger model', () => {
    const model = {
      id: 'renamed-file',
      name: 'Renamed 8B',
      fileName: 'Llama-3-8B-Q4_K_M.gguf',
      metadata: { 'general.architecture': 'llama', 'general.parameter_count': 360_000_000 },
    };
    const profile = resolveModelProfile(model);
    expect(profile.tier).toBe('tiny');
    expect(profile.source).toBe('gguf-metadata');
  });

  it('handles MoE metadata by total parameter count and records the active count', () => {
    const profile = resolveModelProfile({
      id: 'qwen3-30b-a3b', name: 'Qwen3 30B A3B', fileName: 'Qwen3-30B-A3B-Q4_K_M.gguf', metadata: GGUF_QWEN_MOE,
    });
    expect(profile.tier).toBe('standard');
    expect(profile.parameterBillions).toBeCloseTo(30.53, 1);
    expect(profile.activeParameterBillions).toBeCloseTo(1.91, 1);
    expect(profile.metadata?.quantization).toBe('Q4_K_M');
  });

  it('falls back to a measured profile before name or file size', () => {
    const profile = resolveModelProfile({
      id: 'small-name', name: 'Qwen2.5-1.5B', fileName: 'Qwen2.5-1.5B.gguf',
      measuredProfile: { tier: 'standard', source: 'device-speed-probe', measuredAt: '2026-12-20' },
    });
    expect(profile.tier).toBe('standard');
    expect(profile.source).toBe('measured-profile');
    const byCount = resolveModelProfile({
      name: 'Qwen2.5-1.5B', measuredProfile: { parameterCount: '7B' },
    });
    expect(byCount.tier).toBe('standard');
    expect(byCount.source).toBe('measured-profile');
  });

  it('marks name guesses and file size guesses as warnings', () => {
    const filename = resolveModelProfile({ name: 'Qwen2.5-1.5B' });
    expect(filename.tier).toBe('small');
    expect(filename.source).toBe('name-or-filename');
    expect(filename.warnings.join(' ')).toMatch(/estimated from the model name/i);
    const size = resolveModelProfile({ name: 'Unknown', fileSize: 400_000_000 });
    expect(size.tier).toBe('tiny');
    expect(size.source).toBe('file-size');
    expect(size.warnings.join(' ')).toMatch(/file size only/i);
    expect(resolveModelProfile({ name: 'Unknown', fileSize: 4_000_000_000 }).tier).toBe('standard');
  });

  it('parses names, MoE labels and E-notation without using quant strings', () => {
    expect(parameterBillionsFromText('Qwen2.5-1.5B-Instruct-Q4_K_M.gguf')).toEqual({ total: 1.5, active: undefined });
    expect(parameterBillionsFromText('Qwen3-30B-A3B')).toEqual({ total: 30, active: 3 });
    expect(parameterBillionsFromText('Gemma 4 E2B')).toEqual({ total: 2, active: undefined });
    expect(parameterBillionsFromText('SmolLM2-360M')).toEqual({ total: 0.36, active: undefined });
    expect(parameterBillionsFromText('Q4_K_M only')).toEqual({ total: null, active: undefined });
  });

  it('applies explicit overrides with a warning and lets the override win over metadata', () => {
    const model = {
      id: 'override-target', name: 'SmolLM2-360M', metadata: { 'general.parameter_count': 360_000_000 },
      tierOverride: 'standard' as const,
    };
    const profile = resolveModelProfile(model);
    expect(profile.tier).toBe('standard');
    expect(profile.source).toBe('override');
    expect(profile.warnings.join(' ')).toContain('The automatic estimate was tiny');
    expect(profile.overrideWarning).toContain('Manual tier override: standard');
  });

  it('uses and clears a session override by model key', () => {
    const model = { id: 'session-model', name: 'Llama-3-8B' };
    expect(modelTierFor(model)).toBe('standard');
    setSessionModelTierOverride('session-model', 'small');
    expect(modelTierFor(model)).toBe('small');
    expect(resolveModelProfile(model).source).toBe('override');
    setSessionModelTierOverride('session-model', null);
    expect(modelTierFor(model)).toBe('standard');
  });

  it('caps remote models when size is known and keeps the full tier only for unknown remote models', () => {
    expect(modelTierFor({ name: 'SmolLM2-135M' }, true)).toBe('tiny');
    expect(modelTierFor({ name: 'SmolLM2-135M' }, true, 'standard')).toBe('standard');
    const known = resolveModelProfile({ name: 'SmolLM2-135M' }, { remote: true });
    expect(known).toMatchObject({ tier: 'tiny', source: 'name-or-filename' });
    expect(known.warnings.join(' ')).toMatch(/estimated from the model name/i);
    expect(modelTierFor({ name: 'Unknown remote model' }, true)).toBe('standard');
    expect(modelTierFor({ name: 'Unknown remote model' }, true, 'tiny')).toBe('tiny');
    const unknown = resolveModelProfile({ name: 'Unknown remote model' }, { remote: true });
    expect(unknown).toMatchObject({ tier: 'standard', source: 'remote' });
    expect(unknown.warnings.join(' ')).toMatch(/No size information/i);
  });

  it('sanitizes saved overrides and persists, hydrates, clears, and applies them to the session', async () => {
    await AsyncStorage.clear();
    await useModelTierOverrides.getState().clearOverrides();
    expect(parseModelTierOverrides(null)).toEqual({});
    expect(parseModelTierOverrides('not json')).toEqual({});
    expect(parseModelTierOverrides(JSON.stringify({ a: 'tiny', b: 'huge', c: null }))).toEqual({ a: 'tiny' });
    await useModelTierOverrides.getState().setOverride('saved-model', 'small');
    expect(await AsyncStorage.getItem(MODEL_TIER_OVERRIDES_KEY)).toBe(JSON.stringify({ 'saved-model': 'small' }));
    expect(modelTierFor({ id: 'saved-model', name: 'Llama-3-8B' })).toBe('small');
    useModelTierOverrides.setState({ overrides: {}, hydrated: false });
    _resetSessionModelTierOverrides();
    useModelTierOverrides.setState({ hydrated: false });
    await useModelTierOverrides.getState().hydrate();
    expect(useModelTierOverrides.getState().overrides).toEqual({ 'saved-model': 'small' });
    expect(modelTierFor({ id: 'saved-model', name: 'Llama-3-8B' })).toBe('small');
    await useModelTierOverrides.getState().clearOverrides();
    expect(modelTierFor({ id: 'saved-model', name: 'Llama-3-8B' })).toBe('standard');
    expect(useModelTierOverrides.getState().overrides).toEqual({});
  });
});

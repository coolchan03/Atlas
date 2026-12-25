import {
  budgetForTier,
  compactModelNote,
  limitToolsForModel,
  modelTierFor,
  parameterBillionsForModel,
  tinyModelAllowsExplicitTool,
} from '../../../src/services/tools/modelToolBudget';

describe('local model tool budget (W04)', () => {
  it('reads parameter counts from model names and file names', () => {
    expect(parameterBillionsForModel({ name: 'SmolLM2-360M-Instruct' })).toBeCloseTo(0.36);
    expect(parameterBillionsForModel({ name: 'Qwen2.5-0.5B' })).toBeCloseTo(0.5);
    expect(parameterBillionsForModel({ name: 'Llama-3.2-1B-Instruct-Q4_K_M.gguf' })).toBe(1);
    expect(parameterBillionsForModel({ name: 'Qwen2.5-1.5B' })).toBe(1.5);
    expect(parameterBillionsForModel({ name: 'gemma-3-270m-it' })).toBeCloseTo(0.27);
    expect(parameterBillionsForModel({ name: 'Gemma 4 E2B' })).toBe(2);
    expect(parameterBillionsForModel({ name: 'Llama-3-8B' })).toBe(8);
    expect(parameterBillionsForModel({ name: 'Test Model', fileSize: 4_000_000_000 })).toBeNull();
  });

  it('classifies tiny, small and standard models, including the file-size fallback', () => {
    expect(modelTierFor({ name: 'SmolLM2-135M' })).toBe('tiny');
    expect(modelTierFor({ name: 'Qwen2.5-0.5B' })).toBe('tiny');
    expect(modelTierFor({ name: 'TinyLlama-1.1B' })).toBe('small');
    expect(modelTierFor({ name: 'Qwen2.5-1.5B' })).toBe('small');
    expect(modelTierFor({ name: 'Llama-3.2-2B' })).toBe('small');
    expect(modelTierFor({ name: 'Llama-3-8B' })).toBe('standard');
    expect(modelTierFor({ name: 'Unknown', fileSize: 400_000_000 })).toBe('tiny');
    expect(modelTierFor({ name: 'Unknown', fileSize: 1_500_000_000 })).toBe('small');
    expect(modelTierFor({ name: 'Unknown', fileSize: 4_000_000_000 })).toBe('standard');
    expect(modelTierFor({ name: 'SmolLM2-135M' }, true)).toBe('tiny');
    expect(modelTierFor({ name: 'Qwen2.5-0.5B' }, true)).toBe('tiny');
    expect(modelTierFor({ name: 'Qwen2.5-1.5B' }, true)).toBe('small');
    expect(modelTierFor({ name: 'Unknown remote model' }, true)).toBe('standard');
  });

  it('gives tiny models zero tools by default and only one safe explicit tool', () => {
    const tiny = { name: 'SmolLM2-360M' };
    expect(limitToolsForModel({ tools: ['calculator', 'web_search', 'run_shell'], model: tiny }).tools).toEqual([]);
    expect(limitToolsForModel({ tools: ['calculator', 'web_search'], model: tiny, explicitToolId: 'calculator' }).tools).toEqual(['calculator']);
    expect(limitToolsForModel({ tools: ['run_shell', 'browse_click'], model: tiny, explicitToolId: 'run_shell' }).tools).toEqual([]);
    expect(tinyModelAllowsExplicitTool('calculator')).toBe(true);
    expect(tinyModelAllowsExplicitTool('run_shell')).toBe(false);
  });

  it('keeps at most three tools for small models and leaves standard and remote models alone', () => {
    const small = { name: 'Qwen2.5-1.5B' };
    const tools = ['web_search', 'calculator', 'get_current_datetime', 'read_file', 'list_files'];
    expect(limitToolsForModel({ tools, model: small }).tools).toEqual(['web_search', 'calculator', 'get_current_datetime']);
    expect(limitToolsForModel({ tools, model: small, explicitToolId: 'read_file' }).tools).toEqual(['read_file', 'web_search', 'calculator']);
    expect(limitToolsForModel({ tools, model: { name: 'Llama-3-8B' } }).tools).toEqual(tools);
    expect(limitToolsForModel({ tools, model: small, remote: true }).tools).toEqual(['web_search', 'calculator', 'get_current_datetime']);
    expect(limitToolsForModel({ tools, model: { name: 'Qwen2.5-0.5B' }, remote: true }).tools).toEqual([]);
    expect(limitToolsForModel({ tools, model: { name: 'Unknown remote model' }, remote: true }).tools).toEqual(tools);
  });

  it('uses GGUF metadata and overrides before the file name, while never adding tools', () => {
    const misleading = {
      id: 'gemma-4-e2b', name: 'Gemma 4 E2B', fileName: 'gemma-4-E2B-Q4_K_M.gguf',
      metadata: { 'general.parameter_count': 5_100_000_000, 'tokenizer.chat_template': '{{ tools }}' },
    };
    const tools = ['web_search', 'calculator', 'get_current_datetime', 'read_file', 'list_files'];
    expect(limitToolsForModel({ tools, model: misleading }).tools).toEqual(tools);
    expect(limitToolsForModel({ tools, model: misleading, tierOverride: 'tiny' }).tools).toEqual([]);
    expect(limitToolsForModel({ tools, model: { name: 'SmolLM2-360M' }, tierOverride: 'standard' }).tools).toEqual(tools);
    // An override only trims the offered list. It never invents a tool or unlocks a tiny safe-list bypass.
    expect(limitToolsForModel({ tools: ['calculator'], model: { name: 'SmolLM2-360M' }, tierOverride: 'standard' }).tools).toEqual(['calculator']);
    expect(tinyModelAllowsExplicitTool('run_shell')).toBe(false);
    expect(limitToolsForModel({ tools: ['run_shell'], model: { name: 'SmolLM2-360M' }, explicitToolId: 'run_shell' }).tools).toEqual([]);
  });

  it('keeps Agent Mode off and adds the short note only for tiny models', () => {
    expect(budgetForTier('tiny').allowAgentMode).toBe(false);
    expect(budgetForTier('small').maxTools).toBe(3);
    expect(budgetForTier('standard').allowAgentMode).toBe(true);
    expect(compactModelNote('tiny')).toMatch(/Answer the person directly/);
    expect(compactModelNote('small')).toBe('');
    expect(compactModelNote('standard')).toBe('');
  });
});

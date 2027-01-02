import { AVAILABLE_TOOLS, getToolsAsOpenAISchema } from '../../../src/services/tools/registry';
import { relevantTools } from '../../../src/services/tools/relevantTools';
import { limitToolsForModel, modelTierFor } from '../../../src/services/tools/modelToolBudget';
import {
  applyCapabilityToolLimit, capabilityNote, essentialCodingTool, filterToolsByAccess, prioritizeToolsForTurn,
  resolveCapabilityProfile, useModelCapabilityProfiles, type CapabilityBase, type CapabilityProfile,
} from '../../../src/services/models/modelCapability';
import { composeSystemPrompt } from '../../../src/services/promptComposer';
import { buildPromptDiagnostics } from '../../../src/services/promptDiagnostics';

/**
 * Deterministic load measurement across profiles for the same coding request. It measures prompt characters, tool count
 * and tool schema characters. It does not measure model latency or success; those need a real loaded model.
 */
describe('profile load measurement for the news test request', () => {
  const model = { id: 'measure-model', name: 'Measurement model' } as never;
  const message = 'make a simple news test website';

  beforeEach(async () => {
    await useModelCapabilityProfiles.getState().clear();
    useModelCapabilityProfiles.setState({ profiles: {}, hydrated: true });
  });

  const measure = async (profile: CapabilityBase) => {
    await useModelCapabilityProfiles.getState().setProfile('measure-model', profile as CapabilityProfile, { base: profile });
    const capability = resolveCapabilityProfile(model);
    const tier = modelTierFor(model);
    const usable = AVAILABLE_TOOLS.map((t) => t.name);
    const relevant = relevantTools(message, usable, { codingChat: true });
    const prioritized = prioritizeToolsForTurn(relevant, { codingChat: true, message });
    const limited = limitToolsForModel({ tools: prioritized, model });
    let tools = filterToolsByAccess(applyCapabilityToolLimit(limited.tools, capability), capability);
    if (!tools.length) {
      const rescue = essentialCodingTool(message, usable);
      if (rescue) tools = [rescue];
    }
    const schemas = getToolsAsOpenAISchema(tools);
    const prompt = composeSystemPrompt([
      { id: 'role', label: 'Role and rules', content: 'You are a careful coding assistant. Follow safety rules and keep the project inside its workspace.' },
      { id: 'memory', label: 'Memory and lessons', content: tier === 'tiny' ? '' : 'The person prefers a simple static site with clear headings and readable text.' },
      { id: 'skills', label: 'Skills', content: tier === 'tiny' ? '' : 'A relevant skill gives short steps for building a small website and checking it in the preview.' },
      { id: 'capability', label: 'Model profile', content: capabilityNote(capability) },
    ]);
    const diagnostics = buildPromptDiagnostics({ provider: 'measure', profile: capability.label, messages: [{ role: 'system', content: prompt }, { role: 'user', content: message }], tools: schemas });
    return { profile: capability.label, tier, tools, promptChars: prompt.length, toolSchemaChars: diagnostics.toolSchemaChars, approxTokens: diagnostics.approxTokens };
  };

  it('reduces tools and prompt size for Limited, and keeps more tools for Expanded than Balanced', async () => {
    const limited = await measure('limited');
    const balanced = await measure('balanced');
    const expanded = await measure('expanded');
    console.log(`PROFILE_LOAD_MEASUREMENT ${JSON.stringify({ limited, balanced, expanded })}`);
    expect(limited.tools).toEqual(['create_web_page']);
    expect(balanced.tools.length).toBe(3);
    expect(expanded.tools.length).toBeGreaterThan(balanced.tools.length);
    expect(limited.promptChars).toBeLessThan(balanced.promptChars);
    expect(balanced.promptChars).toBeLessThan(expanded.promptChars);
    expect(limited.toolSchemaChars).toBeLessThan(balanced.toolSchemaChars);
    expect(balanced.toolSchemaChars).toBeLessThan(expanded.toolSchemaChars);
    expect(expanded.tools).toContain('create_web_page');
    expect(expanded.tools).toContain('coding_task');
  });
});

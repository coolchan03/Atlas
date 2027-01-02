import {
  CAPABILITY_CHOICES, CAPABILITY_HELP, applyCapabilityToolLimit, capabilityNote, essentialCodingTool, filterToolsByAccess,
  parseCapabilityProfiles, prioritizeToolsForTurn, resolveCapabilityProfile, useModelCapabilityProfiles,
} from '../../../src/services/models/modelCapability';
import { composeSystemPrompt } from '../../../src/services/promptComposer';

const model = { id: 'm1', name: 'Local test model', fileSize: 1 } as never;

describe('model capability profiles', () => {
  beforeEach(async () => {
    await useModelCapabilityProfiles.getState().clear();
    useModelCapabilityProfiles.setState({ profiles: {}, hydrated: true });
  });

  it('offers neutral names only', () => {
    const labels = CAPABILITY_CHOICES.map(([label]) => label);
    expect(labels).toEqual(['Auto', 'Limited', 'Balanced', 'Expanded', 'Custom']);
    for (const word of ['Tiny', 'Small', 'Standard']) expect(labels).not.toContain(word);
    expect(CAPABILITY_HELP.limited).toMatch(/Short instructions/);
  });

  it('reads corrupted or out-of-range custom profiles safely', () => {
    expect(parseCapabilityProfiles('not json')).toEqual({});
    expect(parseCapabilityProfiles('[]')).toEqual({});
    const parsed = parseCapabilityProfiles(JSON.stringify({
      m1: { profile: 'custom', base: 'balanced', maxTools: 999, contextBudget: 10, toolAccess: 'broad' },
      bad: { profile: 'giant', base: 'nope', maxTools: 'x' },
      '  m2 ': { profile: 'limited', base: 'limited' },
    }));
    expect(parsed.m1).toEqual({ profile: 'custom', base: 'balanced', maxTools: 64, contextBudget: 1024, toolAccess: 'broad' });
    expect(parsed.bad).toEqual({ profile: 'custom', base: 'balanced' });
    expect(parsed.m2).toEqual({ profile: 'limited', base: 'limited' });
  });

  it('applies Limited, Balanced, Expanded and Custom limits to the same tool list', () => {
    const tools = ['web_search', 'coding_task', 'create_web_page', 'search_code', 'calculator', 'run_shell', 'send_email'];
    useModelCapabilityProfiles.setState({ profiles: { m1: { profile: 'limited', base: 'limited' } }, hydrated: true });
    const limited = resolveCapabilityProfile(model);
    expect(limited.label).toBe('Limited');
    expect(limited.maxTools).toBe(0);
    expect(filterToolsByAccess(applyCapabilityToolLimit(tools, limited), limited)).toEqual([]);
    expect(filterToolsByAccess(applyCapabilityToolLimit(tools, limited, 'web_search'), limited, 'web_search')).toEqual(['web_search']);

    useModelCapabilityProfiles.setState({ profiles: { m1: { profile: 'balanced', base: 'balanced' } }, hydrated: true });
    const balanced = resolveCapabilityProfile(model);
    expect(balanced.maxTools).toBe(3);
    expect(applyCapabilityToolLimit(tools, balanced)).toEqual(['web_search', 'coding_task', 'create_web_page']);

    useModelCapabilityProfiles.setState({ profiles: { m1: { profile: 'expanded', base: 'expanded' } }, hydrated: true });
    const expanded = resolveCapabilityProfile(model);
    expect(expanded.maxTools).toBe(Infinity);
    expect(applyCapabilityToolLimit(tools, expanded)).toEqual(tools);

    useModelCapabilityProfiles.setState({
      profiles: { m1: { profile: 'custom', base: 'balanced', maxTools: 2, contextBudget: 2048, toolAccess: 'essential' } }, hydrated: true,
    });
    const custom = resolveCapabilityProfile(model);
    expect(custom.label).toBe('Custom');
    expect(custom.contextBudget).toBe(2048);
    expect(applyCapabilityToolLimit(tools, custom)).toEqual(['web_search', 'coding_task']);
    expect(filterToolsByAccess(['web_search', 'coding_task', 'calculator'], custom)).toEqual(['coding_task', 'calculator']);
  });

  it('keeps the coding path reachable for limited profiles and puts website tools first', () => {
    const tools = ['web_search', 'run_shell', 'search_code', 'coding_task', 'create_web_page'];
    expect(prioritizeToolsForTurn(tools, { codingChat: true, message: 'make a simple news test website' }))
      .toEqual(['create_web_page', 'coding_task', 'search_code', 'run_shell', 'web_search']);
    expect(prioritizeToolsForTurn(tools, { codingChat: true, message: 'fix the parser' })[0]).toBe('coding_task');
    expect(prioritizeToolsForTurn(tools, { codingChat: false, message: 'website' })).toEqual(tools);
    expect(essentialCodingTool('make a simple news test website', tools)).toBe('create_web_page');
    expect(essentialCodingTool('fix the parser', tools)).toBe('coding_task');
    expect(essentialCodingTool('hello', ['web_search'])).toBeNull();
  });

  it('keeps instruction notes ordered by profile and reduces prompt load for limited models', () => {
    const sections = (profile: 'limited' | 'balanced' | 'expanded') => [
      { id: 'role', label: 'Role and rules', content: 'You are a careful assistant. Follow safety rules.' },
      { id: 'chat', label: 'Chat instructions', content: '' },
      { id: 'memory', label: 'Memory and lessons', content: profile === 'limited' ? '' : 'A remembered preference that is useful.' },
      { id: 'skills', label: 'Skills', content: profile === 'limited' ? '' : 'A relevant skill with a longer explanation of the steps.' },
      { id: 'capability', label: 'Model profile', content: capabilityNote(resolveCapabilityProfileWith(profile)) },
    ];
    const resolved = (p: 'limited' | 'balanced' | 'expanded') => {
      useModelCapabilityProfiles.setState({ profiles: { m1: { profile: p, base: p } }, hydrated: true });
      return resolveCapabilityProfile(model);
    };
    const resolveCapabilityProfileWith = resolved;
    const limited = composeSystemPrompt(sections('limited'));
    const balanced = composeSystemPrompt(sections('balanced'));
    const expanded = composeSystemPrompt(sections('expanded'));
    expect(limited.length).toBeLessThan(balanced.length);
    expect(balanced.length).toBeLessThan(expanded.length);
    expect(limited).toContain('## Role and rules');
    expect(limited).not.toContain('## Memory and lessons');
    for (const prompt of [limited, balanced, expanded]) expect(prompt).toContain('## Role and rules');
  });
});

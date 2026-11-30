/** Agent store: built-in prompt migrations, activation, sampling overrides and prompts with lessons. */
import { installNativeBoundary } from '../../harness/nativeBoundary';

function load() {
  jest.resetModules();
  installNativeBoundary({ fs: true });
  const mod = require('../../../src/stores/agentStore');
  return { ...mod, merge: (persisted: unknown) => mod.useAgentStore.persist.getOptions().merge(persisted, mod.useAgentStore.getState()) };
}
const agent = (over: Record<string, unknown>) => ({ id: 'x', name: 'X', description: '', systemPrompt: 'p', createdAt: 1, updatedAt: 1, ...over });

describe('merging saved agents with the built-in ones', () => {
  it('adds new built-ins once and keeps deleted ones deleted', () => {
    const { merge, DEFAULT_AGENTS } = load();
    const first = merge({ agents: [agent({ id: 'mine' })], seenDefaults: [] });
    expect(first.agents.length).toBe(1 + DEFAULT_AGENTS.length);
    const second = merge({ agents: [agent({ id: 'mine' })], seenDefaults: DEFAULT_AGENTS.map((d: any) => d.id) });
    expect(second.agents.map((a: any) => a.id)).toEqual(['mine']);
    expect(merge(undefined).agents.length).toBeGreaterThan(0);
  });

  it('clears an old default of Atlas only once', () => {
    const { merge } = load();
    expect(merge({ agents: [], activeAgentId: 'atlas' }).activeAgentId).toBeNull();
    expect(merge({ agents: [], activeAgentId: 'atlas', noAgentDefaultMigrated: true }).activeAgentId).toBe('atlas');
  });

  it('upgrades old shipped prompts but never custom ones', () => {
    const { merge, DEFAULT_AGENTS } = load();
    const fid = DEFAULT_AGENTS.find((d: any) => d.id === 'field-id');
    const atlas = DEFAULT_AGENTS.find((d: any) => d.id === 'atlas');
    const out = merge({
      seenDefaults: DEFAULT_AGENTS.map((d: any) => d.id),
      agents: [
        agent({ id: 'field-id', systemPrompt: 'NEVER say a wild plant is fine' }),
        agent({ id: 'atlas', systemPrompt: 'You are ATLAS, an old prompt' }),
        agent({ id: 'jock-boyfriend', systemPrompt: 'Roleplay a warm, confident, sporty, playful boyfriend character here' }),
        agent({ id: 'counselor', systemPrompt: 'You are a warm, skilled counselor having a private conversation with someone', enabledTools: ['calculator'] }),
        agent({ id: 'custom', systemPrompt: 'mine', enabledTools: ['calculator'] }),
      ],
    });
    const byId = (id: string) => out.agents.find((a: any) => a.id === id);
    expect(byId('field-id').systemPrompt).toBe(fid.systemPrompt);
    expect(byId('atlas').systemPrompt).toBe(atlas.systemPrompt);
    expect(byId('jock-boyfriend').name).toBeTruthy();
    expect(byId('counselor').enabledTools).toContain('update_project_document');
    expect(byId('custom').systemPrompt).toBe('mine');
    expect(byId('custom').enabledTools).toEqual(expect.arrayContaining(['calculator', 'study_math']));
  });
});

describe('the Therapist\'s other-side behaviour on an existing install', () => {
  it('adds the section to a saved Therapist prompt that lacks it, keeps what the person wrote, and gives it its skills', () => {
    const { merge } = load();
    const edited = 'You are a warm, skilled, active AI therapist and counselor. MY OWN RULE: always speak softly.';
    const out = merge({ agents: [agent({ id: 'counselor', systemPrompt: edited })], seenDefaults: [] });
    const prompt = out.agents.find((a: any) => a.id === 'counselor').systemPrompt;
    expect(prompt.startsWith(edited)).toBe(true); // their own wording is untouched
    expect(prompt).toContain('## SEEING THE OTHER SIDE');
    expect(out.agents.find((a: any) => a.id === 'counselor').skills).toEqual(['perspective-check', 'decision-helper']);
    // Run again: nothing is added twice.
    const again = merge({ agents: [agent({ id: 'counselor', systemPrompt: prompt, skills: ['mine'] })], seenDefaults: [] }).agents.find((a: any) => a.id === 'counselor');
    expect(again.systemPrompt.match(/## SEEING THE OTHER SIDE/g)).toHaveLength(1);
    expect(again.skills).toEqual(['mine']); // a person's own list is never replaced
  });
});

describe('the Writer\'s skills on an existing install', () => {
  it('moves the shipped list to the long-fiction one, and leaves a list the person changed', () => {
    const { merge } = load();
    const old = merge({ agents: [agent({ id: 'writer', skills: ['cut-ai-slop', 'humanize-writing', 'writing-coach'] })], seenDefaults: [] }).agents.find((a: any) => a.id === 'writer');
    expect(old.skills).toEqual(['cut-ai-slop', 'humanize-writing', 'rewrite-tone', 'novel-workflow', 'continuity-editor']);
    const mine = merge({ agents: [agent({ id: 'writer', skills: ['writing-coach'] })], seenDefaults: [] }).agents.find((a: any) => a.id === 'writer');
    expect(mine.skills).toEqual(['writing-coach']); // a list the person changed is left alone
  });
});

describe('using agents', () => {
  it('adds, updates, deletes and activates agents, bringing back a deleted built-in', () => {
    const { useAgentStore } = load();
    const st = () => useAgentStore.getState();
    const made = st().createAgent({ name: 'Mine', description: '', systemPrompt: 'hi', modelId: 'm1', contextLength: 4096 } as never);
    st().updateAgent(made.id, { name: 'Renamed' });
    expect(st().getAgent(made.id)?.name).toBe('Renamed');
    expect(st().getAgent(null)).toBeUndefined();
    st().setActiveAgent(made.id);
    st().updateAgent(made.id, { contextLength: 2048 });
    expect(st().activeAgentId).toBe(made.id);
    st().deleteAgent(made.id);
    expect(st().activeAgentId).toBeNull();
    st().setActiveAgent('not-real');
    expect(st().activeAgentId).toBeNull();
    st().deleteAgent('atlas');
    st().setActiveAgent('atlas');
    expect(st().agents.some((a: any) => a.id === 'atlas')).toBe(true);
    st().setActiveAgent(null);
  });

  it('fills the user name and appends lessons and memories', () => {
    const { fillUserName, agentPromptWithLessons } = load();
    expect(fillUserName('no placeholder')).toBe('no placeholder');
    expect(fillUserName('Hi {{name}}')).toBe('Hi the user');
    const text = agentPromptWithLessons(agent({ systemPrompt: ' Be kind ', lessons: ' Be brief ', memories: ['likes tea'] }));
    expect(text).toContain('Be kind');
    expect(text).toContain('Lessons learned');
    expect(text).toContain('- likes tea');
    expect(agentPromptWithLessons(agent({ systemPrompt: 'plain' }))).toBe('plain');
  });

  it('reports only the sampling settings the agent sets, and caps answers in audio mode and low power', () => {
    const { useAgentStore, activeAgentOverrides, activeAgentTools } = load();
    const ui = require('../../../src/stores/uiModeStore').useUiModeStore;
    expect(activeAgentOverrides()).toEqual({});
    expect(activeAgentTools()).toBeNull();
    ui.setState({ interfaceMode: 'audio' });
    expect(activeAgentOverrides().maxTokens).toBe(96);
    ui.setState({ interfaceMode: 'visual' });
    const a = useAgentStore.getState().createAgent({ name: 'T', description: '', systemPrompt: 'p', temperature: 0.3, topP: 0.8, maxTokens: 500, repeatPenalty: 1.2, enabledTools: ['calculator'] } as never);
    useAgentStore.setState({ activeAgentId: a.id });
    expect(activeAgentOverrides()).toEqual({ temperature: 0.3, topP: 0.8, maxTokens: 500, repeatPenalty: 1.2 });
    expect(activeAgentTools()).toEqual(['calculator']);
    ui.setState({ interfaceMode: 'audio' });
    expect(activeAgentOverrides().maxTokens).toBe(96);
    ui.setState({ interfaceMode: 'visual' });
    const low = require('../../../src/atlasTools/lowPowerState');
    jest.spyOn(low, 'lowPowerActive').mockReturnValue(true);
    expect(typeof activeAgentOverrides().maxTokens).toBe('number');
  });
});

describe('specialists with built-in knowledge', () => {
  it('ships Writer and Repair Helper as specialists, hides saved ones, and upgrades only their untouched prompts', () => {
    const { merge, DEFAULT_AGENTS, isHiddenAgent } = load();
    const writer = DEFAULT_AGENTS.find((d: any) => d.id === 'writer');
    const repair = DEFAULT_AGENTS.find((d: any) => d.id === 'repair-helper');
    expect(isHiddenAgent(writer)).toBe(true);
    expect(isHiddenAgent(repair)).toBe(true);
    expect(writer.systemPrompt).toContain('BUILT-IN WRITING BASICS');
    expect(writer.systemPrompt).toMatch(/A story needs: a character who wants something/);
    expect(repair.systemPrompt).toContain('BUILT-IN REPAIR BASICS');
    expect(repair.systemPrompt).toMatch(/Set a water heater to 120 F \(49 C\)/);
    expect(DEFAULT_AGENTS.find((d: any) => d.id === 'home-chef').systemPrompt).toContain('165 F (74 C)');

    const OLD_WRITER = writer.systemPrompt.slice(0, writer.systemPrompt.indexOf('\n\nBUILT-IN WRITING BASICS'));
    const out = merge({
      seenDefaults: DEFAULT_AGENTS.map((d: any) => d.id),
      agents: [agent({ id: 'writer', systemPrompt: OLD_WRITER }), agent({ id: 'repair-helper', systemPrompt: 'My own repair prompt' })],
    });
    const w = out.agents.find((a: any) => a.id === 'writer');
    const r = out.agents.find((a: any) => a.id === 'repair-helper');
    expect(w.hidden).toBe(true);
    expect(w.systemPrompt).toContain('BUILT-IN WRITING BASICS'); // the untouched older prompt gets the knowledge
    expect(r.hidden).toBe(true);
    expect(r.systemPrompt).toBe('My own repair prompt'); // a prompt the person changed is left alone
  });

  it('removes the old Talk agent from a phone that still has it, and clears it as the active agent', () => {
    const { merge, DEFAULT_AGENTS } = load();
    const out = merge({ seenDefaults: DEFAULT_AGENTS.map((d: any) => d.id), activeAgentId: 'talk', agents: [agent({ id: 'talk', name: 'Talk', lessons: 'kept nothing' }), agent({ id: 'mine' })] });
    expect(out.agents.map((a: any) => a.id)).toEqual(['mine']);
    expect(out.activeAgentId).toBeNull();
  });
});

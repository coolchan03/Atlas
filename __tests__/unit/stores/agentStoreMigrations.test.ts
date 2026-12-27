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
    // Shelly and Cody are always restored as Agents unless the person archived them; other deleted built-ins stay deleted.
    const seen = DEFAULT_AGENTS.map((d: any) => d.id);
    const second = merge({ agents: [agent({ id: 'mine' })], seenDefaults: seen });
    expect(second.agents.map((a: any) => a.id)).toEqual(['mine', 'phone-assistant', 'security-reviewer']);
    const archived = merge({ agents: [agent({ id: 'mine' })], seenDefaults: seen, archivedAgents: { 'phone-assistant': agent({ id: 'phone-assistant' }), 'security-reviewer': agent({ id: 'security-reviewer' }) } });
    expect(archived.agents.map((a: any) => a.id)).toEqual(['mine']);
    expect(merge(undefined).agents.length).toBeGreaterThan(0);
  });

  it('lists Shelly and Cody as Agents even when an older save marked them as hidden specialists', () => {
    const { merge, DEFAULT_AGENTS, isHiddenAgent } = load();
    const seen = DEFAULT_AGENTS.map((d: any) => d.id);
    const out = merge({
      seenDefaults: seen,
      agents: [
        agent({ id: 'phone-assistant', name: 'Shelly', hidden: true }),
        agent({ id: 'security-reviewer', name: 'Cody', hidden: true }),
      ],
    });
    expect(out.agents.find((a: any) => a.id === 'phone-assistant').hidden).toBe(false);
    expect(out.agents.find((a: any) => a.id === 'security-reviewer').hidden).toBe(false);
    expect(isHiddenAgent(out.agents.find((a: any) => a.id === 'phone-assistant'))).toBe(false);
    expect(isHiddenAgent(out.agents.find((a: any) => a.id === 'security-reviewer'))).toBe(false);
  });

  it('renames the old Assistant agent to Shelly and the untouched Security Reviewer to Cody', () => {
    const { merge, DEFAULT_AGENTS } = load();
    const seen = DEFAULT_AGENTS.map((d: any) => d.id);
    const oldDesc = 'Reads code or a setup and lists real security problems, worst first, each with a fix';
    const out = merge({
      seenDefaults: seen,
      agents: [
        agent({ id: 'phone-assistant', name: 'Assistant' }),
        agent({ id: 'security-reviewer', name: 'Security Reviewer', description: oldDesc }),
      ],
    });
    expect(out.agents.find((a: any) => a.id === 'phone-assistant').name).toBe('Shelly');
    expect(out.agents.find((a: any) => a.id === 'security-reviewer').name).toBe('Cody');
    expect(out.agents.find((a: any) => a.id === 'security-reviewer').description).toMatch(/Code and security reviewer/);
    const renamed = merge({ seenDefaults: seen, agents: [agent({ id: 'phone-assistant', name: 'Phone Assistant' })] });
    expect(renamed.agents.find((a: any) => a.id === 'phone-assistant').name).toBe('Shelly');
    const custom = merge({ seenDefaults: seen, agents: [agent({ id: 'security-reviewer', name: 'My Reviewer', description: 'custom' })] });
    expect(custom.agents.find((a: any) => a.id === 'security-reviewer').name).toBe('My Reviewer');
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

  it('fills the user name and appends relevant lessons and memories', () => {
    const { fillUserName, agentPromptWithLessons } = load();
    expect(fillUserName('no placeholder')).toBe('no placeholder');
    expect(fillUserName('Hi {{name}}')).toBe('Hi the user');
    const text = agentPromptWithLessons(agent({ systemPrompt: ' Be kind ', lessons: ' Be brief ', memories: ['likes tea'] }), undefined, 'please be brief');
    expect(text).toContain('Be kind');
    expect(text).toContain('Lessons learned');
    expect(text).toContain('- likes tea');
    expect(agentPromptWithLessons(agent({ systemPrompt: 'plain' }))).toBe('plain');
  });

  it('keeps an agent\'s tax lesson out of unrelated work and includes it for tax questions', () => {
    const { agentPromptWithLessons } = load();
    const a = agent({ id: 'tax', name: 'Helper', systemPrompt: 'You help with everyday tasks.', lessons: '- Home office tax deductions need a dedicated space' });
    expect(agentPromptWithLessons(a, undefined, 'Fix the CSS layout of this page')).not.toContain('Home office');
    expect(agentPromptWithLessons(a, undefined, 'Can I claim home office deductions on my taxes?')).toContain('Home office tax deductions');
  });

  it('uses an agent\'s own name and prompt when no turn text is given', () => {
    const { agentPromptWithLessons } = load();
    const taxAgent = agent({ id: 'tax', name: 'Taxes helper', systemPrompt: 'You are a tax expert for small businesses.', lessons: '- Home office tax deductions need a dedicated space' });
    expect(agentPromptWithLessons(taxAgent)).toContain('Home office tax deductions');
    const general = agent({ id: 'g', name: 'Helper', systemPrompt: 'You help with everyday tasks.', lessons: '- Home office tax deductions need a dedicated space' });
    expect(agentPromptWithLessons(general)).not.toContain('Home office');
  });

  it('caps agent lessons and keeps the newest relevant lines', () => {
    const { agentPromptWithLessons } = load();
    const { AGENT_LESSONS_CHARS } = require('../../../src/learning/experts');
    const oldLines = Array.from({ length: 200 }, (_, i) => `old item ${i} uses oil`).join('\n');
    const lessons = `${oldLines}\nNEWEST oil note`;
    const prompt = agentPromptWithLessons(agent({ systemPrompt: 'p', lessons }), undefined, 'oil newest');
    expect(prompt).toContain('NEWEST oil note');
    const included = prompt.split('Lessons learned from practice (follow these):\n')[1];
    expect(included.length).toBeLessThanOrEqual(AGENT_LESSONS_CHARS);
    expect(included).not.toContain('old item 0 ');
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

  it('adds the book document rules to the earlier shipped Writer prompt and keeps a custom one', () => {
    const { merge, DEFAULT_AGENTS } = load();
    const writer = DEFAULT_AGENTS.find((d: any) => d.id === 'writer');
    const beforeBook = writer.systemPrompt.slice(0, writer.systemPrompt.indexOf('\n\nBOOK BOOKKEEPING'));
    expect(beforeBook).toContain('BUILT-IN WRITING BASICS');
    const out = merge({
      seenDefaults: DEFAULT_AGENTS.map((d: any) => d.id),
      agents: [agent({ id: 'writer', systemPrompt: beforeBook }), agent({ id: 'custom-writer-test', systemPrompt: 'my own writing prompt' })],
    });
    const upgraded = out.agents.find((a: any) => a.id === 'writer');
    expect(upgraded.systemPrompt).toContain('BOOK BOOKKEEPING');
    expect(upgraded.systemPrompt).toContain('Book so far.md');
    expect(upgraded.systemPrompt).toContain('BUILT-IN WRITING BASICS');
    expect(upgraded.systemPrompt.match(/BOOK BOOKKEEPING/g)).toHaveLength(1);
    expect(out.agents.find((a: any) => a.id === 'custom-writer-test').systemPrompt).toBe('my own writing prompt');
  });

  it('removes the old Talk agent from a phone that still has it, and clears it as the active agent', () => {
    const { merge, DEFAULT_AGENTS } = load();
    const out = merge({ seenDefaults: DEFAULT_AGENTS.map((d: any) => d.id), activeAgentId: 'talk', agents: [agent({ id: 'talk', name: 'Talk', lessons: 'kept nothing' }), agent({ id: 'mine' })] });
    expect(out.agents.map((a: any) => a.id)).toEqual(['mine', 'phone-assistant', 'security-reviewer']);
    expect(out.activeAgentId).toBeNull();
  });
});

describe('the Coder prompt', () => {
  it('gives an untouched older Coder prompt the new one, and leaves an edited one alone', () => {
    const { merge, DEFAULT_AGENTS } = load();
    const { OLD_CODER_PROMPT } = require('../../../src/coding/coderPrompt');
    const { CODER_AGENT } = require('../../../src/coding/coderAgent');
    const seen = DEFAULT_AGENTS.map((d: any) => d.id);
    const old = merge({ seenDefaults: seen, agents: [agent({ id: CODER_AGENT.id, systemPrompt: OLD_CODER_PROMPT })] }).agents[0];
    expect(old.systemPrompt).toBe(CODER_AGENT.systemPrompt);
    expect(old.systemPrompt).toContain('search_code');
    const mine = merge({ seenDefaults: seen, agents: [agent({ id: CODER_AGENT.id, systemPrompt: 'my own coder' })] }).agents[0];
    expect(mine.systemPrompt).toBe('my own coder');
  });

  it('gives the 0.0.271 Coder prompt the autonomy prompt, so a coding chat plans and builds without asking at each step', () => {
    const { merge, DEFAULT_AGENTS } = load();
    const { PREV_CODER_PROMPT } = require('../../../src/coding/coderPrompt');
    const { CODER_AGENT } = require('../../../src/coding/coderAgent');
    const seen = DEFAULT_AGENTS.map((d: any) => d.id);
    const upgraded = merge({ seenDefaults: seen, agents: [agent({ id: CODER_AGENT.id, systemPrompt: PREV_CODER_PROMPT })] }).agents[0];
    expect(upgraded.systemPrompt).toBe(CODER_AGENT.systemPrompt);
    expect(upgraded.systemPrompt).toMatch(/that is the whole order/);
  });

  it('gives the 0.0.276 Coder prompt the new one, so the model is not told coding_task refuses a big job', () => {
    const { merge, DEFAULT_AGENTS } = load();
    const { LAST_CODER_PROMPT } = require('../../../src/coding/coderPrompt');
    const { CODER_AGENT } = require('../../../src/coding/coderAgent');
    const seen = DEFAULT_AGENTS.map((d: any) => d.id);
    const upgraded = merge({ seenDefaults: seen, agents: [agent({ id: CODER_AGENT.id, systemPrompt: LAST_CODER_PROMPT })] }).agents[0];
    expect(upgraded.systemPrompt).toBe(CODER_AGENT.systemPrompt);
    expect(upgraded.systemPrompt).not.toMatch(/coding_task refuses a big job/);
  });
});

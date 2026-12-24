/** Built-in agent portraits and fallback order (blueprint addendum A01-A04, T01-T03). */
import {
  AGENT_PORTRAIT_VARIANTS, BUILT_IN_AGENT_IDS, BUILTIN_AGENT_PORTRAITS, PORTRAIT_LABELS,
  agentCategoryLabel, agentPortraitId, agentPortraitVariant, isBuiltInAgent, isValidPortraitId, resolveAgentPortrait,
} from '../../../src/agents/agentArt';
import { BUILTIN_AGENT_PORTRAIT_ART } from '../../../src/agents/builtinPortraitArt';

describe('agent portrait manifest', () => {
  it('covers every shipped agent and uses only known variants', () => {
    for (const id of BUILT_IN_AGENT_IDS) {
      expect(BUILTIN_AGENT_PORTRAITS[id]).toBeTruthy();
      expect(isValidPortraitId(BUILTIN_AGENT_PORTRAITS[id])).toBe(true);
      expect(isBuiltInAgent(id)).toBe(true);
    }
    expect(isBuiltInAgent('made-up-agent')).toBe(false);
    expect(AGENT_PORTRAIT_VARIANTS).toHaveLength(17);
    expect(Object.keys(PORTRAIT_LABELS).sort()).toEqual([...AGENT_PORTRAIT_VARIANTS].sort());
  });

  it('lists exactly the agents that ship in the store, so none is labeled Custom', () => {
    const { DEFAULT_AGENTS } = require('../../../src/stores/agentStore');
    const shipped = (DEFAULT_AGENTS as Array<{ id: string }>).map((a) => a.id).sort();
    expect([...BUILT_IN_AGENT_IDS].sort()).toEqual(shipped);
  });

  it('gives every built-in agent except the Shelly phone assistant a dedicated distinct picture', () => {
    const dedicated = BUILT_IN_AGENT_IDS.filter((id) => id !== 'phone-assistant');
    const sources = dedicated.map((id) => BUILTIN_AGENT_PORTRAIT_ART[id]);
    expect(sources.every(Boolean)).toBe(true);
    expect(new Set(sources).size).toBe(dedicated.length);
    for (const id of dedicated) {
      expect(resolveAgentPortrait({ id, name: id }).bundledSource).toBe(BUILTIN_AGENT_PORTRAIT_ART[id]);
    }
    expect(resolveAgentPortrait({ id: 'phone-assistant', name: 'Shelly' }).bundledSource).toBeUndefined();
    expect(resolveAgentPortrait({ id: 'coder', name: 'Coder', portraitId: 'research' }).bundledSource).toBeUndefined();
  });

  it('gives each prominent work agent and each pal a different picture', () => {
    const work = ['phone-assistant', 'atlas', 'coder', 'counselor'].map((id) => BUILTIN_AGENT_PORTRAITS[id]);
    expect(new Set(work).size).toBe(work.length);
    const pals = ['friend', 'jock-boyfriend', 'girlfriend', 'mentor'].map((id) => BUILTIN_AGENT_PORTRAITS[id]);
    expect(new Set(pals).size).toBe(pals.length);
    expect(new Set([...work, ...pals]).size).toBe(work.length + pals.length);
  });

  it('describes categories and built-in status in plain words', () => {
    expect(agentCategoryLabel({ id: 'phone-assistant', name: 'Shelly' })).toBe('Built-in Agent');
    expect(agentCategoryLabel({ id: 'writer', name: 'Writer', hidden: true })).toBe('Specialist');
    expect(agentCategoryLabel({ id: 'friend', name: 'Friend', kind: 'pal' })).toBe('Pal');
    expect(agentCategoryLabel({ id: 'mine', name: 'Mine' })).toBe('Custom Agent');
  });

  it('resolves custom image first, then chosen id, built-in role, category fallback and mascot', () => {
    const custom = resolveAgentPortrait({ id: 'coder', name: 'Coder', portraitUri: 'file:///me.png', portraitStyle: 'portrait' });
    expect(custom).toMatchObject({ custom: true, uri: 'file:///me.png', variant: 'coding', style: 'portrait' });

    expect(agentPortraitVariant({ id: 'coder', name: 'Coder', portraitId: 'research' })).toBe('research');
    expect(agentPortraitVariant({ id: 'coder', name: 'Coder', portraitId: 'not-a-variant' })).toBe('coding');
    expect(agentPortraitId({ id: 'phone-assistant', name: 'Shelly' })).toBe('mascot');
    expect(agentPortraitVariant({ id: 'mine', name: 'Mine' })).toBe('desk');
    expect(agentPortraitVariant({ id: 'mine', name: 'Mine', kind: 'pal' })).toBe('joyful');
    expect(agentPortraitVariant({ id: 'mine', name: 'Mine', hidden: true })).toBe('review');
    expect(agentPortraitVariant({ id: '', name: '' })).toBe('mascot');

    const normal = resolveAgentPortrait({ id: 'friend', name: 'Friend', kind: 'pal' });
    expect(normal).toMatchObject({ custom: false, variant: 'joyful', style: 'mascot', portraitId: 'joyful' });
  });
});

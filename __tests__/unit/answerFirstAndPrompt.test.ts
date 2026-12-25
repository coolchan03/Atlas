import { aiStyleNote, ANSWER_FIRST } from '../../src/services/aiStyle';
import { ACTIONS, IMPROVE_PROMPT } from '../../src/components/RewriteButton';
import { EXTRA_AGENTS } from '../../src/stores/extraAgents';
import { DEFAULT_AGENTS } from '../../src/stores/agentStore';
import { SKILL_LIBRARY } from '../../src/skills/library';

describe('straight-to-the-point replies', () => {
  it('adds the answer-first rule only when it is switched on', () => {
    expect(aiStyleNote({ answerFirst: true })).toContain(ANSWER_FIRST);
    expect(aiStyleNote({})).not.toContain(ANSWER_FIRST);
  });
});

describe('prompt improver', () => {
  it('is the first rewrite choice and never answers the request', () => {
    expect(ACTIONS[0].instruction).toBe(IMPROVE_PROMPT);
    expect(IMPROVE_PROMPT).toContain('Do not answer the request');
  });
});

describe('new specialist agents', () => {
  it('ship with unique ids, with Shelly and Cody as visible Agents and the other extras as specialists', () => {
    const ids = DEFAULT_AGENTS.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const a of EXTRA_AGENTS) expect(ids).toContain(a.id);
    expect(DEFAULT_AGENTS.find((a) => a.id === 'phone-assistant')).toMatchObject({ name: 'Shelly' });
    expect(DEFAULT_AGENTS.find((a) => a.id === 'phone-assistant')?.hidden).not.toBe(true);
    expect(DEFAULT_AGENTS.find((a) => a.id === 'security-reviewer')?.hidden).toBe(false);
    for (const id of ['product-manager', 'frontend-developer', 'growth-marketer']) {
      expect(DEFAULT_AGENTS.find((a) => a.id === id)?.hidden).toBe(true);
    }
  });
  it('only name skills that exist in the library', () => {
    const names = new Set(SKILL_LIBRARY.map((s) => s.name));
    for (const a of EXTRA_AGENTS) for (const s of a.skills ?? []) expect(names.has(s)).toBe(true);
  });
});

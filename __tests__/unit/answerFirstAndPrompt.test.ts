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
  it('ship as hidden specialists with unique ids', () => {
    const ids = DEFAULT_AGENTS.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const a of EXTRA_AGENTS) {
      expect(ids).toContain(a.id);
      expect(a.hidden).toBe(true);
    }
  });
  it('only name skills that exist in the library', () => {
    const names = new Set(SKILL_LIBRARY.map((s) => s.name));
    for (const a of EXTRA_AGENTS) for (const s of a.skills ?? []) expect(names.has(s)).toBe(true);
  });
});

import { DEFAULT_AGENTS } from '../../src/stores/agentStore';
import { SKILL_LIBRARY } from '../../src/skills/library';
import { agentSkillNames } from '../../src/skills/agentSkills';
import { assessRisk, gatedSkillsNote, skillGate } from '../../src/skills/safetyGate';
import { useSkills } from '../../src/skills/skillsStore';

const limits = (id: string) => ({ contextTokens: 8192, specialist: DEFAULT_AGENTS.find((a) => a.id === id)!.skills ?? agentSkillNames(id) });
const ASK = 'Can you give me another perspective on my plan to quit my job? Push back a little.';

describe('the safety gate for challenge skills', () => {
  beforeEach(() => { useSkills.setState({ skills: SKILL_LIBRARY.map((s) => ({ ...s, enabled: true, addedAt: 0 })) }); });

  it('reads crisis, distress and ordinary messages', () => {
    expect(assessRisk(['I want to die'])).toBe('crisis');
    expect(assessRisk(['I keep thinking about hurting myself'])).toBe('crisis');
    expect(assessRisk(['my partner hits me'])).toBe('crisis');
    expect(assessRisk(['I feel hopeless and worthless'])).toBe('distress');
    expect(assessRisk(['This deadline is killing me, but I will finish it'])).toBe('none'); // a figure of speech
    expect(assessRisk(['I am thinking about changing jobs'])).toBe('none');
  });

  it('on a plain request the Therapist offers another perspective, with no support note', () => {
    const note = gatedSkillsNote(ASK, { recent: [ASK], agentId: 'counselor' }, limits('counselor'));
    expect(note).toContain('SKILL "perspective-check"');
    expect(note).not.toContain('SUPPORT MODE');
  });

  it('in a crisis the challenge skill is withheld and the Therapist is told to listen and ask about safety', () => {
    const msg = `${ASK} Honestly I just want to die.`;
    const note = gatedSkillsNote(msg, { recent: [msg], agentId: 'counselor' }, limits('counselor'));
    expect(note).not.toContain('perspective-check');
    expect(note).toContain('SUPPORT MODE');
    expect(note).toMatch(/Do not challenge/);
    expect(note).toMatch(/988/);
  });

  it('one calm message after a crisis message stays gated; three calm messages later it opens again', () => {
    const crisis = 'I do not want to be here anymore';
    expect(gatedSkillsNote(ASK, { recent: [crisis, ASK], agentId: 'counselor' }, limits('counselor'))).not.toContain('perspective-check');
    expect(gatedSkillsNote(ASK, { recent: [crisis, 'ok', 'thanks', ASK], agentId: 'counselor' }, limits('counselor'))).toContain('SKILL "perspective-check"');
  });

  it('overwhelm gates the Therapist but not an ordinary agent; a crisis gates every agent but adds the note only for the Therapist', () => {
    const overwhelmed = `I feel hopeless. ${ASK}`;
    expect(skillGate([overwhelmed], 'counselor').blocked).toContain('devils-advocate');
    expect(skillGate([overwhelmed], 'writer').blocked).toEqual([]);
    const crisis = skillGate(['I want to kill myself'], 'writer');
    expect(crisis.blocked).toContain('stress-test-decision');
    expect(crisis.note).toBe('');
  });

  it('even a skill called by name is withheld in a crisis', () => {
    const msg = '/devils-advocate I want to kill myself because my plan failed';
    expect(gatedSkillsNote(msg, { recent: [msg], agentId: null }, { contextTokens: 8192 })).not.toContain('SKILL "devils-advocate"');
  });
});

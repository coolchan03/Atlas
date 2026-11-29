import { fillSkill, skillQuery, suggestSkills } from '../../src/skills/suggest';

const skill = (name: string, extra: object = {}) => ({ name, description: `${name} does things`, body: 'b', userInvocable: true, needs: [], enabled: true, addedAt: 1, ...extra }) as any;
const SKILLS = [skill('summarize-notes'), skill('plan-trip'), skill('write-memo'), skill('summary-table'), skill('hidden', { userInvocable: false }), skill('off', { enabled: false }), skill('trip-budget')];

describe('suggesting skills while typing /', () => {
  it('lists every callable skill for a lone slash, in alphabetical order, leaving out switched-off and non-callable ones', () => {
    expect(suggestSkills('/', SKILLS).map((s) => s.name)).toEqual(['plan-trip', 'summarize-notes', 'summary-table', 'trip-budget', 'write-memo']);
  });
  it('narrows as letters are typed: names that start with them first, then names that contain them', () => {
    expect(suggestSkills('/su', SKILLS).map((s) => s.name)).toEqual(['summarize-notes', 'summary-table']);
    expect(suggestSkills('/trip', SKILLS).map((s) => s.name)).toEqual(['trip-budget', 'plan-trip']);
    expect(suggestSkills('/SUMMARIZE', SKILLS).map((s) => s.name)).toEqual(['summarize-notes']);
    expect(suggestSkills('/zzz', SKILLS)).toEqual([]);
  });
  it('only suggests while the person is still on the skill name', () => {
    expect(skillQuery('/plan')).toBe('plan');
    expect(skillQuery('  /plan')).toBe('plan');
    expect(skillQuery('/plan-trip to Rome')).toBeNull();
    expect(skillQuery('hello /plan')).toBeNull();
    expect(skillQuery('')).toBeNull();
    expect(suggestSkills('plan a trip', SKILLS)).toEqual([]);
  });
  it('fills in the name with a space after it, carrying the description along', () => {
    expect(fillSkill('plan-trip')).toBe('/plan-trip ');
    expect(suggestSkills('/plan', SKILLS)[0]).toEqual({ name: 'plan-trip', description: 'plan-trip does things' });
  });
});

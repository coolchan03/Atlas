import { skillSuggestions } from '../../../src/skills/selectSkills';
import type { Skill } from '../../../src/skills/skillsStore';

const skill = (name: string, extra: Partial<Skill> = {}): Skill => ({ name, description: '', body: '', enabled: true, userInvocable: true, ...extra } as Skill);

it('suggests enabled, callable skills that start with what is typed after a slash', () => {
  const skills = [skill('summarize-notes'), skill('summary-table'), skill('translate'), skill('hidden', { userInvocable: false }), skill('summaries', { enabled: false })];
  expect(skillSuggestions('/sum', skills).map((s) => s.name)).toEqual(['summarize-notes', 'summary-table']);
  expect(skillSuggestions('/', skills).map((s) => s.name)).toEqual(['summarize-notes', 'summary-table', 'translate']);
  expect(skillSuggestions('/sum table', skills)).toEqual([]);
  expect(skillSuggestions('hello', skills)).toEqual([]);
});

import { PACK_SKILLS } from '../../../src/skills/packs';
import { skillInstructions } from '../../../src/skills/selectSkills';

const skill = (name: string) => ({ ...PACK_SKILLS.find((s) => s.name === name)!, id: name, enabled: true }) as never;

it('a bundled skill says when it mentions a file or another app\'s tool that this app does not have', () => {
  expect(skillInstructions(skill('competitor-scan'), 'scan my competitors', 8192)).toContain('not included: assets/template.html');
  expect(skillInstructions(skill('case-study'), 'write a case study', 8192)).toContain('AskUserQuestion means: ask the person in your reply');
});

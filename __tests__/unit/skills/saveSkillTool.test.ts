import { parseSkill } from '../../../src/skills/parseSkill';
import { useSkills } from '../../../src/skills/skillsStore';
import { buildSkillDraft, runSaveSkillTool } from '../../../src/skills/saveSkillTool';

jest.mock('../../../src/atlasTools/deviceTools', () => ({
  confirm: jest.fn(),
}));

const { confirm } = require('../../../src/atlasTools/deviceTools');

const draft = {
  name: 'Weekly Bookkeeping',
  description: 'Use when the person asks for the weekly bookkeeping review or recurring reconciliation steps.',
  instructions: '# Steps\n1. Open the ledger.\n2. Compare each bank line with the record.\n3. List what is missing.',
};

beforeEach(() => {
  useSkills.setState({ skills: [] });
  jest.clearAllMocks();
});

describe('saving a skill the assistant wrote', () => {
  it('builds a valid skill file and refuses drafts that break the skill rules', () => {
    const built = buildSkillDraft(draft);
    expect(built.parsed.name).toBe('weekly-bookkeeping');
    expect(built.parsed.description).toContain('Use when');
    expect(built.parsed.body).toContain('Compare each bank line');
    expect(() => buildSkillDraft({ ...draft, name: '' })).toThrow(/name/);
    expect(() => buildSkillDraft({ ...draft, description: 'Helps with books.' })).toThrow(/needs these fixes/);
    expect(() => buildSkillDraft({ ...draft, instructions: '' })).toThrow(/steps/);
  });

  it('asks the person first and saves only after a yes', async () => {
    (confirm as jest.Mock).mockResolvedValueOnce(false);
    const refused = await runSaveSkillTool(draft);
    expect(refused).toMatch(/Nothing was saved/);
    expect(useSkills.getState().skills).toHaveLength(0);

    (confirm as jest.Mock).mockResolvedValueOnce(true);
    const saved = await runSaveSkillTool(draft);
    expect(saved).toMatch(/Saved the skill \/weekly-bookkeeping/);
    expect(confirm).toHaveBeenCalledWith(
      'Save the skill /weekly-bookkeeping?',
      expect.stringContaining('/weekly-bookkeeping'),
      'Save',
    );
    expect(useSkills.getState().skills[0]).toMatchObject({ name: 'weekly-bookkeeping', enabled: true });
  });

  it('keeps reference files and the off switch when updating an existing skill', async () => {
    const existing = parseSkill('---\nname: weekly-bookkeeping\ndescription: Old steps for the weekly bookkeeping review that the person uses each week.\n---\n# Steps\n1. Old step.');
    useSkills.getState().add({ ...existing, resources: [{ name: 'chart.md', text: 'Account codes' }] });
    useSkills.getState().setEnabled('weekly-bookkeeping', false);
    (confirm as jest.Mock).mockResolvedValueOnce(true);

    const result = await runSaveSkillTool(draft);

    expect(result).toMatch(/Updated the skill \/weekly-bookkeeping/);
    expect(result).toMatch(/still switched off/);
    expect(confirm).toHaveBeenCalledWith('Update the skill /weekly-bookkeeping?', expect.any(String), 'Update');
    const skill = useSkills.getState().skills[0];
    expect(skill.enabled).toBe(false);
    expect(skill.resources).toEqual([{ name: 'chart.md', text: 'Account codes' }]);
    expect(skill.body).toContain('Compare each bank line');
  });
});

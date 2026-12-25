/**
 * Skill improvement end to end: the real skill store, the real review and parse rules, and the tool handler, with only
 * the person's yes/no dialog faked. Checks that the saved skill keeps its references and off switch, that the same
 * lessons are not added twice, and that the improved text still passes the skill rules.
 */
import { parseSkill } from '../../../src/skills/parseSkill';
import { reviewSkill } from '../../../src/skills/skillReview';
import { useSkills, type Skill } from '../../../src/skills/skillsStore';
import { runImproveSkillTool, skillText } from '../../../src/skills/improveSkillTool';

jest.mock('../../../src/atlasTools/deviceTools', () => ({ confirm: jest.fn() }));

const { confirm } = require('../../../src/atlasTools/deviceTools');

const install = (): Skill => {
  const parsed = parseSkill('---\nname: month-end-close\ndescription: Use when the person closes the month and checks the ledger totals before reports.\n---\n# Steps\n1. Match each bank line.\n2. Check the totals.');
  const skill: Skill = { ...parsed, enabled: true, addedAt: 10, resources: [{ name: 'checklist.md', text: 'Close steps' }] };
  useSkills.getState().add(skill);
  useSkills.getState().setEnabled('month-end-close', false);
  return useSkills.getState().skills[0];
};

beforeEach(() => {
  useSkills.setState({ skills: [] });
  jest.clearAllMocks();
});

describe('improving an installed skill through the tool handler', () => {
  it('saves lessons once, keeps references and the off switch, and passes the skill rules', async () => {
    const installed = install();
    (confirm as jest.Mock).mockResolvedValueOnce(true);
    const note = await runImproveSkillTool({
      skill: 'month-end-close',
      lessons: '- Ask for the period start and end first.\n- Compare the opening balance before matching lines.',
    }, { messages: [] });
    expect(note).toContain('Updated the skill /month-end-close with 2 lessons.');
    expect(note).toContain('still switched off');

    const updated = useSkills.getState().skills[0];
    expect(updated.resources).toEqual(installed.resources);
    expect(updated.enabled).toBe(false);
    expect(updated.body).toContain('## Lessons learned\n- Ask for the period start and end first.\n- Compare the opening balance before matching lines.');
    expect(reviewSkill(skillText(updated)).every((check) => check.ok)).toBe(true);

    const repeated = await runImproveSkillTool({
      skill: 'month-end-close',
      lessons: '- ask for the PERIOD start and end first.',
    }, { messages: [] });
    expect(repeated).toBe('The skill /month-end-close already covers these lessons.');
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(useSkills.getState().skills[0].body).toBe(updated.body);
  });

  it('leaves the skill unchanged when the person says no or the model finds nothing', async () => {
    install();
    const before = useSkills.getState().skills[0].body;
    (confirm as jest.Mock).mockResolvedValueOnce(false);
    const refused = await runImproveSkillTool({ skill: 'month-end-close', lessons: '- Confirm the closing date first.' }, { messages: [] });
    expect(refused).toBe('The person did not allow the change. The skill is unchanged.');
    expect(useSkills.getState().skills[0].body).toBe(before);

    const ask = jest.fn().mockResolvedValue('none');
    const none = await runImproveSkillTool({ skill: 'month-end-close' }, { ask, messages: [{ role: 'user', content: 'Close March' }] });
    expect(none).toBe('The assistant found no new lessons for this skill.');
    expect(ask).toHaveBeenCalled();
    expect(useSkills.getState().skills[0].body).toBe(before);
  });
});

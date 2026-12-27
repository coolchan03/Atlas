/**
 * Improving a skill keeps the header keys Atlas does not read (metadata, allowed-tools...) and their layout.
 */
import { parseSkill } from '../../../src/skills/parseSkill';
import { useSkills, type Skill } from '../../../src/skills/skillsStore';
import { buildImprovedSkill, runImproveSkillTool, skillText } from '../../../src/skills/improveSkillTool';

jest.mock('../../../src/atlasTools/deviceTools', () => ({ confirm: jest.fn() }));

const { confirm } = require('../../../src/atlasTools/deviceTools');

const PACK_STYLE = [
  '---',
  'name: statement-review',
  'description: Use when the person checks a bank statement and reconciles each line against the ledger.',
  'allowed-tools: Read Grep',
  'metadata:',
  '  openclaw:',
  '    requires:',
  '      bins:',
  '        - python3',
  '---',
  '# Steps',
  '1. Open the statement.',
  '2. Match each line with the ledger.',
].join('\n');

beforeEach(() => {
  useSkills.setState({ skills: [] });
  jest.clearAllMocks();
});

describe('improving a skill keeps header keys Atlas does not read', () => {
  it('keeps metadata and allowed-tools when lessons are added', () => {
    const parsed = parseSkill(PACK_STYLE);
    const improved = buildImprovedSkill(parsed, ['Confirm the closing date with the person first.']);
    expect(improved.changed).toBe(true);
    expect(improved.text).toContain('name: statement-review');
    expect(improved.text).toContain('allowed-tools: Read Grep');
    expect(improved.text).toContain('metadata:\n  openclaw:\n    requires:\n      bins:\n        - python3');
    expect(improved.text).toContain('## Lessons learned\n- Confirm the closing date with the person first.');
    const reparsed = parseSkill(improved.text);
    expect(reparsed.frontmatter).toContain('metadata:');
    expect(reparsed.body).toContain('Confirm the closing date with the person first.');
    expect(skillText(reparsed)).toBe(improved.text);
  });

  it('keeps the extra header keys through the tool handler and the skills store', async () => {
    const existing: Skill = { ...parseSkill(PACK_STYLE), enabled: true, addedAt: 1 };
    useSkills.getState().add(existing);
    (confirm as jest.Mock).mockResolvedValueOnce(true);
    const note = await runImproveSkillTool({
      skill: 'statement-review',
      lessons: '- Ask for the period start and end first.',
    }, { messages: [] });
    expect(note).toContain('Updated the skill /statement-review with 1 lesson.');
    const stored = useSkills.getState().skills.find((skill) => skill.name === 'statement-review');
    expect(stored).toBeDefined();
    expect(skillText(stored!)).toContain('metadata:\n  openclaw:\n    requires:\n      bins:\n        - python3');
    expect(skillText(stored!)).toContain('allowed-tools: Read Grep');
    expect(stored!.frontmatter).toContain('metadata:');
  });

  it('does not add duplicate copies of the extra header keys', () => {
    const first = buildImprovedSkill(parseSkill(PACK_STYLE), ['Confirm the closing date with the person first.']);
    const second = buildImprovedSkill(first.parsed, ['Ask for the opening balance first.']);
    expect(second.text.match(/^metadata:$/gm)).toHaveLength(1);
    expect(second.text.match(/^allowed-tools: Read Grep$/gm)).toHaveLength(1);
    expect(second.text).toContain('## Lessons learned\n- Confirm the closing date with the person first.\n- Ask for the opening balance first.');
  });
});

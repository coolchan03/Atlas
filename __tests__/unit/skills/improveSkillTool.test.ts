import { parseSkill, type ParsedSkill } from '../../../src/skills/parseSkill';
import { useSkills, type Skill } from '../../../src/skills/skillsStore';
import {
  buildImprovedSkill, extractTranscript, lessonsPrompt, MAX_LESSON_CHARS, normalizeLesson, parseLessons,
  proposeSkillImprovement, runImproveSkillTool, skillText, type ChatTurn,
} from '../../../src/skills/improveSkillTool';

jest.mock('../../../src/atlasTools/deviceTools', () => ({ confirm: jest.fn() }));

const { confirm } = require('../../../src/atlasTools/deviceTools');

const ORIGINAL = '---\nname: weekly-bookkeeping\ndescription: Use when the person asks for the weekly bookkeeping review of the bank records.\n---\n# Steps\n1. Open the ledger.\n2. Compare each bank line with the record.';

const baseSkill = (): Skill => ({ ...parseSkill(ORIGINAL), enabled: true, addedAt: 1, resources: [{ name: 'codes.md', text: 'Account codes' }] });

beforeEach(() => {
  useSkills.setState({ skills: [] });
  jest.clearAllMocks();
});

describe('reading lessons', () => {
  it('turns a model reply into a short list of cleaned lessons', () => {
    expect(normalizeLesson('  1. "Ask for the bank name first."  ')).toBe('Ask for the bank name first.');
    expect(normalizeLesson('-  Fold   spaces ')).toBe('Fold spaces');
    expect(normalizeLesson('x'.repeat(400))).toHaveLength(MAX_LESSON_CHARS);

    const reply = [
      '## Lessons', '- Ask for the bank name first.', '2) Check the opening balance before matching lines.',
      '- ask for the bank name first.', 'none', '- short', '- api_key: sk_live_12345678',
      '- Confirm the closing date with the person.', '- Use the calculator for the total.', '- Say which rows are unsure.',
    ].join('\n');
    const lessons = parseLessons(reply);
    expect(lessons).toHaveLength(5);
    expect(lessons[0]).toBe('Ask for the bank name first.');
    expect(lessons[1]).toBe('Check the opening balance before matching lines.');
    expect(lessons).not.toContain('short');
    expect(parseLessons('none')).toEqual([]);
    expect(parseLessons('No lessons.')).toEqual([]);
    expect(parseLessons('Ask for the bank name first.\nConfirm the closing date first.')).toEqual([
      'Ask for the bank name first.', 'Confirm the closing date first.',
    ]);
  });

  it('keeps recent useful turns and cuts long transcripts from the front', () => {
    const messages: ChatTurn[] = [
      { role: 'system', content: 'Hidden system note' },
      { role: 'user', content: 'Use weekly-bookkeeping for March' },
      { role: 'assistant', content: 'Done.\nHere are the totals.' },
      { role: 'tool', content: 'raw tool output' },
    ];
    expect(extractTranscript(messages)).toBe('Person: Use weekly-bookkeeping for March\nAssistant: Done. Here are the totals.');
    const long = extractTranscript([{ role: 'user', content: 'a'.repeat(900) }, { role: 'assistant', content: 'b'.repeat(900) }], 100);
    expect(long.startsWith('[earlier turns left out]')).toBe(true);
    expect(long.length).toBeLessThanOrEqual(130);
    expect(extractTranscript([])).toBe('');
  });

  it('builds a prompt that asks for a few short lessons and includes the skill and chat', () => {
    const prompt = lessonsPrompt(parseSkill(ORIGINAL), 'Person: do March books');
    expect(prompt.system).toContain('at most 3');
    expect(prompt.system).toContain('passwords or keys');
    expect(prompt.user).toContain('SKILL /weekly-bookkeeping');
    expect(prompt.user).toContain('Person: do March books');
  });
});

describe('building an improved skill', () => {
  it('adds a Lessons learned section and keeps the old instructions', () => {
    const improved = buildImprovedSkill(parseSkill(ORIGINAL), ['Ask for the bank name first.', 'Check each line twice.']);
    expect(improved.changed).toBe(true);
    expect(improved.added).toEqual(['Ask for the bank name first.', 'Check each line twice.']);
    expect(improved.text).toContain('# Steps\n1. Open the ledger.');
    expect(improved.text).toContain('## Lessons learned\n- Ask for the bank name first.\n- Check each line twice.');
    expect(improved.parsed.name).toBe('weekly-bookkeeping');
    expect(improved.parsed.body).toContain('- Check each line twice.');
  });

  it('appends to an existing section without duplicates and does nothing when nothing is new', () => {
    const first = buildImprovedSkill(parseSkill(ORIGINAL), ['Ask for the bank name first.']);
    const second = buildImprovedSkill(first.parsed, ['ask for the BANK name first.', 'Check the closing balance.']);
    expect(second.changed).toBe(true);
    expect(second.added).toEqual(['Check the closing balance.']);
    const lines = second.parsed.body.split('\n').filter((l) => l.toLowerCase().includes('ask for the bank name first'));
    expect(lines).toHaveLength(1);
    expect(second.parsed.body).toContain('- Ask for the bank name first.\n- Check the closing balance.');
    const again = buildImprovedSkill(second.parsed, ['Check the closing balance.']);
    expect(again.changed).toBe(false);
    expect(again.added).toEqual([]);
    expect(again.text).toBe(skillText(second.parsed));
  });

  it('keeps a user-invocable false header and refuses lessons that break a skill rule', () => {
    const hidden: ParsedSkill = { ...parseSkill(ORIGINAL), userInvocable: false };
    const improved = buildImprovedSkill(hidden, ['Confirm the closing date first.']);
    expect(improved.parsed.userInvocable).toBe(false);
    expect(improved.text).toContain('user-invocable: false');
    expect(() => buildImprovedSkill(parseSkill(ORIGINAL), ['api_key: sk_live_12345678'])).toThrow(/breaks these rules/);
    expect(() => buildImprovedSkill(parseSkill(ORIGINAL), ['password: hunter2hunter2'])).toThrow(/credential|breaks these rules/);
  });

  it('does not add lines past the skill length rule', () => {
    const longBody = ['# Steps', ...Array(498).fill('- Do one more check on the ledger.')].join('\n');
    const longSkill: ParsedSkill = { ...parseSkill(ORIGINAL), body: longBody };
    const result = buildImprovedSkill(longSkill, ['Ask for the bank name first.']);
    expect(result.changed).toBe(false);
    expect(result.parsed.body).not.toContain('Lessons learned');
  });
});

describe('proposing and saving an improvement', () => {
  const existing = () => baseSkill();

  it('shows the lessons and saves only after a yes, keeping resources and the on/off switch', async () => {
    (confirm as jest.Mock).mockResolvedValueOnce(false);
    const declined = await proposeSkillImprovement(existing(), [], { lessons: '- Ask for the bank name first.' });
    expect(declined).toMatchObject({ saved: false, status: 'declined' });
    expect(useSkills.getState().skills).toHaveLength(0);

    (confirm as jest.Mock).mockResolvedValueOnce(true);
    const saved = await proposeSkillImprovement(existing(), [], { lessons: 'Ask for the bank name first.' });
    expect(saved.saved).toBe(true);
    expect(saved.status).toBe('saved');
    expect(saved.note).toBe('Updated the skill /weekly-bookkeeping with 1 lesson.');
    expect(confirm).toHaveBeenCalledWith(
      'Update the skill /weekly-bookkeeping?',
      expect.stringContaining('- Ask for the bank name first.'),
      'Update',
    );
    const stored = useSkills.getState().skills[0];
    expect(stored.body).toContain('## Lessons learned\n- Ask for the bank name first.');
    expect(stored.resources).toEqual([{ name: 'codes.md', text: 'Account codes' }]);
    expect(stored.enabled).toBe(true);

    useSkills.setState({ skills: [] });
    useSkills.getState().add(existing());
    useSkills.getState().setEnabled('weekly-bookkeeping', false);
    const off = useSkills.getState().skills[0];
    (confirm as jest.Mock).mockResolvedValueOnce(true);
    const result = await proposeSkillImprovement(off, [], { lessons: ['Confirm the closing date first.'] });
    expect(result.note).toContain('still switched off');
    expect(useSkills.getState().skills[0].enabled).toBe(false);
  });

  it('handles a missing model, no conversation, no lessons, no change and bad model output', async () => {
    expect(await proposeSkillImprovement(existing(), [], {})).toMatchObject({ saved: false, status: 'skipped' });
    const ask = jest.fn();
    expect(await proposeSkillImprovement(existing(), [], { ask })).toMatchObject({ saved: false, status: 'no-lessons', note: expect.stringContaining('no conversation') });
    expect(ask).not.toHaveBeenCalled();
    const covered = { ...existing(), body: `${existing().body}\n\n## Lessons learned\n- Check it twice.` };
    expect(await proposeSkillImprovement(covered, [], { ask, lessons: ['Check it twice.'] })).toMatchObject({ status: 'no-change' });
    expect(await proposeSkillImprovement(existing(), [{ role: 'user', content: 'hi' }], { ask: async () => 'none' })).toMatchObject({ status: 'no-lessons' });
    const broken = await proposeSkillImprovement(existing(), [{ role: 'user', content: 'hi' }], { ask: async () => { throw new Error('model off'); } });
    expect(broken).toMatchObject({ saved: false, status: 'invalid', note: expect.stringContaining('model off') });
    const invalid = await proposeSkillImprovement(existing(), [{ role: 'user', content: 'hi' }], { ask: async () => '- password: hunter2hunter2' });
    expect(invalid).toMatchObject({ saved: false, status: 'invalid', note: expect.stringContaining('breaks these rules') });
  });

  it('asks the model with the chat turns when no lessons were written', async () => {
    const ask = jest.fn().mockResolvedValue('- Ask for the bank name first.');
    (confirm as jest.Mock).mockResolvedValueOnce(true);
    const outcome = await proposeSkillImprovement(existing(), [{ role: 'user', content: 'Do March books' }], { ask });
    expect(ask).toHaveBeenCalledWith(expect.stringContaining('at most 3'), expect.stringContaining('Do March books'));
    expect(outcome.status).toBe('saved');
  });
});

describe('the improve_skill tool handler', () => {
  it('finds the installed skill by name and improves it with written or model lessons', async () => {
    useSkills.getState().add(baseSkill());
    expect(await runImproveSkillTool({ skill: 'missing' })).toContain('There is no installed skill called "/missing"');
    await expect(runImproveSkillTool({ skill: '' })).rejects.toThrow(/installed skill/);

    (confirm as jest.Mock).mockResolvedValueOnce(true);
    const written = await runImproveSkillTool({ skill: 'Weekly Bookkeeping', lessons: '- Ask for the bank name first.' });
    expect(written).toBe('Updated the skill /weekly-bookkeeping with 1 lesson.');
    expect(useSkills.getState().skills[0].body).toContain('- Ask for the bank name first.');
  });

  it('uses the injected model and chat messages when lessons are empty', async () => {
    useSkills.getState().add(baseSkill());
    const ask = jest.fn().mockResolvedValue('- Confirm the closing date first.');
    (confirm as jest.Mock).mockResolvedValueOnce(true);
    const note = await runImproveSkillTool({ skill: 'weekly-bookkeeping' }, {
      ask, messages: [{ role: 'user', content: 'Do March books' }],
    });
    expect(note).toContain('Updated the skill /weekly-bookkeeping with 1 lesson.');
    expect(ask).toHaveBeenCalledWith(expect.any(String), expect.stringContaining('Do March books'));
  });
});

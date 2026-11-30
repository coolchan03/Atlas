import { MAX_ACTIVE_TOOLS, pickSkillNames, pickTools } from '../../src/services/modelPicks';
import { skillMenu, pickSkills } from '../../src/skills/selectSkills';
import type { Skill } from '../../src/skills/skillsStore';

const ids = ['web_search', 'calculator', 'get_current_datetime', 'read_file', 'write_file', 'calendar_events', 'my_location'];
const reply = (text: string) => async () => text;

describe('the model picks its tools', () => {
  it('sends the candidates as they are when there are five or fewer, with no model call', async () => {
    const generate = jest.fn(reply('none'));
    expect(await pickTools('what time is it', ids.slice(0, 5), { generate })).toEqual(ids.slice(0, 5));
    expect(generate).not.toHaveBeenCalled();
  });
  it('lets the model choose among more than five, and "none" means none', async () => {
    expect(await pickTools('what is 12 times 15', ids, { generate: reply('calculator') })).toEqual(['calculator']);
    expect(await pickTools('thanks', ids, { generate: reply('none') })).toEqual([]);
  });
  it('falls back to the first five when the reply cannot be read, and asks the person before going over five', async () => {
    expect(await pickTools('x', ids, { generate: reply('hmm, tricky') })).toEqual(ids.slice(0, MAX_ACTIVE_TOOLS));
    const six = ids.slice(0, 6).join(', ');
    const deny = jest.fn(async () => false);
    expect(await pickTools('x', ids, { generate: reply(six), confirmMore: deny })).toHaveLength(MAX_ACTIVE_TOOLS);
    expect(deny).toHaveBeenCalledWith([ids[5]]);
    expect(await pickTools('x', ids, { generate: reply(six), confirmMore: async () => true })).toHaveLength(6);
  });
  it('does not ask a remote server\'s model: it takes them all', async () => {
    expect(await pickTools('x', ids, { generate: null })).toEqual(ids);
  });
});

describe('the model picks its skills', () => {
  const skill = (name: string, description: string): Skill => ({ name, description, body: `${name} body`, userInvocable: true, needs: [], enabled: true, addedAt: 0 });
  const skills = [skill('proofread', 'Proofread and fix spelling and grammar in writing'), skill('rewrite-tone', 'Rewrite writing in another tone, friendlier or formal'), skill('summarize', 'Summarize a long text')];
  it('shows only skills that share words with the message, and uses the model\'s choice', async () => {
    const message = 'rewrite my writing in a friendlier tone and fix the spelling';
    const menu = skillMenu(message, skills);
    expect(menu.map((s) => s.name)).toEqual(expect.arrayContaining(['proofread', 'rewrite-tone']));
    expect(menu.map((s) => s.name)).not.toContain('summarize');
    const chosen = await pickSkillNames(message, menu, { generate: reply('rewrite-tone') });
    expect(chosen).toEqual(['rewrite-tone']);
    expect(pickSkills('rewrite my writing in a friendlier tone and fix the spelling', skills, [], 2, chosen).map((s) => s.name)).toEqual(['rewrite-tone']);
  });
  it('asks nobody when there is nothing to choose between', async () => {
    const generate = jest.fn(reply('x'));
    expect(await pickSkillNames('hi', [skills[0]], { generate })).toBeNull();
    expect(generate).not.toHaveBeenCalled();
  });
});

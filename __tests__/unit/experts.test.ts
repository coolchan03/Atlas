import { expertsNote, expertRelevance, GENERAL_CHARS, EXPERT_CHARS } from '../../src/learning/experts';

const taxes = { id: 't', name: 'Taxes', topic: 'personal income tax, deductions and filing', lessons: '- Check the tax deadline' };
const law = { id: 'l', name: 'Law', topic: 'contracts and tenant rights', lessons: '- Quote the tenant clause' };
const psych = { id: 'p', name: 'Psychology', topic: 'cognitive bias and therapy methods', lessons: '- Name the cognitive bias' };

describe('which expert a chat uses', () => {
  it('picks the expert whose subject the message is about', () => {
    expect(expertsNote('Can I deduct my home office on my taxes?', '', [taxes, law, psych])).toContain('expert in Taxes');
    expect(expertsNote('As a law question: what are my tenant rights if the landlord keeps the deposit?', '', [taxes, law, psych])).toContain('expert in Law');
    expect(expertsNote('As a psychology question: which cognitive bias explains this?', '', [taxes, law, psych])).toContain('expert in Psychology');
  });
  it('uses only one expert, never all of them', () => {
    const note = expertsNote('taxes law psychology', '', [taxes, law, psych]);
    expect((note.match(/expert in/g) ?? []).length).toBe(1);
  });
  it('leaves out unrelated general lessons and adds no expert for an unrelated message', () => {
    const note = expertsNote('Give me a pasta recipe', '- Check the tax deadline', [taxes, law, psych]);
    expect(note).not.toContain('tax deadline');
    expect(note).not.toContain('expert in');
  });
  it('adds a general lesson when the turn relates to it, and when the extra context relates', () => {
    expect(expertsNote('Please be brief about this', '- Be brief', [])).toContain('Be brief');
    expect(expertsNote('Write a short letter', '- Check the tax deadline', [], 'it is about my taxes')).toContain('tax deadline');
    expect(expertsNote('Write a short letter', '- Check the tax deadline', [])).not.toContain('tax deadline');
  });
  it('skips an expert with no lessons yet, and returns nothing when there is nothing to add', () => {
    expect(expertsNote('my taxes', '', [{ ...taxes, lessons: '  ' }])).toBe('');
  });
  it('keeps each part short so a small model has room', () => {
    const general = `pasta ${'x'.repeat(5000)}`;
    const generalNote = expertsNote('Give me a pasta recipe', general, []);
    expect(generalNote.length).toBeLessThan(GENERAL_CHARS + 100);
    const expertNote = expertsNote('taxes please', '', [{ ...taxes, lessons: `taxes ${'x'.repeat(5000)}` }]);
    expect(expertNote).toContain('expert in Taxes');
    expect(expertNote.length).toBeLessThan(EXPERT_CHARS + 200);
  });
  it('counts the name more than the topic', () => {
    expect(expertRelevance('law', law)).toBeGreaterThan(expertRelevance('contracts', law));
  });
});

describe('which lessons a reply used', () => {
  it('names the general lessons and the matching expert', () => {
    const { learnedNote, lessonsUsedThisTurn } = require('../../src/learning/learnedNote');
    const { useLearningStore, blankState } = require('../../src/learning/store');
    const { NO_AGENT } = require('../../src/learning/agents');
    const { useAgentStore } = require('../../src/stores/agentStore');
    useAgentStore.setState({ activeAgentId: null });
    const id = useLearningStore.getState().addExpert('Taxes');
    useLearningStore.setState((s: any) => ({
      state: { ...s.state, [NO_AGENT]: { ...blankState(), lessons: '- Be brief' }, [id]: { ...blankState(), lessons: '- Check the tax deadline' } },
      config: { ...s.config, [id]: { ...s.config[id], topic: 'personal income tax filing' } },
    }));
    learnedNote('How do I file my taxes?');
    expect(lessonsUsedThisTurn()).toEqual(['Taxes']);
    learnedNote('A pasta recipe please');
    expect(lessonsUsedThisTurn()).toEqual([]);
    expect(learnedNote('A pasta recipe please')).not.toContain('tax deadline');
    learnedNote('Please be brief', { context: 'pasta recipe' });
    expect(lessonsUsedThisTurn()).toEqual(['General']);
    learnedNote('Write a short letter', { context: 'about my taxes' });
    expect(lessonsUsedThisTurn()).toEqual(['Taxes']);
  });

  it('does not add a tax fact saved under General to a code request, but uses it when taxes are mentioned', () => {
    const { learnedNote, lessonsUsedThisTurn } = require('../../src/learning/learnedNote');
    const { useLearningStore, blankState } = require('../../src/learning/store');
    const { NO_AGENT } = require('../../src/learning/agents');
    const { useAgentStore } = require('../../src/stores/agentStore');
    useAgentStore.setState({ activeAgentId: null });
    useLearningStore.setState({ state: { [NO_AGENT]: { ...blankState(), lessons: '- Home office deductions need a dedicated space\n- Use short sentences' } }, experts: [] });
    expect(learnedNote('Fix the layout of this button in the settings screen')).not.toContain('Home office');
    expect(lessonsUsedThisTurn()).toEqual([]);
    expect(learnedNote('Can I claim my home office on my deductions?')).toContain('Home office deductions');
    expect(lessonsUsedThisTurn()).toEqual(['General']);
  });

  it('drops a coding turn and a session-only chat even when taxes are mentioned', () => {
    const { learnedNote, lessonsUsedThisTurn } = require('../../src/learning/learnedNote');
    const { useLearningStore, blankState } = require('../../src/learning/store');
    const { NO_AGENT } = require('../../src/learning/agents');
    const { useAgentStore } = require('../../src/stores/agentStore');
    useAgentStore.setState({ activeAgentId: null });
    useLearningStore.setState({ state: { [NO_AGENT]: { ...blankState(), lessons: '- Home office deductions need a dedicated space' } }, experts: [] });
    expect(learnedNote('Coding task: build a taxes calculator')).toBe('');
    expect(learnedNote('Can I claim home office deductions?', { sessionOnly: true })).toBe('');
    expect(lessonsUsedThisTurn()).toEqual([]);
  });

  it('does not read saved lessons for a session-only chat', () => {
    const { learnedNote, lessonsUsedThisTurn } = require('../../src/learning/learnedNote');
    const { useLearningStore, blankState } = require('../../src/learning/store');
    const { NO_AGENT } = require('../../src/learning/agents');
    const { useAgentStore } = require('../../src/stores/agentStore');
    useAgentStore.setState({ activeAgentId: null });
    useLearningStore.setState({ state: { [NO_AGENT]: { ...blankState(), lessons: '- PRIVATE MEMORY MUST NOT ENTER THIS PROMPT' } } });

    expect(learnedNote('How do I file my taxes?', { sessionOnly: true })).toBe('');
    expect(lessonsUsedThisTurn()).toEqual([]);
  });
});

describe('subject lessons are not pulled in by ordinary words', () => {
  it('does not use a subject for a website or layout request', () => {
    expect(expertsNote('Create a test website that shows a satirical news layout with stories and navigation', '', [taxes, law, psych])).toBe('');
  });
});

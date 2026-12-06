import { memoryCharBudget, pruneMemoryRules, selectMemories } from '../../src/services/memorySelection';
import { useAboutMe } from '../../src/stores/aboutMeStore';

it('selects bounded relevant memories, honoring explicit rules and a stable order', () => {
  const facts = ['Likes red tea', 'Works in accounting', 'Has a peanut allergy', 'Lives near a lake'];
  expect(selectMemories({ facts, query: 'accounting report', mode: 'relevant', rules: { 'Has a peanut allergy': 'always', 'Lives near a lake': 'paused' }, maxChars: 200 }))
    .toEqual(['Works in accounting', 'Has a peanut allergy']);
  expect(selectMemories({ facts, query: 'accounting', mode: 'off', rules: { 'Works in accounting': 'always' }, maxChars: 200 })).toEqual([]);
  expect(selectMemories({ facts, mode: 'all', maxChars: 8 })).toEqual([]);
  expect(memoryCharBudget(512)).toBeLessThan(memoryCharBudget(4096));
});
it('deletes and transfers per-fact rules without retaining forgotten facts', () => {
  useAboutMe.setState({ memories: ['First fact', 'Second fact'], memoryRules: {}, memoryMode: 'all' });
  const state = useAboutMe.getState();
  state.setMemoryRule('First fact', 'paused');
  expect(state.replaceMemory(0, 'Edited fact')).toBe(true);
  expect(useAboutMe.getState().memoryRules).toEqual({ 'Edited fact': 'paused' });
  state.removeMemory(0);
  expect(useAboutMe.getState().memoryRules).toEqual({});
  expect(pruneMemoryRules(['Second fact'], { 'Deleted fact': 'always', 'Second fact': 'invalid' })).toEqual({});
});

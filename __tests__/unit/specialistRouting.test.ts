import { noteRouted, routedForTurn, routeSpecialists } from '../../src/services/tools/specialistRouting';

jest.mock('../../src/services/agentConsult', () => ({ specialistRelevant: (text: string) => /roast a chicken/i.test(text) }));

describe('UX-03 specialist routing only where the specialist is better', () => {
  const on = ['read_url'];
  it.each(['What is 1,248 * 37?', 'Work out 15% of 240', 'what is 2750 divided by 12', 'Add 1250.75 + 340.2 for me'])('routes the exact calculator for %s', (t) => expect(routeSpecialists(t, on)).toEqual(['calculator']));
  it.each(['What is 2 + 2?', 'Tell me about the French Revolution', 'I need 3 eggs', 'Write a poem about 100 years', 'Explain what a percent is'])('leaves %s to the regular AI', (t) => expect(routeSpecialists(t, on)).toEqual([]));
  it('keeps the calculator out of a chat without tools and never duplicates a tool already on', () => {
    expect(routeSpecialists('What is 1,248 * 37?', [])).toEqual([]);
    expect(routeSpecialists('What is 1,248 * 37?', ['calculator'])).toEqual([]);
  });
  it('offers ask_specialist for a fitting question even when the chat has no tools, and respects allowSpecialist', () => {
    expect(routeSpecialists('How long do I roast a chicken?', [])).toEqual(['ask_specialist']);
    expect(routeSpecialists('How long do I roast a chicken?', ['ask_specialist'])).toEqual([]);
    expect(routeSpecialists('How long do I roast a chicken?', [], { allowSpecialist: false })).toEqual([]);
  });
  it('is remembered for the latest turn only, so the chat context can show it', () => {
    noteRouted('c1', ['calculator']); expect(routedForTurn('c1')).toEqual(['calculator']);
    noteRouted('c1', []); expect(routedForTurn('c1')).toEqual([]);
  });
});

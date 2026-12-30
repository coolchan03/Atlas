import { asQuestions, readSet } from '../../src/study/importSets';

it('reads a Quizlet export and offers choices from the set', () => {
  const set = readSet('asset\tsomething owned\nliability\tsomething owed\nequity\towner share\nrevenue\tmoney earned\nbroken line');
  expect(set.kind).toBe('cards');
  expect(set.items).toHaveLength(4);
  expect(set.skipped).toEqual(['Row 5: "broken line" has no answer.']);
  const [first] = asQuestions(set.items, { choices: true });
  expect(first.options).toHaveLength(4);
  expect(first.options).toContain('something owned');
  expect(asQuestions(set.items, { swap: true })[0]).toMatchObject({ question: 'something owned', answer: 'asset' });
});

it('reads an exam with inline answers, a starred choice and a separate key', () => {
  const inline = readSet('1. Two plus two?\nA) 3\nB) 4\nAnswer: B\nExplanation: addition\n\n2) Sky colour?\na. blue *\nb. green\n\n3. No key here?\nA) x\nB) y');
  expect(inline.items.map((i) => i.answer)).toEqual(['4', 'blue']);
  expect(inline.items[0].explain).toBe('addition');
  expect(inline.skipped).toEqual(['Question 3: no answer given.']);
  const keyed = readSet('1. First?\nA. yes\nB. no\n2. Capital of France?\n\nAnswer key\n1. B 2. Paris');
  expect(keyed.items.map((i) => i.answer)).toEqual(['no', 'Paris']);
});

it('reads a spreadsheet of questions with quoted commas', () => {
  const set = readSet('question,a,b,c,answer\n"Which, of these?",one,two,three,c\nBad,one,two,three,nine');
  expect(set.kind).toBe('quiz');
  expect(set.items[0]).toMatchObject({ question: 'Which, of these?', answer: 'three' });
  expect(set.skipped).toHaveLength(1);
});

it('keeps a term list as terms when a term is a word the quiz reader knows', () => {
  expect(readSet('key - opens a lock\nanswer - a reply\nhint - a clue').items).toHaveLength(3);
  expect(readSet('answer: yes\ta reply\nkey\topens a lock').kind).toBe('cards');
});

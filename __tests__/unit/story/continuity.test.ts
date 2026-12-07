import { continuityQuestion, continuityText, parseContinuity } from '../../../src/story/continuity';

it('reads the facts and the problems from the reply, and "none" is no problem', () => {
  const reply = 'FACT: Mara has green eyes.\n- PROBLEM: The new chapter says Mara has blue eyes; chapter 1 says "green eyes".\nPROBLEM: none';
  const report = parseContinuity(reply);
  expect(report.facts).toEqual(['Mara has green eyes.']);
  expect(report.problems).toEqual(['The new chapter says Mara has blue eyes; chapter 1 says "green eyes".']);
  expect(continuityText(report)).toContain('Possible continuity problems');
  expect(continuityText(parseContinuity('PROBLEM: none'))).toMatch(/^No contradictions found/);
});

it('puts the story and the new chapter in the question, and says when there is no story yet', () => {
  const q = continuityQuestion([{ name: 'Chapter 1', text: 'Mara arrived at dawn.' }], 'Mara left at night.');
  expect(q).toContain('[Chapter 1]\nMara arrived at dawn.');
  expect(q).toContain('NEW CHAPTER:\nMara left at night.');
  expect(continuityQuestion([], 'x')).toContain('(no story documents yet)');
});

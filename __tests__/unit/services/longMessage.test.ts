/** Splitting a very long message into numbered parts, and the labels people and the assistant read. */
import { splitIntoParts, labelPart, partsToSend, SPLIT_CHARS } from '../../../src/services/longMessage';

it('leaves a message that fits as one part with no label', () => {
  expect(partsToSend('short')).toEqual(['short']);
});

it('cuts at paragraph breaks, keeps every word, and numbers the parts', () => {
  const paragraph = `${'word '.repeat(1500)}end.`;
  const text = [paragraph, paragraph, paragraph].join('\n\n');
  const parts = splitIntoParts(text);
  expect(parts.length).toBeGreaterThan(1);
  expect(parts.every((p) => p.length <= SPLIT_CHARS)).toBe(true);
  expect(parts.join(' ').replace(/\s+/g, ' ')).toBe(text.replace(/\s+/g, ' '));
  const sent = partsToSend(text);
  expect(sent[0]).toMatch(/^Part 1 of \d+\n\(For the assistant:/);
  expect(sent[sent.length - 1]).toMatch(new RegExp(`^Part ${sent.length} of ${sent.length} \\(last part\\)`));
});

it('still cuts text with no breaks at all', () => {
  const parts = splitIntoParts('x'.repeat(SPLIT_CHARS * 2 + 5));
  expect(parts.map((p) => p.length)).toEqual([SPLIT_CHARS, SPLIT_CHARS, 5]);
  expect(labelPart('body', 2, 6)).toBe('Part 2 of 6\n\nbody');
});

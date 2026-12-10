import { lessonDeckMarkdown, lessonItems } from '../../../src/language/lessonSlides';
import type { Exercise } from '../../../src/language/lessons';

const cafe = { en: 'coffee', t: 'un café' };
const bread = { en: 'bread', t: 'el pan' };

describe('lessonDeckMarkdown', () => {
  const exercises: Exercise[] = [
    { kind: 'choose', item: cafe, options: [], answer: 'x' },
    { kind: 'match', pairs: [cafe, bread] },
    { kind: 'choose', item: cafe, options: [], answer: 'x', again: true },
  ] as Exercise[];

  it('lists each distinct word once, in order, as target: English', () => {
    expect(lessonItems(exercises)).toEqual([cafe, bread]);
    expect(lessonDeckMarkdown(exercises)).toBe('## Words\n\n- un café: coffee\n- el pan: bread');
  });
});

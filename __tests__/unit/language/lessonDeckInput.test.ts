import { lessonTopicInput } from '../../../src/language/lessonDeckInput';
import { topicDeck } from '../../../src/presentations/topicDeck';
import type { Exercise } from '../../../src/language/lessons';

const cat = { en: 'cat', t: 'gato' };
const dog = { en: 'dog', t: 'perro' };
const exercises: Exercise[] = [
  { kind: 'choose', item: cat, options: ['gato', 'perro'], answer: 'gato' },
  { kind: 'match', pairs: [cat, dog] },
  { kind: 'build', item: cat, tiles: ['gato'], answer: 'gato' },
];

describe('lessonTopicInput', () => {
  it('makes one point per distinct word, in the order the lesson drilled them', () => {
    const input = lessonTopicInput('Animals', exercises);
    expect(input).toEqual({ title: 'Animals', points: [{ text: 'gato = cat' }, { text: 'perro = dog' }] });
  });

  it('builds a deck with the same builder the CPA topics use', () => {
    const deck = topicDeck(lessonTopicInput('Animals', exercises));
    expect(deck.slides.map((s) => s.title)).toEqual(['Animals', 'Animals', 'Animals', 'Summary', 'Review questions']);
  });

  it('with no exercises, gives a title slide only', () => {
    expect(topicDeck(lessonTopicInput('Animals')).slides).toHaveLength(1);
  });
});

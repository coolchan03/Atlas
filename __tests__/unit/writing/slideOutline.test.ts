import { lessonSlides, languageLessonSlides } from '../../../src/writing/slideOutline';

describe('slide outline', () => {
  it('gives a lesson with three points one title slide and three content slides', () => {
    const slides = lessonSlides({
      title: 'Greetings',
      source: 'Spanish, lesson 2',
      points: [
        { heading: 'Hello', bullets: ['Hola'] },
        { heading: 'Good morning', bullets: ['Buenos dias'] },
        { heading: 'Goodbye', bullets: ['Adios'] },
      ],
    });
    expect(slides).toHaveLength(4);
    expect(slides[0]).toEqual({ title: 'Greetings', bullets: [], source: 'Spanish, lesson 2' });
    expect(slides.slice(1).map((s) => s.title)).toEqual(['Hello', 'Good morning', 'Goodbye']);
    expect(slides.every((s) => s.source === 'Spanish, lesson 2')).toBe(true);
  });

  it('builds a language lesson from its words, with romanisation when there is one', () => {
    const slides = languageLessonSlides({
      title: 'Food',
      source: 'Japanese, lesson 5',
      items: [{ en: 'water', t: 'mizu', r: 'mizu' }, { en: 'bread', t: 'pan' }],
    });
    expect(slides[1]).toEqual({ title: 'water', bullets: ['mizu', 'mizu'], source: 'Japanese, lesson 5' });
    expect(slides[2].bullets).toEqual(['pan']);
  });
});

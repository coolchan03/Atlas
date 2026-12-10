import { lessonSlides } from '../../../src/language/lessonSlides';

describe('language lesson slides', () => {
  it('builds a deck titled after the lesson, with a slide per section', () => {
    const deck = lessonSlides('Ordering food', '## Words\n\n- la carne\n- el pan\n\n## Phrases\n\nQuiero un café.');
    expect(deck.name).toBe('Ordering food');
    expect(deck.slides.length).toBeGreaterThan(1);
    expect(JSON.stringify(deck.slides)).toContain('la carne');
  });
});

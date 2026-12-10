import { VACATION_EN, VACATION_LANGUAGES, buildVacationQuiz, vacationItems } from '../../src/language/vacationBasics';

describe('vacation basics set', () => {
  it('has a translation for every prompt in each language', () => {
    for (const code of VACATION_LANGUAGES) {
      const items = vacationItems(code);
      expect(items).not.toBeNull();
      expect(items!.length).toBe(VACATION_EN.length);
      expect(items!.every((i) => i.text.length > 0 && i.hint.length > 0)).toBe(true);
    }
  });

  it('covers the trip basics and the numbers 1 to 10', () => {
    for (const phrase of ['Hello', 'Thank you', 'Where is the bathroom?', 'How much is it?', 'The check, please.', 'Help!', 'One', 'Ten']) {
      expect(VACATION_EN).toContain(phrase);
    }
  });

  it('returns null for a language without a set', () => {
    expect(vacationItems('xx-XX')).toBeNull();
  });
});

describe('buildVacationQuiz', () => {
  const items = vacationItems('es-ES')!;

  it('asks each phrase once, with the right answer among four options', () => {
    const quiz = buildVacationQuiz(items, 7);
    expect(quiz.map((q) => q.prompt).sort()).toEqual([...VACATION_EN].sort());
    for (const q of quiz) {
      expect(q.options).toHaveLength(4);
      expect(q.options).toContain(q.answer);
      expect(new Set(q.options).size).toBe(4);
    }
  });

  it('is deterministic for a given seed', () => {
    expect(buildVacationQuiz(items, 42)).toEqual(buildVacationQuiz(items, 42));
  });
});

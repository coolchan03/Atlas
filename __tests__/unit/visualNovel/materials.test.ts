/** Imported materials build a deterministic offline lesson from the text only, with no invented facts. */
import {
  IMPORTED_SUBJECT_ID, MAX_MATERIAL_QUESTIONS, MATERIAL_CHOICE_COUNT, MIN_MATERIAL_QUESTIONS,
  cleanMaterialText, createLessonFromMaterial, materialLessonTitle, validateMaterialText,
} from '../../../src/visualNovel/materials';
import { lessonById } from '../../../src/visualNovel/catalog';

const TEXT = [
  'Photosynthesis happens in the chloroplasts of plant cells.',
  'Chlorophyll absorbs light energy from sunlight.',
  'Carbon dioxide and water are used to make glucose.',
  'Oxygen is released as a waste product.',
].join(' ');

const make = (overrides: Partial<Parameters<typeof createLessonFromMaterial>[0]> = {}) => createLessonFromMaterial({
  id: 'mat-test', lessonId: 'material-mat-test', sourceName: 'Biology notes.pdf', text: TEXT, license: 'imported', createdAt: 100,
  ...overrides,
});

describe('material lesson builder', () => {
  it('builds 4 to 5 multiple-choice questions from real sentences, each with exactly one correct choice', () => {
    const lesson = make();
    expect(lesson.id).toBe('material-mat-test');
    expect(lesson.subjectId).toBe(IMPORTED_SUBJECT_ID);
    expect(lesson.subject).toBe('My materials');
    expect(lesson.title).toBe('Biology notes');
    expect(lesson.source.license).toBe('imported');
    expect(lesson.source.excerpt).toContain('Photosynthesis');
    expect(lesson.questions.length).toBeGreaterThanOrEqual(MIN_MATERIAL_QUESTIONS);
    expect(lesson.questions.length).toBeLessThanOrEqual(MAX_MATERIAL_QUESTIONS);
    const sourceSentences = TEXT.split(/(?<=[.!?])\s+/);
    for (const question of lesson.questions) {
      expect(question.choices).toHaveLength(MATERIAL_CHOICE_COUNT);
      expect(new Set(question.choices.map((choice) => choice.toLowerCase())).size).toBe(MATERIAL_CHOICE_COUNT);
      expect(question.answer).toBeGreaterThanOrEqual(0);
      expect(question.answer).toBeLessThan(MATERIAL_CHOICE_COUNT);
      expect(question.prompt).toContain('_____');
      expect(question.prompt).toContain('Which word from the material');
      const correct = question.choices[question.answer];
      const quoted = question.prompt.split('“')[1]?.replace('”', '') ?? '';
      expect(quoted).toContain('_____');
      expect(quoted.toLowerCase()).not.toContain(correct.toLowerCase());
      for (const choice of question.choices) {
        expect(choice.toLowerCase()).not.toBe('');
        // Every choice is a word from the material, never an invented term.
        expect(TEXT.toLowerCase()).toContain(choice.toLowerCase());
      }
      for (const [index, choice] of question.choices.entries()) {
        if (index !== question.answer) expect(quoted.toLowerCase()).not.toContain(choice.toLowerCase());
      }
      expect(question.explanation).toContain('The material says: “');
      const original = question.explanation.slice('The material says: “'.length, -1);
      expect(sourceSentences).toContain(original);
      expect(original).toContain(correct);
      expect(question.sourceNote).toContain('Your material');
      expect(question.sourceNote).toContain(lesson.title);
      expect(lesson.summary).toContain('Photosynthesis');
    }
  });

  it('is deterministic for the same material and id, and accepts pasted notes', () => {
    const first = make();
    const second = make();
    expect(second).toEqual(first);
    const notes = make({
      id: 'notes-1', lessonId: 'material-notes-1', title: 'My chapter', sourceName: 'Pasted notes', license: 'user',
      text: `${TEXT} Plants store glucose as starch for later use.`,
    });
    expect(notes.title).toBe('My chapter');
    expect(notes.source.license).toBe('user');
    expect(notes.source.note).toContain('pasted notes');
    expect(notes.questions.length).toBeLessThanOrEqual(MAX_MATERIAL_QUESTIONS);
  });

  it('rejects empty, too-short and sentence-poor text with clear errors', () => {
    expect(validateMaterialText('   ')).toBe('Add some text first.');
    expect(validateMaterialText('Just a few words.')).toContain('too short');
    expect(validateMaterialText('One long sentence with enough words in it to pass the length check and reach the minimum size, but it still has no second or third sentence at all.')).toContain('4 full sentences');
    expect(validateMaterialText(TEXT)).toBeNull();
    expect(() => make({ text: '' })).toThrow('Add some text first.');
    expect(() => make({ text: 'Too short.' })).toThrow(/too short/);
    expect(() => make({ text: 'First sentence has enough length and key words to be usable here. Second sentence has enough length and key words to be usable here. Third sentence has enough length and key words to be usable here. Fourth sentence has enough length and key words to be usable here.' })).toThrow(/more text/);
  });

  it('cleans whitespace, titles from the file name or text, and falls back to a built-in lesson for an unknown id', () => {
    expect(cleanMaterialText('  One   line\r\n\r\n\r\nTwo \t line  ')).toBe('One line\n\nTwo line');
    expect(materialLessonTitle({ sourceName: 'Cell_Division-notes.pdf', text: TEXT })).toBe('Cell Division notes');
    expect(materialLessonTitle({ sourceName: 'Pasted notes', text: TEXT })).toBe('Photosynthesis happens in the chloroplasts of plant');
    expect(materialLessonTitle({ sourceName: 'Pasted notes', text: '' })).toBe('My study notes');
    expect(materialLessonTitle({ title: '  My   title  ', text: TEXT })).toBe('My title');
    const lesson = make();
    expect(lessonById(lesson.id, [lesson])).toBe(lesson);
    expect(lessonById('missing-id', [lesson]).id).not.toBe(lesson.id);
  });
});

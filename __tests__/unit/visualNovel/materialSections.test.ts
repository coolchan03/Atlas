/** Long imported materials are split into stable sections; coverage is shown in words and later sections keep earlier questions. */
import {
  MAX_MATERIAL_CHARS, MAX_MATERIAL_QUESTIONS, MIN_MATERIAL_QUESTIONS, cleanMaterialText, coveredRangesOf, createLessonFromMaterial,
  initialMaterialCoverage, materialCoverage, splitMaterialSections,
} from '../../../src/visualNovel/materials';

const lettersOf = (value: number): string => {
  let n = Math.max(1, value);
  let out = '';
  while (n > 0) {
    out = String.fromCharCode(97 + ((n - 1) % 26)) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
};

/** Filler ends just under 24,000 characters, so the next sentence starts a second section beyond the old clip. */
function longFixture(): string {
  const sentences: string[] = [];
  while (sentences.join(' ').length < 23920) {
    sentences.push(`Record study${lettersOf(sentences.length + 1)} describes a careful classroom process for this unit.`);
  }
  sentences.push(
    'Botanists classify orchid structures by their distinctive column and pollinia arrangement.',
    'Nectar guides on petals direct visiting insects toward the reproductive center.',
    'Fragrant compounds attract nocturnal moths across long forest distances.',
    'Greenhouse trials confirm that hand pollination raises seed yield for rare orchids.',
    'Zygomorphic flowers support quasarflux pollination through specialized nectar guides.',
  );
  return sentences.join(' ');
}

const LESSON = { id: 'mat-long', lessonId: 'material-mat-long', sourceName: 'Long botany notes.pdf', license: 'imported' as const, createdAt: 100 };

describe('imported material sections', () => {
  const full = cleanMaterialText(longFixture());
  const sections = splitMaterialSections(full);
  const ranges = sections.map((section) => ({ start: section.start, end: section.end }));

  it('splits a long source into contiguous stable sections past 24,000 characters', () => {
    expect(full.length).toBeGreaterThan(MAX_MATERIAL_CHARS);
    expect(full.indexOf('quasarflux')).toBeGreaterThan(MAX_MATERIAL_CHARS);
    expect(sections.length).toBeGreaterThanOrEqual(2);
    expect(sections[0].start).toBe(0);
    expect(sections[sections.length - 1].end).toBe(full.length);
    for (let i = 1; i < sections.length; i += 1) expect(sections[i].start).toBe(sections[i - 1].end);
    for (const section of sections) {
      expect(section.text.length).toBeGreaterThan(0);
      expect(section.text.length).toBeLessThanOrEqual(MAX_MATERIAL_CHARS);
    }
    expect(sections[sections.length - 1].text).toContain('quasarflux');
    expect(splitMaterialSections(full)).toEqual(sections);
  });

  it('reports covered ranges in plain words and points at the next section', () => {
    const initial = initialMaterialCoverage(full);
    expect(initial).toEqual([{ start: sections[0].start, end: sections[0].end }]);
    const first = materialCoverage({ text: full, covered: initial });
    expect(first.totalSections).toBe(sections.length);
    expect(first.coveredSections).toBe(1);
    expect(first.nextSection).toBe(1);
    expect(first.nextRange).toEqual({ start: sections[1].start, end: sections[1].end });
    expect(first.complete).toBe(false);
    expect(first.label).toMatch(/^Covered characters 1–[\d,]+ of [\d,]+ \(1 of \d+ sections\)\.$/);
    expect(first.coveredChars).toBe(sections[0].end - sections[0].start);

    const all = materialCoverage({ text: full, covered: ranges });
    expect(all.complete).toBe(true);
    expect(all.nextRange).toBeNull();
    expect(all.label).toMatch(/^Covered all characters 1–[\d,]+ \(\d+ of \d+ sections\)\.$/);

    // Old saved materials without ranges start at the first section; bad ranges are ignored safely.
    expect(coveredRangesOf(full, undefined)).toEqual(initial);
    expect(coveredRangesOf(full, [{ start: -1, end: 5 }])).toEqual(initial);
  });

  it('builds the lesson from the first section and reaches the last topic only after continuing', () => {
    const firstLesson = createLessonFromMaterial({ ...LESSON, text: full, covered: ranges.slice(0, 1) });
    expect(firstLesson.questions.length).toBeGreaterThanOrEqual(MIN_MATERIAL_QUESTIONS);
    expect(firstLesson.questions.length).toBeLessThanOrEqual(MAX_MATERIAL_QUESTIONS);
    expect(firstLesson.questions.some((question) => question.explanation.includes('quasarflux'))).toBe(false);
    expect(firstLesson.source.note).toContain('Covered characters');

    const continued = createLessonFromMaterial({ ...LESSON, text: full, covered: ranges });
    expect(continued.questions.length).toBeGreaterThan(MAX_MATERIAL_QUESTIONS);
    expect(continued.questions.slice(0, firstLesson.questions.length)).toEqual(firstLesson.questions);
    expect(continued.questions.some((question) => question.explanation.includes('quasarflux'))).toBe(true);
    expect(continued.source.note).toContain('Covered all characters');
    expect(continued.source.excerpt).toContain('Record study');

    // Rebuilding with the same covered ranges is deterministic.
    expect(createLessonFromMaterial({ ...LESSON, text: full, covered: ranges })).toEqual(continued);
  });

  it('keeps short materials as one section with at most five questions', () => {
    const short = cleanMaterialText([
      'Photosynthesis happens in the chloroplasts of plant cells.',
      'Chlorophyll absorbs light energy from sunlight.',
      'Carbon dioxide and water are used to make glucose.',
      'Oxygen is released as a waste product.',
    ].join(' '));
    expect(splitMaterialSections(short)).toHaveLength(1);
    const coverage = materialCoverage({ text: short, covered: initialMaterialCoverage(short) });
    expect(coverage.complete).toBe(true);
    expect(coverage.totalSections).toBe(1);
    const lesson = createLessonFromMaterial({ ...LESSON, id: 'mat-short', lessonId: 'material-mat-short', text: short });
    expect(lesson.questions.length).toBeLessThanOrEqual(MAX_MATERIAL_QUESTIONS);
  });
});

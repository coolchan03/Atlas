import {
  checkCells, cellsOf, conjugationExercise, encodeCells, glossOf, tabledGlosses, verbTable, withConjugation,
} from '../../../src/language/conjugationTables';
import { PERSONS } from '../../../src/language/conjugation';
import type { Exercise } from '../../../src/language/lessons';

describe('verb tables', () => {
  it('builds a German table: persons as rows, tenses as columns', () => {
    const t = verbTable('eat', 'de-DE')!;
    expect(t.infinitive).toBe('essen');
    expect(t.columns).toEqual(['Present', 'Past', 'Future']);
    expect(t.rows).toHaveLength(6);
    expect(t.cells[0]).toEqual(['esse', 'aß', 'werde essen']); // I
    expect(t.cells[2]).toEqual(['isst', 'aß', 'wird essen']); // he / she
  });

  it('builds the French and Spanish tables from the same verb gloss', () => {
    expect(verbTable('be', 'fr-FR')!.cells[0][0]).toBe('suis');
    expect(verbTable('go', 'es-ES')!.infinitive).toBe('ir');
    expect(verbTable('go', 'es-ES')!.cells[0]).toEqual(['voy', 'fui', 'iré']);
  });

  it('gives Japanese polite forms in place of persons', () => {
    const t = verbTable('go', 'ja-JP')!;
    expect(t.rows).toEqual(['Polite', 'Polite negative']);
    expect(t.cells[0]).toEqual(['行きます', '行きました']);
    expect(t.cells[1]).toEqual(['行きません', '行きませんでした']);
  });

  it('returns null for a verb or language without a table', () => {
    expect(verbTable('swim', 'de-DE')).toBeNull();
    expect(verbTable('eat', 'it-IT')).toBeNull();
  });

  it('reads the gloss from a "to ..." word only', () => {
    expect(glossOf('to eat')).toBe('eat');
    expect(glossOf('the house')).toBeNull();
  });
});

describe('conjugation exercise', () => {
  const items = [{ en: 'the bread', t: 'das Brot' }, { en: 'to eat', t: 'essen' }];

  it('builds a conjugate exercise from the first verb with a table', () => {
    const ex = conjugationExercise(items, 'de-DE')!;
    expect(ex.kind).toBe('conjugate');
    expect(ex.item.t).toBe('essen');
    expect(ex.cells).toHaveLength(18);
    expect(ex.answer).toBe(cellsOf(verbTable('eat', 'de-DE')!).join(' / '));
  });

  it('is null when no lesson word is a tabled verb', () => {
    expect(conjugationExercise([{ en: 'the bread', t: 'das Brot' }], 'de-DE')).toBeNull();
  });

  it('adds the exercise to a lesson once, second place', () => {
    const list = ['a', 'b', 'c'].map((x) => ({ kind: 'type', item: { en: x, t: x }, answer: x }) as Exercise);
    const out = withConjugation(list, items, 'de-DE');
    expect(out.map((e) => e.kind)).toEqual(['type', 'type', 'conjugate', 'type']);
    expect(withConjugation(out, items, 'de-DE')).toBe(out);
  });
});

describe('checking the cells', () => {
  const expected = ['esse', 'aß'];

  it('is right when every cell is exact', () => {
    expect(checkCells(encodeCells(['esse', 'aß']), expected)).toBe('right');
  });

  it('forgives a missing accent but says so', () => {
    expect(checkCells(encodeCells(['esse', 'aß']), ['esse', 'aß'])).toBe('right');
    expect(checkCells(encodeCells(['etes']), ['êtes'])).toBe('accents');
  });

  it('is wrong when one cell is wrong or left out', () => {
    expect(checkCells(encodeCells(['esse', 'isst']), expected)).toBe('wrong');
    expect(checkCells(encodeCells(['esse', '']), expected)).toBe('wrong');
  });

  it('encodes nothing when every cell is empty', () => {
    expect(encodeCells(['', ' '])).toBe('');
  });
});

describe('every kept table is complete', () => {
  const ENGLISH_PERSONS = ['I', 'You', 'He / she', 'We', 'You (plural)', 'They'];
  const LANGUAGES: Array<[string, string[]]> = [['de-DE', ENGLISH_PERSONS], ['fr-FR', ENGLISH_PERSONS], ['es-ES', PERSONS]];

  it.each(LANGUAGES)('%s keeps at least 14 verbs', (lang) => {
    expect(tabledGlosses(lang).length).toBeGreaterThanOrEqual(14);
  });

  it.each(LANGUAGES)('%s: each table has one row per person, one cell per tense, and no empty form', (lang, persons) => {
    for (const gloss of tabledGlosses(lang)) {
      const t = verbTable(gloss, lang);
      expect(t).not.toBeNull();
      expect(t!.rows).toEqual(persons);
      expect(t!.cells).toHaveLength(persons.length);
      t!.cells.forEach((row) => {
        expect(row).toHaveLength(t!.columns.length);
        row.forEach((form) => expect(form.trim()).not.toBe(''));
      });
    }
  });
});

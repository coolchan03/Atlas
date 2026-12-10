/**
 * Conjugation tables for a small set of common verbs, per language. A table is a grid: the rows
 * are the persons (or, for Japanese, the polite forms), the columns are the tenses, and each cell
 * is the form the learner writes. The data is offline and pure, so the table builder and the
 * answer check are tested without a device. Spanish comes from conjugation.ts (the same rules the
 * word bubble uses); German, French and Japanese are listed here.
 */
import { conjugateSpanish, PERSONS } from './conjugation';
import { checkTyped } from './lessons';
import type { Exercise, Item } from './lessons';

export interface VerbTable { gloss: string; infinitive: string; rows: string[]; columns: string[]; cells: string[][] }

const PERSON_ROWS = ['I', 'You', 'He / she', 'We', 'You (plural)', 'They'];
const JA_ROWS = ['Polite', 'Polite negative'];

/** Cells are row-major: the rows of one column come from the same tense list. */
const byRows = (columns: string[][]): string[][] => columns[0].map((_, r) => columns.map((c) => c[r]));

interface Source { infinitive: string; rows: string[]; columns: string[]; cells: string[][] }

/** Verb glosses (the English "to ..." of the lesson word) mapped to their table, per language. */
const DATA: Record<string, Record<string, Source>> = {
  de: {
    be: {
      infinitive: 'sein', rows: PERSON_ROWS, columns: ['Present', 'Past', 'Future'],
      cells: byRows([
        ['bin', 'bist', 'ist', 'sind', 'seid', 'sind'],
        ['war', 'warst', 'war', 'waren', 'wart', 'waren'],
        ['werde sein', 'wirst sein', 'wird sein', 'werden sein', 'werdet sein', 'werden sein'],
      ]),
    },
    have: {
      infinitive: 'haben', rows: PERSON_ROWS, columns: ['Present', 'Past', 'Future'],
      cells: byRows([
        ['habe', 'hast', 'hat', 'haben', 'habt', 'haben'],
        ['hatte', 'hattest', 'hatte', 'hatten', 'hattet', 'hatten'],
        ['werde haben', 'wirst haben', 'wird haben', 'werden haben', 'werdet haben', 'werden haben'],
      ]),
    },
    go: {
      infinitive: 'gehen', rows: PERSON_ROWS, columns: ['Present', 'Past', 'Future'],
      cells: byRows([
        ['gehe', 'gehst', 'geht', 'gehen', 'geht', 'gehen'],
        ['ging', 'gingst', 'ging', 'gingen', 'gingt', 'gingen'],
        ['werde gehen', 'wirst gehen', 'wird gehen', 'werden gehen', 'werdet gehen', 'werden gehen'],
      ]),
    },
    eat: {
      infinitive: 'essen', rows: PERSON_ROWS, columns: ['Present', 'Past', 'Future'],
      cells: byRows([
        ['esse', 'isst', 'isst', 'essen', 'esst', 'essen'],
        ['aß', 'aßest', 'aß', 'aßen', 'aßt', 'aßen'],
        ['werde essen', 'wirst essen', 'wird essen', 'werden essen', 'werdet essen', 'werden essen'],
      ]),
    },
  },
  fr: {
    be: {
      infinitive: 'être', rows: PERSON_ROWS, columns: ['Present', 'Past (imperfect)', 'Future'],
      cells: byRows([
        ['suis', 'es', 'est', 'sommes', 'êtes', 'sont'],
        ['étais', 'étais', 'était', 'étions', 'étiez', 'étaient'],
        ['serai', 'seras', 'sera', 'serons', 'serez', 'seront'],
      ]),
    },
    have: {
      infinitive: 'avoir', rows: PERSON_ROWS, columns: ['Present', 'Past (imperfect)', 'Future'],
      cells: byRows([
        ['ai', 'as', 'a', 'avons', 'avez', 'ont'],
        ['avais', 'avais', 'avait', 'avions', 'aviez', 'avaient'],
        ['aurai', 'auras', 'aura', 'aurons', 'aurez', 'auront'],
      ]),
    },
    go: {
      infinitive: 'aller', rows: PERSON_ROWS, columns: ['Present', 'Past (imperfect)', 'Future'],
      cells: byRows([
        ['vais', 'vas', 'va', 'allons', 'allez', 'vont'],
        ['allais', 'allais', 'allait', 'allions', 'alliez', 'allaient'],
        ['irai', 'iras', 'ira', 'irons', 'irez', 'iront'],
      ]),
    },
    eat: {
      infinitive: 'manger', rows: PERSON_ROWS, columns: ['Present', 'Past (imperfect)', 'Future'],
      cells: byRows([
        ['mange', 'manges', 'mange', 'mangeons', 'mangez', 'mangent'],
        ['mangeais', 'mangeais', 'mangeait', 'mangions', 'mangiez', 'mangeaient'],
        ['mangerai', 'mangeras', 'mangera', 'mangerons', 'mangerez', 'mangeront'],
      ]),
    },
  },
  ja: {
    be: {
      infinitive: 'です', rows: JA_ROWS, columns: ['Present', 'Past'],
      cells: byRows([['です', 'ではありません'], ['でした', 'ではありませんでした']]),
    },
    have: {
      infinitive: '持つ', rows: JA_ROWS, columns: ['Present', 'Past'],
      cells: byRows([['持ちます', '持ちません'], ['持ちました', '持ちませんでした']]),
    },
    go: {
      infinitive: '行く', rows: JA_ROWS, columns: ['Present', 'Past'],
      cells: byRows([['行きます', '行きません'], ['行きました', '行きませんでした']]),
    },
    eat: {
      infinitive: '食べる', rows: JA_ROWS, columns: ['Present', 'Past'],
      cells: byRows([['食べます', '食べません'], ['食べました', '食べませんでした']]),
    },
  },
};

/** Spanish is built from the rule-based conjugator; its present, preterite and future are the columns. */
function spanish(gloss: string): Source | null {
  const infinitive: string | undefined = ({ be: 'ser', have: 'tener', go: 'ir', eat: 'comer' } as Record<string, string>)[gloss];
  const tenses = infinitive ? conjugateSpanish(infinitive) : null;
  if (!infinitive || !tenses) return null;
  const [present, past, , future] = tenses;
  return {
    infinitive, rows: PERSONS, columns: ['Present', 'Past (preterite)', 'Future'],
    cells: byRows([present.forms, past.forms, future.forms]),
  };
}

/** The table for a verb gloss ("eat" for "to eat") in a language code like "de-DE", or null when none is kept. */
export function verbTable(gloss: string, lang: string): VerbTable | null {
  const code = lang.slice(0, 2).toLowerCase();
  const key = gloss.trim().toLowerCase();
  const source = code === 'es' ? spanish(key) : DATA[code]?.[key];
  return source ? { gloss: key, ...source } : null;
}

/** The English gloss of a lesson word: "to eat" gives "eat"; null for anything that is not a verb. */
export const glossOf = (en: string): string | null => {
  const m = /^to\s+([a-z]+)$/i.exec(en.trim());
  return m ? m[1].toLowerCase() : null;
};

/** The learner's answer for every cell, row-major, as the typed-answer box carries it. */
export const cellsOf = (table: VerbTable): string[] => table.cells.flat();

/**
 * A conjugation exercise for the first verb in `items` that has a table in `lang`, or null.
 * The learner writes every cell of the table; the answer is the table's forms, row by row.
 */
export function conjugationExercise(items: Item[], lang: string): Extract<Exercise, { kind: 'conjugate' }> | null {
  for (const item of items) {
    const gloss = glossOf(item.en);
    const table = gloss ? verbTable(gloss, lang) : null;
    if (!table) continue;
    const cells = cellsOf(table);
    return { kind: 'conjugate', item, rows: table.rows, columns: table.columns, cells, answer: cells.join(' / ') };
  }
  return null;
}

/**
 * Puts a conjugation exercise into a lesson, second place (after the first two words are on
 * screen), when the lesson has a verb with a table. Lessons without one come back unchanged.
 */
export function withConjugation(list: Exercise[], items: Item[], lang: string): Exercise[] {
  const ex = conjugationExercise(items, lang);
  if (!ex || list.some((e) => e.kind === 'conjugate')) return list;
  return [...list.slice(0, 2), ex, ...list.slice(2)];
}

/** The typed cells, as the learner's answer carries them (a JSON list, row-major). */
export const encodeCells = (cells: string[]): string => (cells.some((c) => c.trim()) ? JSON.stringify(cells) : '');

/**
 * Checks every typed cell against the table: 'right' when all are exact, 'accents' when all are
 * right except for accents, otherwise 'wrong'. A missing cell is wrong.
 */
export function checkCells(typed: string, expected: string[]): 'right' | 'accents' | 'wrong' {
  let cells: string[] = [];
  try { cells = JSON.parse(typed || '[]'); } catch { return 'wrong'; }
  const verdicts = expected.map((answer, i) => checkTyped(cells[i] ?? '', answer));
  if (verdicts.every((v) => v === 'right')) return 'right';
  return verdicts.every((v) => v !== 'wrong') ? 'accents' : 'wrong';
}

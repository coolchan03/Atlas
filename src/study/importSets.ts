/**
 * Reads a Quizlet export, a spreadsheet of terms or questions, or a typed quiz or exam with its answer key, without a
 * model. Pure. Anything that cannot be read is listed back to the person; nothing is guessed.
 */
import type { NormalizedQuestion } from '../learning/questionImport';

export interface ImportedSet {
  /** `cards`: terms with definitions. `quiz`: questions with an answer key. */
  kind: 'cards' | 'quiz';
  items: NormalizedQuestion[];
  /** Lines or questions that were left out, each with why. */
  skipped: string[];
}

export const MAX_IMPORT = 2000;
const NUMBERED = /^\s*(?:q(?:uestion)?\s*)?(\d{1,4})\s*[.):]\s+(.+)$/i;
const OPTION = /^\s*(\*)?\s*\(?([a-h])\s*[.):]\s*(.+?)\s*(\*)?$/i;
const ANSWER = /^\s*(?:(?:correct\s+)?(?:answer|ans)\s*[:=-]|key\s*:)\s*(.+)$/i;
const EXPLAIN = /^\s*(?:explanation|explain|why|rationale)\s*[:=-]\s*(.+)$/i;
const KEY_HEADING = /^\s*(?:answer\s*key|answers)\s*:?\s*$/i;
const KEY_ENTRY = /(\d{1,4})\s*[.):=-]\s*([^\s,;]+(?:\s+(?!\d{1,4}\s*[.):=-])[^\s,;]+)*)/g;

interface Draft { n: number; prompt: string[]; options: Array<{ letter: string; text: string; starred: boolean }>; answer?: string; explain?: string }

/** The option a written answer points at: its letter, its text, or a star on the option itself. */
function chosen(d: Draft): string | undefined {
  const starred = d.options.filter((o) => o.starred);
  if (d.answer === undefined) return starred.length === 1 ? starred[0].text : undefined;
  if (!d.options.length) return d.answer;
  const said = d.answer.replace(/^\(?([a-h])\)?[.):]?$/i, '$1').trim().toLowerCase();
  return (d.options.find((o) => o.letter === said) ?? d.options.find((o) => o.text.toLowerCase() === said))?.text;
}

function finish(d: Draft, out: ImportedSet): void {
  const question = d.prompt.join(' ').trim();
  if (!question) return;
  const answer = chosen(d);
  if (!answer) { out.skipped.push(`Question ${d.n}: ${d.answer === undefined ? 'no answer given' : 'the answer is not one of the choices'}.`); return; }
  out.items.push({ question, answer, alternatives: [], ...(d.options.length >= 2 ? { options: d.options.map((o) => o.text) } : {}), ...(d.explain ? { explain: d.explain } : {}) });
}

/** A key written apart from the questions, such as "Answer key" followed by "1. B 2. C". */
function splitKey(lines: string[]): { body: string[]; key: Map<number, string> } {
  const at = lines.findIndex((l) => KEY_HEADING.test(l));
  const key = new Map<number, string>();
  if (at < 0) return { body: lines, key };
  for (const line of lines.slice(at + 1)) for (const m of line.matchAll(KEY_ENTRY)) key.set(Number(m[1]), m[2].trim());
  return { body: lines.slice(0, at), key };
}

function readLine(d: Draft, line: string): void {
  const answer = ANSWER.exec(line);
  if (answer) { d.answer = answer[1].trim(); return; }
  const explain = EXPLAIN.exec(line);
  if (explain) { d.explain = explain[1].trim(); return; }
  const option = OPTION.exec(line);
  if (option) { d.options.push({ letter: option[2].toLowerCase(), text: option[3], starred: !!(option[1] || option[4]) }); return; }
  if (!d.options.length && d.answer === undefined) d.prompt.push(line.trim());
}

function readQuiz(lines: string[]): ImportedSet {
  const { body, key } = splitKey(lines);
  const out: ImportedSet = { kind: 'quiz', items: [], skipped: [] };
  let current: Draft | undefined;
  const close = () => {
    if (!current) return;
    if (current.answer === undefined) current.answer = key.get(current.n);
    finish(current, out);
    current = undefined;
  };
  let count = 0;
  for (const line of body) {
    const numbered = NUMBERED.exec(line);
    if (numbered) { close(); current = { n: Number(numbered[1]), prompt: [numbered[2].trim()], options: [] }; count += 1; continue; }
    if (!line.trim()) continue;
    // A quiz without numbers: a new line of text after an answer starts the next question.
    if (!current || (current.answer !== undefined && !ANSWER.test(line) && !EXPLAIN.test(line))) { close(); count += 1; current = { n: count, prompt: [], options: [] }; }
    readLine(current, line);
  }
  close();
  return out;
}

/** Splits delimited text into rows, honouring quotes (CSV as spreadsheets write it). */
export function parseDelimited(text: string, sep: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false; else cell += c;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === sep) { row.push(cell); cell = ''; } else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; } else if (c !== '\r') cell += c;
  }
  row.push(cell);
  rows.push(row);
  return rows.filter((r) => r.some((x) => x.trim()));
}

const HEADER = /^(term|question|front|word)$/i;

/** Rows of `question, choice, choice, ..., answer` or `term, definition`. */
function readRows(rows: string[][]): ImportedSet {
  const head = rows.length && HEADER.test(rows[0][0].trim()) ? rows.slice(1) : rows;
  const wide = head.some((r) => r.filter((c) => c.trim()).length > 2);
  const out: ImportedSet = { kind: wide ? 'quiz' : 'cards', items: [], skipped: [] };
  head.forEach((raw, i) => {
    const cells = raw.map((c) => c.trim()).filter(Boolean);
    if (cells.length < 2) { out.skipped.push(`Row ${i + 1}: "${(cells[0] ?? '').slice(0, 40)}" has no answer.`); return; }
    const [question, ...rest] = cells;
    if (!wide) { out.items.push({ question, answer: rest[0], alternatives: [] }); return; }
    const answer = rest[rest.length - 1];
    const options = rest.slice(0, -1);
    const index = /^[a-h]$/i.test(answer) ? answer.toLowerCase().charCodeAt(0) - 97 : options.findIndex((o) => o.toLowerCase() === answer.toLowerCase());
    if (options.length >= 2 && !options[index]) { out.skipped.push(`Row ${i + 1}: the answer is not one of the choices.`); return; }
    out.items.push(options.length >= 2 ? { question, answer: options[index], alternatives: [], options } : { question, answer, alternatives: [] });
  });
  return out;
}

/** The separator a term list uses: a tab (Quizlet's default), else the one found on most lines. */
function separatorOf(lines: string[]): string | null {
  if (lines.some((l) => l.includes('\t'))) return '\t';
  const used = lines.filter((l) => l.trim());
  for (const sep of [' - ', ';', ',', ':', ' = ']) {
    if (used.length && used.filter((l) => l.includes(sep)).length / used.length >= 0.8) return sep;
  }
  return null;
}

const looksLikeQuiz = (lines: string[]): boolean => {
  const used = lines.filter((l) => l.trim());
  // A term list (a tab on most lines) stays one even if a term is the word "answer".
  if (used.filter((l) => l.includes('\t')).length / used.length >= 0.8) return false;
  if (lines.some((l) => KEY_HEADING.test(l))) return true;
  // A quiz has something that looks like a question: a number, a choice or a question mark.
  if (!used.some((l) => NUMBERED.test(l) || OPTION.test(l) || /\?\s*$/.test(l))) return false;
  return lines.some((l) => ANSWER.test(l)) || lines.some((l) => OPTION.test(l) && /\*/.test(l));
};

export function readSet(source: string): ImportedSet {
  const text = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
  if (!text) return { kind: 'cards', items: [], skipped: [] };
  const lines = text.split('\n');
  let out: ImportedSet;
  if (looksLikeQuiz(lines)) out = readQuiz(lines);
  else {
    const sep = separatorOf(lines);
    if (!sep) return { kind: 'cards', items: [], skipped: ['No terms or answers were found. Put a tab, a dash or a comma between each term and its definition, or add "Answer:" lines.'] };
    // Commas and tabs may be quoted as spreadsheets do; other separators split each line at the first one.
    out = readRows(sep === ',' || sep === '\t' ? parseDelimited(text, sep) : lines.filter((l) => l.trim()).map((l) => { const at = l.indexOf(sep); return at < 0 ? [l] : [l.slice(0, at), l.slice(at + sep.length)]; }));
  }
  if (out.items.length > MAX_IMPORT) { out.skipped.push(`Only the first ${MAX_IMPORT} were kept.`); out.items = out.items.slice(0, MAX_IMPORT); }
  return out;
}

/** Terms become questions. `swap` asks for the term from its definition; `choices` offers other answers from the set. */
export function asQuestions(items: NormalizedQuestion[], options: { swap?: boolean; choices?: boolean } = {}): NormalizedQuestion[] {
  const turned = options.swap ? items.map((i) => (i.options ? i : { ...i, question: i.answer, answer: i.question })) : items;
  if (!options.choices) return turned;
  const answers = [...new Set(turned.filter((i) => !i.options).map((i) => i.answer))];
  if (answers.length < 4) return turned;
  return turned.map((item, n) => {
    if (item.options) return item;
    const others = answers.filter((a) => a !== item.answer);
    const picks = [0, 1, 2].map((k) => others[(n * 7 + k * Math.max(1, Math.floor(others.length / 3))) % others.length]);
    const set = [...new Set([...picks, ...others])].slice(0, 3);
    set.splice(n % 4, 0, item.answer);
    return { ...item, options: set };
  });
}

/** Records typed or copied from a spreadsheet, read into one kind of record. Pure. */
import { parseClipboardTable } from '../utils/tableFormat';
import { kindDef, saveRecord, type BusinessRecord, type RecordKind } from './register';

export interface Imported { records: BusinessRecord[]; added: number; skipped: number; problem: string }

const DAY_TEXT = /^\d{4}-\d{2}-\d{2}$/;
/** The apostrophe our own export puts in front of a cell that would run as a formula. */
const plain = (cell: string) => cell.trim().replace(/^'(?=[=@+-])/, '');

/** Which column is which: named by a heading row, or title, then any date, then this kind's boxes in order. */
function columns(kind: RecordKind, first: string[]): { names: string[]; heading: boolean } {
  const { fields, titleLabel, dueLabel } = kindDef(kind);
  const named: Record<string, string> = { title: 'title', name: 'title', [titleLabel.toLowerCase()]: 'title', status: 'status', due: 'due', date: 'due', [dueLabel.toLowerCase()]: 'due' };
  const known = first.map((cell) => {
    const word = cell.trim().toLowerCase();
    if (named[word]) return named[word];
    return fields.find((f) => f.key.toLowerCase() === word || f.label.toLowerCase() === word)?.key ?? '';
  });
  return known.includes('title') ? { names: known, heading: true } : { names: [], heading: false };
}

function byPosition(kind: RecordKind, cells: string[]): Record<string, string> {
  const [title, ...rest] = cells;
  const due = rest.find((c) => DAY_TEXT.test(c)) ?? '';
  const others = rest.filter((c) => c !== due);
  return { title, due, ...Object.fromEntries(kindDef(kind).fields.map((f, i) => [f.key, others[i] ?? ''])) };
}

/** Two rows are the same record when the name, date and amount match; an import is safe to paste twice. */
const sameAs = (title: string, due: string, amount = '') => `${title.trim().toLowerCase()}|${due}|${amount.trim()}`;

export function importRecords(list: BusinessRecord[], kind: RecordKind, text: string): Imported {
  const rows = parseClipboardTable(text).map((r) => r.map(plain)).filter((r) => r.some(Boolean));
  const { names, heading } = columns(kind, rows[0] ?? []);
  const seen = new Set(list.filter((r) => r.kind === kind).map((r) => sameAs(r.title, r.due, r.fields.amount)));
  let records = list;
  let added = 0;
  let skipped = 0;
  let problem = '';
  for (const cells of rows.slice(heading ? 1 : 0)) {
    const row = heading ? Object.fromEntries(names.map((name, i) => [name, cells[i] ?? ''])) : byPosition(kind, cells);
    const { title = '', due = '', status = '', ...fields } = row;
    delete fields[''];
    const key = sameAs(title, due, fields.amount);
    if (seen.has(key)) { skipped += 1; continue; }
    try {
      records = saveRecord(records, { kind, title, due, status, fields });
      seen.add(key);
      added += 1;
    } catch (e) {
      problem = problem || `${title || 'A row with no name'}: ${(e as Error).message}`;
    }
  }
  return { records, added, skipped, problem };
}

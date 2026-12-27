/**
 * Editing an Excel file. The workbook is unpacked, cells are set on one worksheet (chosen by number or by name), and the result is
 * packed into a NEW copy beside the original; the original is never touched. Unlike a Word edit this keeps everything else in the
 * file: other cells, formulas, styles, widths, charts. Whole rows can be filled in one call (rows of values across columns). A formula
 * cell shows its old result until Excel recalculates when the copy is opened.
 */
import RNFS from 'react-native-fs';
import { zip } from 'react-native-zip-archive';
import { safeUnzip } from '../utils/safeExtract';
import { readCellEdits, readRowEdits, resolveSheetPath, setCells } from './sheetXml';
import { reserveEditedCopyPath } from './editedCopyPath';
import { confirmEditedCopy } from './editApproval';
import { atomicCopyFile } from './atomicSave';
import { visibleEditDiff } from './editSummary';

export interface SpreadsheetEditOptions {
  /** Worksheet number counted from 1, or its name. Empty means the first sheet. */
  sheet?: unknown;
  /** Rows of values to fill across columns. */
  rows?: unknown;
}

/** What the sheet choice is: a number counted from 1, or a name. Empty means the first sheet. */
function sheetChoice(raw: unknown): number | string {
  if (typeof raw === 'string') {
    const t = raw.trim();
    if (!t) return 1;
    return /^\d+$/.test(t) ? Number(t) : t;
  }
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 ? n : 1;
}

const missingSheet = (choice: number | string): string => {
  const label = typeof choice === 'string' ? `named "${choice}"` : `number ${choice}`;
  return `Nothing was changed. This workbook has no worksheet ${label}.`;
};

/** The path of the worksheet part inside the unpacked workbook. Null when the workbook has no such sheet. */
async function findSheetPart(temp: string, choice: number | string): Promise<{ part?: string; missing?: true }> {
  const hasBook = await RNFS.exists(`${temp}/xl/workbook.xml`);
  if (!hasBook) {
    if (typeof choice === 'string') return { missing: true };
    return { part: `${temp}/xl/worksheets/sheet${choice}.xml` };
  }
  const book = await RNFS.readFile(`${temp}/xl/workbook.xml`, 'utf8');
  const relsPath = `${temp}/xl/_rels/workbook.xml.rels`;
  const rels = (await RNFS.exists(relsPath)) ? await RNFS.readFile(relsPath, 'utf8') : '';
  const resolved = resolveSheetPath(book, rels, choice);
  return resolved ? { part: `${temp}/${resolved}` } : { missing: true };
}

/** Sets cells (and whole rows) on one worksheet and saves a copy. Returns what to tell the person. */
export async function editSpreadsheet(path: string, rawCells: unknown, options: SpreadsheetEditOptions = {}): Promise<string> {
  if (!/\.xlsx$/i.test(path)) return 'Only Excel (.xlsx) files can be edited here.';
  let edits;
  try {
    const hasCells = Array.isArray(rawCells) ? rawCells.length > 0 : rawCells !== undefined && rawCells !== null;
    edits = [...(hasCells ? readCellEdits(rawCells) : []), ...readRowEdits(options.rows)];
    if (!edits.length) throw new Error('No cells were given.');
  } catch (e) { return `Nothing was changed. ${(e as Error).message}`; }
  const choice = sheetChoice(options.sheet);
  const stamp = Date.now();
  const temp = `${RNFS.CachesDirectoryPath}/xlsx-edit-${stamp}`;
  const built = `${RNFS.CachesDirectoryPath}/xlsx-edit-${stamp}.xlsx`;
  try {
    await safeUnzip(path, temp);
    const found = await findSheetPart(temp, choice);
    if (!found.part || !(await RNFS.exists(found.part))) return missingSheet(choice);
    const part = found.part;
    let xml: string;
    try { xml = setCells(await RNFS.readFile(part, 'utf8'), edits); } catch (e) { return `Nothing was changed. ${(e as Error).message}`; }
    const review = edits.map((edit) => `Set cell ${edit.cell} to ${JSON.stringify(edit.value)}`);
    if (!(await confirmEditedCopy('Excel', path, review))) return 'The edit was declined. No copy was saved.';
    await RNFS.writeFile(part, xml, 'utf8');
    await RNFS.unlink(built).catch(() => undefined);
    await zip(temp, built);
    const output = await reserveEditedCopyPath(path, (candidate) => RNFS.exists(candidate));
    const target = output.path;
    try { await atomicCopyFile(built, target); } finally { output.release(); }
    const where = typeof choice === 'string' ? `worksheet "${choice}"` : `worksheet ${choice}`;
    const diff = visibleEditDiff(edits.map((edit) => ({ cell: edit.cell, value: edit.value })));
    return `Set ${edits.length} cell${edits.length === 1 ? '' : 's'} on ${where} and saved a copy: ${target}. The original is unchanged. Formulas show their old result until the copy is opened in Excel.${diff ? `\n\n${diff}` : ''}`;
  } finally {
    await RNFS.unlink(temp).catch(() => undefined);
    await RNFS.unlink(built).catch(() => undefined);
  }
}

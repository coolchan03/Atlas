/**
 * Editing an Excel file, first draft. The workbook is unpacked, only the named cells of one worksheet are set, and the result is packed
 * into a NEW copy beside the original; the original is never touched. Unlike a Word edit this keeps everything else in the file: other
 * cells, formulas, styles, widths, charts. A formula cell shows its old result until Excel recalculates when the copy is opened.
 */
import RNFS from 'react-native-fs';
import { zip } from 'react-native-zip-archive';
import { safeUnzip } from '../utils/safeExtract';
import { readCellEdits, setCells } from './sheetXml';
import { reserveEditedCopyPath } from './editedCopyPath';
import { confirmEditedCopy } from './editApproval';

/** Sets cells on one worksheet (counted from 1, the first by default) and saves a copy. Returns what to tell the person. */
export async function editSpreadsheet(path: string, rawCells: unknown, sheetNumber: unknown): Promise<string> {
  if (!/\.xlsx$/i.test(path)) return 'Only Excel (.xlsx) files can be edited here.';
  let edits;
  try { edits = readCellEdits(rawCells); } catch (e) { return `Nothing was changed. ${(e as Error).message}`; }
  const sheet = Number.isInteger(Number(sheetNumber)) && Number(sheetNumber) >= 1 ? Number(sheetNumber) : 1;
  const temp = `${RNFS.CachesDirectoryPath}/xlsx-edit-${Date.now()}`;
  const built = `${RNFS.CachesDirectoryPath}/xlsx-edit-${Date.now()}.xlsx`;
  try {
    await safeUnzip(path, temp);
    const part = `${temp}/xl/worksheets/sheet${sheet}.xml`;
    if (!(await RNFS.exists(part))) return `Nothing was changed. This workbook has no worksheet number ${sheet}.`;
    let xml: string;
    try { xml = setCells(await RNFS.readFile(part, 'utf8'), edits); } catch (e) { return `Nothing was changed. ${(e as Error).message}`; }
    const review = edits.map((edit) => `Set cell ${edit.cell} to ${JSON.stringify(edit.value)}`);
    if (!(await confirmEditedCopy('Excel', path, review))) return 'The edit was declined. No copy was saved.';
    await RNFS.writeFile(part, xml, 'utf8');
    await RNFS.unlink(built).catch(() => undefined);
    await zip(temp, built);
    const output = await reserveEditedCopyPath(path, (candidate) => RNFS.exists(candidate));
    const target = output.path;
    try { await RNFS.copyFile(built, target); } finally { output.release(); }
    return `Set ${edits.length} cell${edits.length === 1 ? '' : 's'} on worksheet ${sheet} and saved a copy: ${target}. The original is unchanged. Formulas show their old result until the copy is opened in Excel.`;
  } finally {
    await RNFS.unlink(temp).catch(() => undefined);
    await RNFS.unlink(built).catch(() => undefined);
  }
}

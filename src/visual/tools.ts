/**
 * The AI's tools for turning what a picture shows into checked data. The app's vision model or text recognition reads the picture; these
 * take that text and do the arithmetic and the table building, so totals are checked and a sheet can be made from a photographed table.
 */
import { useArtifacts } from '../artifacts/store';
import type { ToolSpec } from '../aitools/types';
import { sheetFromCsv } from '../office/sheet';
import { parseReceipt, tableFromText } from './parse';

export const VISUAL_TOOLS: ToolSpec[] = [
  { name: 'visual_receipt', description: 'Turn the text read from a receipt or invoice picture into the merchant, date, items, subtotal, tax and total, and CHECK that the items and totals agree (it says when they do not, which usually means a misread line). Read the picture first with the image or document tools.', tags: ['receipt', 'invoice', 'expense', 'photo of receipt', 'scan receipt', 'total', 'bill', 'ocr'],
    input: { text: { type: 'string', description: 'The text read from the picture', required: true, maxLength: 20_000 } }, output: 'Merchant, date, items, totals and any checks that failed.', permissions: ['compute'],
    run: (a) => parseReceipt(String(a.text)) },
  { name: 'visual_table', description: 'Turn table text read from a picture (columns separated by tabs, | or two or more spaces) into a spreadsheet saved in My items. Says which lines do not have the same number of columns, which usually means a misread line.', tags: ['table', 'photo of table', 'screenshot table', 'spreadsheet from picture', 'ocr', 'extract table', 'chart data'],
    input: { text: { type: 'string', description: 'The table text', required: true, maxLength: 100_000 }, title: { type: 'string', description: 'Name for the sheet', required: true, maxLength: 80 } }, output: 'The sheet id, its size and any uneven lines.', permissions: ['compute'],
    run: (a) => {
      const t = tableFromText(String(a.text));
      if ('error' in t) throw new Error(t.error);
      const sheet = sheetFromCsv(t.csv);
      if ('error' in sheet) throw new Error(sheet.error);
      const art = useArtifacts.getState().create({ kind: 'sheet', title: String(a.title).trim(), data: JSON.stringify(sheet.sheet) });
      return { id: art.id, rows: t.rows, columns: t.columns, unevenLines: t.ragged, note: t.ragged.length ? 'Some lines have fewer columns than the rest. Check them against the picture.' : undefined };
    } },
];

/**
 * Setting cells in an Excel worksheet's XML. Pure text work, so it is tested without a phone. Only the cells named are touched: every other
 * cell, formula, style and column width stays exactly as it was. A cell keeps its style (the s="..." attribute) when its value changes.
 */

export interface CellEdit { cell: string; value: string | number }

/** Control characters are not allowed in XML at all; one would make Excel call the whole file broken, so they are dropped. */
const escapeXml = (s: string): string => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const REF = /^([A-Z]{1,3})([1-9]\d{0,6})$/;
const CELL = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
const ROW = /<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g;

/** The edits the model gave. Throws a sentence naming the first bad one, so nothing is half applied. */
export function readCellEdits(raw: unknown): CellEdit[] {
  if (!Array.isArray(raw) || raw.length === 0) throw new Error('No cells were given.');
  return raw.map((item, i) => {
    const cell = typeof (item as { cell?: unknown })?.cell === 'string' ? (item as { cell: string }).cell.trim().toUpperCase() : '';
    const value = (item as { value?: unknown })?.value;
    if (!REF.test(cell)) throw new Error(`Cell ${i + 1} has no valid reference such as B3.`);
    if (typeof value !== 'string' && typeof value !== 'number') throw new Error(`Cell ${cell} needs a text or number value.`);
    return { cell, value };
  });
}

const columnNumber = (letters: string): number => [...letters].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
const attr = (attrs: string, name: string): string | undefined => new RegExp(`\\b${name}="([^"]*)"`).exec(attrs)?.[1];

/** The XML for one cell. A value starting with = is a formula, a number is a number, anything else is text. */
export function cellXml(ref: string, value: string | number, style?: string): string {
  const s = style ? ` s="${style}"` : '';
  if (typeof value === 'number') return Number.isFinite(value) ? `<c r="${ref}"${s}><v>${value}</v></c>` : `<c r="${ref}"${s}/>`;
  if (value.startsWith('=')) return `<c r="${ref}"${s}><f>${escapeXml(value.slice(1))}</f></c>`;
  if (value === '') return `<c r="${ref}"${s}/>`;
  return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
}

function setInRow(inner: string, ref: string, value: string | number): string {
  const col = columnNumber(REF.exec(ref)![1]);
  let result = '';
  let last = 0;
  let placed = false;
  for (const m of inner.matchAll(CELL)) {
    const there = attr(m[1], 'r') ?? '';
    const thereCol = columnNumber(there.replace(/\d+/g, ''));
    if (!placed && there === ref) {
      result += inner.slice(last, m.index) + cellXml(ref, value, attr(m[1], 's'));
      last = m.index! + m[0].length; placed = true;
    } else if (!placed && thereCol > col) {
      result += inner.slice(last, m.index) + cellXml(ref, value);
      last = m.index!; placed = true;
    }
  }
  return `${result}${inner.slice(last)}${placed ? '' : cellXml(ref, value)}`;
}

function setOne(xml: string, ref: string, value: string | number): string {
  const rowNo = Number(REF.exec(ref)![2]);
  let before: RegExpMatchArray | undefined;
  for (const m of xml.matchAll(ROW)) {
    const r = Number(attr(m[1], 'r'));
    if (r === rowNo) {
      const open = `<row${m[1].replace(/\/$/, '')}>`;
      return `${xml.slice(0, m.index)}${open}${setInRow(m[2] ?? '', ref, value)}</row>${xml.slice(m.index! + m[0].length)}`;
    }
    if (!before && r > rowNo) before = m;
  }
  const row = `<row r="${rowNo}">${cellXml(ref, value)}</row>`;
  if (before) return xml.slice(0, before.index) + row + xml.slice(before.index);
  if (/<sheetData\s*\/>/.test(xml)) return xml.replace(/<sheetData\s*\/>/, `<sheetData>${row}</sheetData>`);
  if (xml.includes('</sheetData>')) return xml.replace('</sheetData>', `${row}</sheetData>`);
  throw new Error('This worksheet has no sheet data to edit.');
}

/** The worksheet XML with each cell set. Cells not named are left alone. */
export function setCells(xml: string, edits: CellEdit[]): string {
  return edits.reduce((out, e) => setOne(out, e.cell, e.value), xml);
}

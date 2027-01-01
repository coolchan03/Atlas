/* eslint-disable max-params, no-control-regex -- explicit patch fields and XML helpers read clearer with positional arguments; control characters are stripped from XML text. */
/**
 * In-place editing of existing Office Open XML packages: patch only the XML parts named, preserve every other
 * part byte-for-byte (including styles, media and relationships), and always hand back bytes for a NEW copy.
 * All checks run before a copy is written; a bad edit changes nothing.
 */
import { editRuns } from '../documents/runText';
import { editSlides } from '../documents/slideXml';
import { resolveSheetPath } from '../documents/sheetXml';
import { OfficePatchError } from './officePatchTypes';
import { patchZip, readZipEntry, parseZip, ZipError, utf8Decode, type ZipLimits } from './zip';

export { OfficePatchError } from './officePatchTypes';
export type { OfficePatchErrorCode } from './officePatchTypes';

export interface TextEdit { old: string; new: string }
export interface CellValueEdit { cell: string; value: string | number }
export type OfficeKind = 'docx' | 'xlsx' | 'pptx';

export interface OfficePatchSummary {
  kind: OfficeKind;
  editCount: number;
  changedParts: string[];
  originalUnchanged: true;
  suggestedName: string;
}

export interface XlsxPatchOptions {
  /** Worksheet number counted from 1, or its name. Default 1. */
  sheet?: number | string;
}

export interface OfficeCopyIO {
  exists(path: string): Promise<boolean>;
  write(path: string, bytes: Uint8Array): Promise<void>;
}

const MAX_EDITS = 500;
const MAX_CELLS = 2000;
const MAX_TEXT = 100_000;
const CELL_REF = /^([A-Z]{1,3})([1-9]\d{0,6})$/;
const CELL_TAG = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
const ROW_TAG = /<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g;

const escapeXml = (value: string): string => value
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const attr = (attrs: string, name: string): string | undefined => {
  const match = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(attrs);
  return match?.[1] ?? match?.[2];
};
const columnNumber = (letters: string): number => [...letters].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);

function wrapZipError(error: unknown): never {
  if (error instanceof OfficePatchError) throw error;
  if (error instanceof ZipError) {
    const code = error.code === 'oversize' ? 'oversize' : error.code === 'unsupported' ? 'unsupported' : 'malformed';
    throw new OfficePatchError(code, error.message);
  }
  throw error;
}

/** The extension's editor kind, or a plain refusal for other files. */
export function officeKindFromName(name: string): OfficeKind {
  const lower = name.toLowerCase();
  if (lower.endsWith('.docx')) return 'docx';
  if (lower.endsWith('.xlsx')) return 'xlsx';
  if (lower.endsWith('.pptx')) return 'pptx';
  throw new OfficePatchError('wrong-kind', 'Only Word (.docx), Excel (.xlsx) and PowerPoint (.pptx) files can be edited here.');
}

/** A new copy path beside the original. Never returns the original path. */
export function suggestedCopyPath(originalPath: string, existing: ReadonlySet<string> = new Set()): string {
  const slash = Math.max(originalPath.lastIndexOf('/'), originalPath.lastIndexOf('\\'));
  const dir = slash >= 0 ? originalPath.slice(0, slash + 1) : '';
  const base = slash >= 0 ? originalPath.slice(slash + 1) : originalPath;
  const dot = base.lastIndexOf('.');
  const stem = dot > 0 ? base.slice(0, dot) : base;
  const ext = dot > 0 ? base.slice(dot) : '';
  const alreadyEdited = /^(.*-edited)(?:-(\d+))?$/.exec(stem);
  if (alreadyEdited) {
    const start = alreadyEdited[2] ? Number(alreadyEdited[2]) + 1 : 2;
    for (let n = start; n < start + 1000; n += 1) {
      const candidate = `${dir}${alreadyEdited[1]}-${n}${ext}`;
      if (candidate !== originalPath && !existing.has(candidate)) return candidate;
    }
  }
  for (let n = 1; n < 1000; n += 1) {
    const suffix = n === 1 ? '' : `-${n}`;
    const candidate = `${dir}${stem}-edited${suffix}${ext}`;
    if (candidate !== originalPath && !existing.has(candidate)) return candidate;
  }
  throw new OfficePatchError('bad-input', 'Could not make a new copy name. Rename the original file and try again.');
}

function cleanText(value: unknown, what: string): string {
  if (typeof value !== 'string') throw new OfficePatchError('bad-input', `${what} must be text.`);
  if (value.length > MAX_TEXT) throw new OfficePatchError('oversize', `${what} is too long to edit safely.`);
  return value;
}

function readTextEdits(raw: unknown): TextEdit[] {
  if (!Array.isArray(raw) || raw.length === 0) throw new OfficePatchError('bad-input', 'No edits were given.');
  if (raw.length > MAX_EDITS) throw new OfficePatchError('oversize', 'Too many edits were given at once.');
  return raw.map((item, index) => {
    const edit = (item ?? {}) as { old?: unknown; new?: unknown };
    const oldText = cleanText(edit.old, `Edit ${index + 1} old text`);
    if (!oldText) throw new OfficePatchError('bad-input', `Edit ${index + 1} has no old text.`);
    const newText = cleanText(edit.new, `Edit ${index + 1} new text`);
    return { old: oldText, new: newText };
  });
}

function applyDocx(bytes: Uint8Array, rawEdits: unknown, limits: Partial<ZipLimits>): { bytes: Uint8Array; changedParts: string[]; editCount: number } {
  const edits = readTextEdits(rawEdits);
  const entries = parseZip(bytes, limits);
  const names = entries.map((entry) => entry.name);
  if (!names.includes('word/document.xml')) throw new OfficePatchError('malformed', 'This file does not look like a Word document: word/document.xml is missing.');
  const parts = names.filter((name) => /^word\/(document|header\d*|footer\d*|footnotes|endnotes)\.xml$/.test(name));
  const files: Record<string, string> = {};
  for (const name of parts) files[name] = utf8Decode(readZipEntry(bytes, entries.find((entry) => entry.name === name)!, limits));
  const result = editRuns(files, 'word', edits);
  if (!result.ok) throw new OfficePatchError(/more than once|matched/.test(result.reason) ? 'ambiguous' : 'no-match', result.reason);
  const patches: Record<string, string> = {};
  for (const name of parts) if (result.files[name] !== files[name]) patches[name] = result.files[name];
  const changedParts = Object.keys(patches);
  if (!changedParts.length) throw new OfficePatchError('no-match', 'No text was changed.');
  const patched = patchZip(bytes, patches, limits);
  return { bytes: patched.bytes, changedParts, editCount: edits.length };
}

function applyPptx(bytes: Uint8Array, rawEdits: unknown, limits: Partial<ZipLimits>): { bytes: Uint8Array; changedParts: string[]; editCount: number } {
  const edits = readTextEdits(rawEdits);
  const entries = parseZip(bytes, limits);
  const names = entries.map((entry) => entry.name);
  const slideNames = names.filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name));
  if (!slideNames.length) throw new OfficePatchError('malformed', 'This file does not look like a PowerPoint deck: no slides were found.');
  const parts = names.filter((name) => /^ppt\/(slides\/slide\d+|notesSlides\/notesSlide\d+)\.xml$/.test(name));
  const files: Record<string, string> = {};
  for (const name of parts) files[name] = utf8Decode(readZipEntry(bytes, entries.find((entry) => entry.name === name)!, limits));
  const result = editSlides(files, edits);
  if (!result.ok) throw new OfficePatchError(/more than once|matched/.test(result.reason) ? 'ambiguous' : 'no-match', result.reason);
  const patches: Record<string, string> = {};
  for (const name of parts) if (result.files[name] !== files[name]) patches[name] = result.files[name];
  const changedParts = Object.keys(patches);
  if (!changedParts.length) throw new OfficePatchError('no-match', 'No slide text was changed.');
  const patched = patchZip(bytes, patches, limits);
  return { bytes: patched.bytes, changedParts, editCount: result.changed };
}

function readCellEdits(raw: unknown): CellValueEdit[] {
  if (!Array.isArray(raw) || raw.length === 0) throw new OfficePatchError('bad-input', 'No cells were given.');
  if (raw.length > MAX_CELLS) throw new OfficePatchError('oversize', 'Too many cells were given at once.');
  return raw.map((item, index) => {
    const edit = (item ?? {}) as { cell?: unknown; value?: unknown };
    const cell = typeof edit.cell === 'string' ? edit.cell.trim().toUpperCase() : '';
    if (!CELL_REF.test(cell)) throw new OfficePatchError('bad-input', `Cell ${index + 1} needs a valid reference such as B3.`);
    if (typeof edit.value !== 'string' && typeof edit.value !== 'number') throw new OfficePatchError('bad-input', `Cell ${cell} needs a text or number value.`);
    if (typeof edit.value === 'string' && edit.value.length > MAX_TEXT) throw new OfficePatchError('oversize', `Cell ${cell} text is too long to edit safely.`);
    return { cell, value: edit.value };
  });
}

function adjustSharedCount(xml: string, countDelta: number, uniqueDelta: number): string {
  const opening = /<sst\b([^>]*)>/.exec(xml);
  if (!opening) return xml;
  const attrs = opening[1]
    .replace(/(\bcount\s*=\s*)(["'])(\d+)\2/, (_m, prefix, quote, n) => `${prefix}${quote}${Math.max(0, Number(n) + countDelta)}${quote}`)
    .replace(/(\buniqueCount\s*=\s*)(["'])(\d+)\2/, (_m, prefix, quote, n) => `${prefix}${quote}${Math.max(0, Number(n) + uniqueDelta)}${quote}`);
  return xml.replace(opening[0], `<sst${attrs}>`);
}

function appendSharedString(sharedXml: string, text: string, countDelta: number): { xml: string; index: number } {
  if (!/<\/sst>\s*$/.test(sharedXml)) throw new OfficePatchError('malformed', 'The workbook shared strings part is damaged.');
  const index = (sharedXml.match(/<si\b/g) ?? []).length;
  let xml = sharedXml.replace(/<\/sst>\s*$/, `<si><t xml:space="preserve">${escapeXml(text)}</t></si></sst>`);
  xml = adjustSharedCount(xml, countDelta, 1);
  return { xml, index };
}

function cellXmlFor(ref: string, value: string | number, style: string | undefined, shared: string | null, wasShared = false): { cell: string; shared?: string } {
  const s = style ? ` s="${style}"` : '';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return { cell: `<c r="${ref}"${s}/>`, ...(wasShared && shared !== null ? { shared: adjustSharedCount(shared, -1, 0) } : {}) };
    return { cell: `<c r="${ref}"${s}><v>${value}</v></c>`, ...(wasShared && shared !== null ? { shared: adjustSharedCount(shared, -1, 0) } : {}) };
  }
  if (value.startsWith('=')) return { cell: `<c r="${ref}"${s}><f>${escapeXml(value.slice(1))}</f></c>`, ...(wasShared && shared !== null ? { shared: adjustSharedCount(shared, -1, 0) } : {}) };
  if (value === '') return { cell: `<c r="${ref}"${s}/>`, ...(wasShared && shared !== null ? { shared: adjustSharedCount(shared, -1, 0) } : {}) };
  if (shared === null) return { cell: `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>` };
  const added = appendSharedString(shared, value, wasShared ? 0 : 1);
  return { cell: `<c r="${ref}"${s} t="s"><v>${added.index}</v></c>`, shared: added.xml };
}

function setCellInRow(rowXml: string, ref: string, value: string | number, sharedXml: string | null): { row: string; shared?: string } {
  const col = columnNumber(CELL_REF.exec(ref)![1].replace(/\d+$/, ''));
  const cellPattern = new RegExp(`<c\\b([^>]*?\\br\\s*=\\s*["']${ref}["'][^>]*?)(?:\\/>|>([\\s\\S]*?)<\\/c>)`);
  const existing = cellPattern.exec(rowXml);
  if (existing) {
    const style = attr(existing[1], 's');
    const wasShared = attr(existing[1], 't') === 's';
    const built = cellXmlFor(ref, value, style, sharedXml, wasShared);
    return { row: `${rowXml.slice(0, existing.index)}${built.cell}${rowXml.slice(existing.index + existing[0].length)}`, ...(built.shared !== undefined ? { shared: built.shared } : {}) };
  }
  // Insert before the first cell with a higher column so the sheet keeps its cell order.
  let insertAt = rowXml.lastIndexOf('</row>');
  let localShared = sharedXml;
  for (const match of rowXml.matchAll(CELL_TAG)) {
    const there = attr(match[1], 'r') ?? '';
    const thereCol = columnNumber(there.replace(/\d+$/, ''));
    if (thereCol > col) { insertAt = match.index ?? insertAt; break; }
  }
  const built = cellXmlFor(ref, value, undefined, localShared);
  localShared = built.shared ?? localShared;
  const cut = insertAt < 0 ? rowXml.length : insertAt;
  return { row: `${rowXml.slice(0, cut)}${built.cell}${rowXml.slice(cut)}`, ...(localShared !== sharedXml ? { shared: localShared ?? undefined } : {}) };
}

function setSheetCell(xml: string, ref: string, value: string | number, sharedXml: string | null): { xml: string; shared?: string } {
  const rowNo = Number(CELL_REF.exec(ref)![2]);
  let before: RegExpMatchArray | undefined;
  for (const match of xml.matchAll(ROW_TAG)) {
    const row = Number(attr(match[1], 'r'));
    if (row === rowNo) {
      const open = `<row${match[1].replace(/\/$/, '')}>`;
      const inner = match[2] ?? '';
      const changed = setCellInRow(inner, ref, value, sharedXml);
      return { xml: `${xml.slice(0, match.index)}${open}${changed.row}</row>${xml.slice((match.index ?? 0) + match[0].length)}`, ...(changed.shared !== undefined ? { shared: changed.shared } : {}) };
    }
    if (!before && row > rowNo) before = match;
  }
  const built = cellXmlFor(ref, value, undefined, sharedXml);
  const row = `<row r="${rowNo}">${built.cell}</row>`;
  const nextShared = built.shared ?? sharedXml;
  if (before) {
    const cut = before.index ?? 0;
    return { xml: `${xml.slice(0, cut)}${row}${xml.slice(cut)}`, ...(nextShared !== sharedXml ? { shared: nextShared ?? undefined } : {}) };
  }
  if (/<sheetData\s*\/>/.test(xml)) {
    return { xml: xml.replace(/<sheetData\s*\/>/, `<sheetData>${row}</sheetData>`), ...(nextShared !== sharedXml ? { shared: nextShared ?? undefined } : {}) };
  }
  if (xml.includes('</sheetData>')) {
    return { xml: xml.replace('</sheetData>', `${row}</sheetData>`), ...(nextShared !== sharedXml ? { shared: nextShared ?? undefined } : {}) };
  }
  throw new OfficePatchError('malformed', 'This worksheet has no sheet data to edit.');
}

function applyXlsx(bytes: Uint8Array, rawCells: unknown, options: XlsxPatchOptions, limits: Partial<ZipLimits>): { bytes: Uint8Array; changedParts: string[]; editCount: number } {
  const edits = readCellEdits(rawCells);
  const entries = parseZip(bytes, limits);
  const names = entries.map((entry) => entry.name);
  const read = (name: string): string => utf8Decode(readZipEntry(bytes, entries.find((entry) => entry.name === name)!, limits));
  const hasBook = names.includes('xl/workbook.xml');
  const sheetChoice = options.sheet ?? 1;
  let sheetPath: string | null;
  if (hasBook) {
    const book = read('xl/workbook.xml');
    const rels = names.includes('xl/_rels/workbook.xml.rels') ? read('xl/_rels/workbook.xml.rels') : '';
    sheetPath = resolveSheetPath(book, rels, sheetChoice);
  } else {
    sheetPath = typeof sheetChoice === 'number' ? `xl/worksheets/sheet${sheetChoice}.xml` : null;
  }
  if (!sheetPath || !names.includes(sheetPath)) {
    const label = typeof sheetChoice === 'string' ? `named "${sheetChoice}"` : `number ${sheetChoice}`;
    throw new OfficePatchError('malformed', `This workbook has no worksheet ${label}.`);
  }
  const sharedPath = 'xl/sharedStrings.xml';
  const originalSheet = read(sheetPath);
  let sheet = originalSheet;
  let shared: string | null = names.includes(sharedPath) ? read(sharedPath) : null;
  const originalShared = shared;
  for (const edit of edits) {
    const next = setSheetCell(sheet, edit.cell, edit.value, shared);
    sheet = next.xml;
    if (next.shared !== undefined) shared = next.shared;
  }
  const patches: Record<string, string> = {};
  if (sheet !== originalSheet) patches[sheetPath] = sheet;
  if (shared !== null && shared !== originalShared) patches[sharedPath] = shared;
  const changedParts = Object.keys(patches);
  if (!changedParts.length) throw new OfficePatchError('no-match', 'No cells were changed.');
  const patched = patchZip(bytes, patches, limits);
  return { bytes: patched.bytes, changedParts, editCount: edits.length };
}

/**
 * Patches a .docx, .xlsx or .pptx held in memory and returns NEW bytes plus a change summary.
 * The input bytes are never changed. Throws OfficePatchError on any problem, changing nothing.
 */
export function patchOfficeBytes(
  kind: OfficeKind,
  input: Uint8Array,
  edits: unknown,
  options: { sheet?: number | string; limits?: Partial<ZipLimits>; fileName?: string } = {},
): { bytes: Uint8Array; summary: OfficePatchSummary } {
  try {
    if (!(input instanceof Uint8Array) || input.length === 0) throw new OfficePatchError('bad-input', 'The file is empty or unreadable.');
    if (kind !== 'docx' && kind !== 'xlsx' && kind !== 'pptx') throw new OfficePatchError('wrong-kind', 'Choose a Word, Excel or PowerPoint file.');
    const limits = options.limits ?? {};
    let result: { bytes: Uint8Array; changedParts: string[]; editCount: number };
    if (kind === 'docx') result = applyDocx(input, edits, limits);
    else if (kind === 'pptx') result = applyPptx(input, edits, limits);
    else result = applyXlsx(input, edits, options, limits);
    const baseName = options.fileName ?? `document.${kind}`;
    return {
      bytes: result.bytes,
      summary: {
        kind,
        editCount: result.editCount,
        changedParts: result.changedParts,
        originalUnchanged: true,
        suggestedName: suggestedCopyPath(baseName),
      },
    };
  } catch (error) {
    wrapZipError(error);
  }
}

/** Writes the patched bytes to a fresh path; refuses to use the original path or overwrite an existing file. */
export async function saveEditedOfficeCopy(input: { originalPath: string; bytes: Uint8Array; io: OfficeCopyIO; existing?: ReadonlySet<string> }): Promise<string> {
  const { originalPath, bytes, io, existing = new Set<string>() } = input;
  if (!originalPath.trim()) throw new OfficePatchError('bad-input', 'The original file path is empty.');
  const taken = new Set(existing);
  for (let attempt = 0; attempt < 1000; attempt += 1) {
    const target = suggestedCopyPath(originalPath, taken);
    if (target === originalPath) continue;
    if (await io.exists(target)) { taken.add(target); continue; }
    await io.write(target, bytes);
    return target;
  }
  throw new OfficePatchError('bad-input', 'Could not find a free copy name. Rename or move the old copy and try again.');
}

/** Helper for callers that already hold the file name: detects the kind and patches it. */
export function patchNamedOfficeFile(fileName: string, bytes: Uint8Array, edits: unknown, options: { sheet?: number | string; limits?: Partial<ZipLimits> } = {}): { bytes: Uint8Array; summary: OfficePatchSummary } {
  const kind = officeKindFromName(fileName);
  return patchOfficeBytes(kind, bytes, edits, { ...options, fileName });
}



/**
 * Making new Office files for the person: a Word document from Markdown, an Excel workbook from rows (numbers stay numbers, a value
 * starting with = is a formula), and a PowerPoint deck from slides in one of the presentation looks. Each is a zip of XML parts built
 * here, saved where the person said (the workspace by default). Replacing a file that is already there asks first.
 */
import RNFS from 'react-native-fs';
import { zip } from 'react-native-zip-archive';
import type { ToolDefinition } from '../services/tools/types';
import { confirm, resolvePath } from '../atlasTools/deviceTools';
import { docxParts, DOCUMENT_LOOKS, type DocumentStyle } from '../services/docxExport';
import { pptxParts } from '../services/presentationExport';
import { cleanPresentationSlides, PRESENTATION_TEMPLATES, SLIDE_LAYOUTS, type PresentationSlide, type SlideLayout } from '../services/presentationTemplates';
import { cellXml } from './sheetXml';
import { saveFileCheckpoint } from '../services/checkpoints/fileCheckpoints';

type Parts = Record<string, string>;
export type CellValue = string | number;
export interface SheetInput { name: string; rows: CellValue[][] }

const MAX_SHEETS = 20;
const MAX_ROWS = 20_000;
const MAX_COLS = 200;
const esc = (s: string): string => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** A1-style column letters for a column counted from 0. */
export function columnLetters(n: number): string {
  let out = '';
  for (let i = n + 1; i > 0; i = Math.floor((i - 1) / 26)) out = String.fromCharCode(65 + ((i - 1) % 26)) + out;
  return out;
}

/** A cell value from the model: numbers, and number-looking text, become numbers; the rest stays text. */
const cellValue = (v: unknown): CellValue => {
  if (typeof v === 'number') return v;
  const text = v === null || v === undefined ? '' : String(v);
  const t = text.trim();
  // A leading zero (a ZIP code, an ID) or more digits than Excel keeps exactly (an account number) stays text, as written.
  const keepAsText = /^-?0\d/.test(t) || t.replace(/\D/g, '').length > 15;
  return /^-?\d+(\.\d+)?$/.test(t) && !keepAsText ? Number(t) : text;
};

/** Sheet names Excel accepts: at most 31 characters, none of []:*?/\, and each one different. */
export function sheetNames(names: string[]): string[] {
  const seen = new Set<string>();
  return names.map((raw, i) => {
    let name = (raw || `Sheet${i + 1}`).replace(/[[\]:*?/\\]/g, ' ').trim().slice(0, 31) || `Sheet${i + 1}`;
    for (let n = 2; seen.has(name.toLowerCase()); n += 1) name = `${name.slice(0, 27)} (${n})`;
    seen.add(name.toLowerCase());
    return name;
  });
}

/** The parts of a new .xlsx. With `header`, the first row of each sheet is bold and stays in view when scrolling. */
export function xlsxParts(sheets: SheetInput[], header = true): Parts {
  const names = sheetNames(sheets.map((s) => s.name));
  const parts: Parts = {
    '[Content_Types].xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`,
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names.map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets><calcPr fullCalcOnLoad="1"/></workbook>`,
    'xl/_rels/workbook.xml.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf fontId="0"/><xf fontId="1" applyFont="1"/></cellXfs></styleSheet>',
  };
  sheets.forEach((sheet, i) => {
    const rows = sheet.rows.slice(0, MAX_ROWS).map((r, y) => `<row r="${y + 1}">${r.slice(0, MAX_COLS).map((v, x) => cellXml(`${columnLetters(x)}${y + 1}`, v, header && y === 0 ? '1' : undefined)).join('')}</row>`).join('');
    const freeze = header && sheet.rows.length > 1 ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' : '';
    parts[`xl/worksheets/sheet${i + 1}.xml`] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${freeze}<sheetData>${rows}</sheetData></worksheet>`;
  });
  return parts;
}

/** The sheets the model gave: either `sheets` [{ name, rows }] or a single `rows` table. */
export function readSheets(args: Record<string, unknown>): SheetInput[] {
  const raw = Array.isArray(args.sheets) ? args.sheets : Array.isArray(args.rows) ? [{ name: 'Sheet1', rows: args.rows }] : [];
  return raw.slice(0, MAX_SHEETS).map((s, i) => {
    const sheet = s as { name?: unknown; rows?: unknown };
    const rows = Array.isArray(sheet.rows) ? sheet.rows.map((r) => (Array.isArray(r) ? r.map(cellValue) : [cellValue(r)])) : [];
    return { name: typeof sheet.name === 'string' ? sheet.name : `Sheet${i + 1}`, rows };
  }).filter((s) => s.rows.length);
}

const LAYOUTS = new Set(SLIDE_LAYOUTS.map((l) => l.id));
/** The slides the model gave, made safe. A first slide with no layout is a title slide; the rest are content slides. */
export function readSlides(raw: unknown): PresentationSlide[] {
  if (!Array.isArray(raw)) return [];
  return cleanPresentationSlides(raw.map((s, i) => {
    const slide = (s ?? {}) as { layout?: unknown; title?: unknown; subtitle?: unknown; bullets?: unknown };
    const layout = LAYOUTS.has(slide.layout as SlideLayout) ? slide.layout as SlideLayout : i === 0 ? 'title' : 'bullets';
    return { layout, title: String(slide.title ?? ''), subtitle: String(slide.subtitle ?? ''), bullets: Array.isArray(slide.bullets) ? slide.bullets.map(String) : [] };
  })).filter((s) => s.title || s.subtitle || s.bullets.length);
}

/** Packs the parts into a file at `target`, asking first if a file is there already. Returns what to tell the person. */
async function save(target: string, parts: Parts, meta: { what: string; conversationId?: string }): Promise<string> {
  const { what, conversationId } = meta;
  if (await RNFS.exists(target)) {
    const ok = await confirm('Replace file?', `${target}\n\nA new ${what} would take its place.`, 'Replace');
    if (!ok) return 'The person said no, or did not answer in time. Nothing was saved.';
    // Replacing an existing file keeps a checkpoint of its current text, like every other file write.
    await saveFileCheckpoint(target, { note: 'Before replace', ...(conversationId ? { conversationId } : {}) });
  }
  const temp = `${RNFS.CachesDirectoryPath}/office-new-${Date.now()}`;
  const built = `${temp}.zip`;
  try {
    for (const [file, content] of Object.entries(parts)) {
      const absolute = `${temp}/${file}`;
      await RNFS.mkdir(absolute.slice(0, absolute.lastIndexOf('/')));
      await RNFS.writeFile(absolute, content, 'utf8');
    }
    await zip(temp, built);
    await RNFS.mkdir(target.slice(0, target.lastIndexOf('/')));
    await RNFS.unlink(target).catch(() => undefined);
    await RNFS.copyFile(built, target);
    return `Made the ${what}: ${target}.`;
  } finally {
    await RNFS.unlink(temp).catch(() => undefined);
    await RNFS.unlink(built).catch(() => undefined);
  }
}

/** Where to save: the path given (with the right ending added), else the title in the workspace. */
async function targetFor(args: Record<string, unknown>, ext: string): Promise<string> {
  const given = typeof args.path === 'string' && args.path.trim() ? args.path.trim() : `${String(args.title ?? 'Atlantis').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 60) || 'Atlantis'}`;
  return resolvePath(new RegExp(`\\.${ext}$`, 'i').test(given) ? given : `${given}.${ext}`);
}

export async function runOfficeCreateTool(name: string, args: Record<string, unknown>, conversationId?: string): Promise<string> {
  if (name === 'create_spreadsheet') {
    const sheets = readSheets(args);
    if (!sheets.length) return 'Nothing was made. Give at least one row of cells.';
    return save(await targetFor(args, 'xlsx'), xlsxParts(sheets, args.header !== false), { what: 'Excel workbook', conversationId });
  }
  if (name === 'create_presentation') {
    const slides = readSlides(args.slides);
    if (!slides.length) return 'Nothing was made. Give at least one slide with a title or points.';
    const look = PRESENTATION_TEMPLATES.find((t) => t.id === args.style) ?? PRESENTATION_TEMPLATES[0];
    return save(await targetFor(args, 'pptx'), pptxParts(slides, look), { what: `PowerPoint deck of ${slides.length} slide${slides.length === 1 ? '' : 's'}`, conversationId });
  }
  const content = typeof args.content === 'string' ? args.content : '';
  if (!content.trim()) return 'Nothing was made. Give the document text in Markdown.';
  const style = (Object.keys(DOCUMENT_LOOKS) as DocumentStyle[]).includes(args.style as DocumentStyle) ? args.style as DocumentStyle : 'professional';
  return save(await targetFor(args, 'docx'), docxParts(String(args.title ?? ''), content, style), { what: 'Word document', conversationId });
}

export const OFFICE_CREATE_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'create_document', name: 'create_document', displayName: 'Make a Word document', icon: 'file-text',
    description: 'Make a new Word (.docx) file from Markdown: headings (#), paragraphs, bullet and numbered lists, **bold**, *italic* and simple tables. Saved in the workspace unless a path is given. To change an existing Word file, use edit_document instead.',
    parameters: {
      title: { type: 'string', description: 'The document title, also used as the file name when no path is given', required: true },
      content: { type: 'string', description: 'The document text in Markdown', required: true },
      path: { type: 'string', description: 'Where to save, ending in .docx (optional)' },
      style: { type: 'string', description: 'plain, professional (default) or pretty' },
    },
  },
  {
    id: 'create_spreadsheet', name: 'create_spreadsheet', displayName: 'Make an Excel spreadsheet', icon: 'grid',
    description: 'Make a new Excel (.xlsx) file. Give sheets, each with a name and rows of cells; numbers stay numbers and a value starting with = is a formula, for example =SUM(B2:B10). The first row is a bold header that stays in view. Saved in the workspace unless a path is given. To change an existing workbook, use edit_spreadsheet.',
    parameters: {
      title: { type: 'string', description: 'Used as the file name when no path is given', required: true },
      sheets: { type: 'array', description: 'A list of { "name": sheet name, "rows": [[cell, cell], [cell, cell]] }', required: true },
      path: { type: 'string', description: 'Where to save, ending in .xlsx (optional)' },
      header: { type: 'boolean', description: 'False when the first row is data, not headings' },
    },
  },
  {
    id: 'create_presentation', name: 'create_presentation', displayName: 'Make a PowerPoint deck', icon: 'monitor',
    description: `Make a new PowerPoint (.pptx) deck, 16:9. Each slide has a title, an optional subtitle, bullet points and a layout: ${SLIDE_LAYOUTS.map((l) => l.id).join(', ')}. Styles: ${PRESENTATION_TEMPLATES.map((t) => t.id).join(', ')}. At most 40 slides and 10 points a slide. Saved in the workspace unless a path is given. To change an existing deck, use edit_presentation.`,
    parameters: {
      title: { type: 'string', description: 'Used as the file name when no path is given', required: true },
      slides: { type: 'array', description: 'A list of { "layout", "title", "subtitle", "bullets": [text] }', required: true },
      style: { type: 'string', description: 'The look, for example minimal or ocean' },
      path: { type: 'string', description: 'Where to save, ending in .pptx (optional)' },
    },
  },
];
export const OFFICE_CREATE_TOOL_IDS = new Set(OFFICE_CREATE_TOOL_SPECS.map((s) => s.id));

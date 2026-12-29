/**
 * Final book packages: the verified 6 by 9 PDF, a real EPUB 3 zip (mimetype first and uncompressed), a Word DOCX
 * package built from the existing Word parts, and Markdown. Each file goes to a temporary path first, is reopened and
 * compared, and only then moves to the final path. A failed check never leaves a file at the final path.
 */
import { sha256 } from 'js-sha256';
import type { BookBrief, Manuscript } from './manuscript';
import { sanitizeBookText, bytesToBase64, base64ToBytes, bytesHash, finalizeTypesetBook, safeBookName, type BookFileSystem, type FinalizeTypesetResult, type PdfValidationIssue } from './bookTypeset';
import type { PdfFontOverrides } from '../services/pdf/pdfFonts';
import { stripThinkingRemnants } from './bookTextClean';
import { docxParts } from '../services/docxExport';
import type { CriticRunState } from './literaryCritic';
import type { FinalEditorReport, WriterTurnResult } from './bookTurns';
import {
  buildEditorialArtifacts, evaluateEditorialRelease, recordEditorialRelease,
  type EditorialReleaseStatus,
} from './editorialRelease';

// ------------------------------------------------------------------ small store-only ZIP writer and reader
function utf8(text: string): Uint8Array {
  const bytes: number[] = [];
  for (let i = 0; i < text.length; i += 1) {
    let code = text.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) { code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00); i += 1; }
    }
    if (code < 0x80) bytes.push(code);
    else if (code < 0x800) bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    else if (code < 0x10000) bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    else bytes.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 0x3f), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
  }
  return Uint8Array.from(bytes);
}

function utf8Decode(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length;) {
    const b = bytes[i];
    if (b < 0x80) { out += String.fromCharCode(b); i += 1; }
    else if (b < 0xe0) { out += String.fromCharCode(((b & 0x1f) << 6) | (bytes[i + 1] & 0x3f)); i += 2; }
    else if (b < 0xf0) { out += String.fromCharCode(((b & 0x0f) << 12) | ((bytes[i + 1] & 0x3f) << 6) | (bytes[i + 2] & 0x3f)); i += 3; }
    else { const cp = ((b & 0x07) << 18) | ((bytes[i + 1] & 0x3f) << 12) | ((bytes[i + 2] & 0x3f) << 6) | (bytes[i + 3] & 0x3f); out += String.fromCodePoint(cp); i += 4; }
  }
  return out;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function writeU16(view: DataView, offset: number, value: number): void { view.setUint16(offset, value & 0xffff, true); }
function writeU32(view: DataView, offset: number, value: number): void { view.setUint32(offset, value >>> 0, true); }

/** Builds a standard ZIP with stored (uncompressed) entries, in the order given. */
export function buildZip(entries: Array<{ path: string; data: string | Uint8Array }>): Uint8Array {
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = utf8(entry.path);
    const data = typeof entry.data === 'string' ? utf8(entry.data) : entry.data;
    const crc = crc32(data);
    const local = new Uint8Array(30 + name.length);
    const lv = new DataView(local.buffer);
    writeU32(lv, 0, 0x04034b50); writeU16(lv, 4, 20); writeU16(lv, 6, 0); writeU16(lv, 8, 0); writeU16(lv, 10, 0); writeU16(lv, 12, 0);
    writeU32(lv, 14, crc); writeU32(lv, 18, data.length); writeU32(lv, 22, data.length); writeU16(lv, 26, name.length); writeU16(lv, 28, 0);
    local.set(name, 30);
    parts.push(local, data);
    const cd = new Uint8Array(46 + name.length);
    const cv = new DataView(cd.buffer);
    writeU32(cv, 0, 0x02014b50); writeU16(cv, 4, 20); writeU16(cv, 6, 20); writeU16(cv, 8, 0); writeU16(cv, 10, 0); writeU16(cv, 12, 0); writeU16(cv, 14, 0);
    writeU32(cv, 16, crc); writeU32(cv, 20, data.length); writeU32(cv, 24, data.length); writeU16(cv, 28, name.length); writeU16(cv, 30, 0); writeU16(cv, 32, 0);
    writeU16(cv, 34, 0); writeU16(cv, 36, 0); writeU32(cv, 38, 0); writeU32(cv, 42, offset);
    cd.set(name, 46);
    central.push(cd);
    offset += local.length + data.length;
  }
  const centralSize = central.reduce((sum, part) => sum + part.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  writeU32(ev, 0, 0x06054b50); writeU16(ev, 4, 0); writeU16(ev, 6, 0); writeU16(ev, 8, entries.length); writeU16(ev, 10, entries.length);
  writeU32(ev, 12, centralSize); writeU32(ev, 16, offset); writeU16(ev, 20, 0);
  const all = [...parts, ...central, eocd];
  const out = new Uint8Array(all.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of all) { out.set(part, at); at += part.length; }
  return out;
}

/** Reads a ZIP whose entries use the stored method, in order. Also records whether the first entry is mimetype. */
export function readZip(bytes: Uint8Array): { entries: Array<{ path: string; data: Uint8Array; text: string; method: number }>; firstPath: string | null; firstUncompressed: boolean } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const entries: Array<{ path: string; data: Uint8Array; text: string; method: number }> = [];
  let offset = 0;
  let firstPath: string | null = null;
  let firstUncompressed = false;
  while (offset + 30 <= bytes.length) {
    if (view.getUint32(offset, true) !== 0x04034b50) break;
    const flags = view.getUint16(offset + 6, true);
    const method = view.getUint16(offset + 8, true);
    const size = view.getUint32(offset + 18, true);
    const nameLen = view.getUint16(offset + 26, true);
    const extraLen = view.getUint16(offset + 28, true);
    const name = utf8Decode(bytes.subarray(offset + 30, offset + 30 + nameLen));
    const dataStart = offset + 30 + nameLen + extraLen;
    const data = bytes.subarray(dataStart, dataStart + size);
    if (firstPath === null) { firstPath = name; firstUncompressed = name === 'mimetype' && method === 0 && extraLen === 0 && (flags & 8) === 0; }
    entries.push({ path: name, data, text: method === 0 ? utf8Decode(data) : '', method });
    offset = dataStart + size;
  }
  return { entries, firstPath, firstUncompressed };
}

const xmlEscape = (text: string): string => String(text ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const stripXml = (xml: string): string => xml.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/\s+/g, ' ').trim();
const normalize = (text: string): string => String(text ?? '').replace(/\s+/g, ' ').trim();

// ------------------------------------------------------------------ formats
export function bookMarkdown(manuscript: Manuscript): string {
  const title = sanitizeBookText(manuscript.title);
  const chapters = manuscript.chapters.map((chapter) => {
    const heading = sanitizeBookText(chapter.title);
    const paragraphs = chapter.paragraphs.map((p) => stripThinkingRemnants(p).trim()).filter(Boolean).map((p) => sanitizeBookText(p));
    return [`## ${heading}`, '', paragraphs.join('\n\n'), ''];
  });
  return `${[`# ${title}`, '', ...chapters.flat()].join('\n').trim()}\n`;
}

export function buildEpubEntries(manuscript: Manuscript, brief: BookBrief, now = new Date()): Array<{ path: string; data: string }> {
  const cleanTitle = sanitizeBookText(manuscript.title);
  const title = xmlEscape(cleanTitle);
  const modified = now.toISOString().replace(/\.\d+Z$/, 'Z');
  const chapterFiles = manuscript.chapters.map((_, i) => `chapter-${i + 1}.xhtml`);
  const chapterBodies = manuscript.chapters.map((chapter, i) => {
    const paragraphs = chapter.paragraphs.map((p) => {
      const safe = sanitizeBookText(p);
      return /^\s*(?:\*\s*){3,}$/.test(p) ? '<hr class="scene"/>' : `<p>${xmlEscape(safe)}</p>`;
    }).join('\n');
    return [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<!DOCTYPE html>',
      `<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="en" xml:lang="en">`,
      `<head><title>${xmlEscape(sanitizeBookText(chapter.title))}</title><link rel="stylesheet" type="text/css" href="style.css"/></head>`,
      `<body><section epub:type="chapter" id="chapter-${i + 1}"><h1>${xmlEscape(sanitizeBookText(chapter.title))}</h1>\n${paragraphs}\n</section></body></html>`,
    ].join('\n');
  });
  const nav = [
    '<?xml version="1.0" encoding="UTF-8"?>', '<!DOCTYPE html>',
    '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="en" xml:lang="en">',
    `<head><title>Contents</title></head><body><nav epub:type="toc" id="toc"><h1>Contents</h1><ol>`,
    ...manuscript.chapters.map((chapter, i) => `<li><a href="${chapterFiles[i]}">${xmlEscape(sanitizeBookText(chapter.title))}</a></li>`),
    '</ol></nav></body></html>',
  ].join('\n');
  const manifest = [
    '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>',
    '<item id="css" href="style.css" media-type="text/css"/>',
    ...manuscript.chapters.map((_, i) => `<item id="ch${i + 1}" href="${chapterFiles[i]}" media-type="application/xhtml+xml"/>`),
  ].join('\n');
  const spine = manuscript.chapters.map((_, i) => `<itemref idref="ch${i + 1}"/>`).join('\n');
  const metadata = [
    `<dc:identifier id="book-id">urn:atlantis:book:${xmlEscape(manuscript.versionId)}</dc:identifier>`,
    `<dc:title>${title}</dc:title>`, '<dc:language>en</dc:language>',
    ...(brief.author ? [`<dc:creator>${xmlEscape(brief.author)}</dc:creator>`] : []),
    ...(brief.rights ? [`<dc:rights>${xmlEscape(brief.rights)}</dc:rights>`] : []),
    `<meta property="dcterms:modified">${modified}</meta>`,
  ].join('\n');
  const opf = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="book-id" xml:lang="en">',
    `<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">\n${metadata}\n</metadata>`,
    `<manifest>\n${manifest}\n</manifest>`,
    `<spine>\n${spine}\n</spine>`,
    '</package>',
  ].join('\n');
  const container = '<?xml version="1.0" encoding="UTF-8"?>\n<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>';
  const css = 'body{margin:5%;font-family:serif;line-height:1.5}h1{text-align:center;margin:2em 0}hr.scene{width:20%;margin:1.5em auto;border:0;border-top:1px solid #000}p{text-indent:1.2em;margin:0 0 .4em}';
  return [
    { path: 'mimetype', data: 'application/epub+zip' },
    { path: 'META-INF/container.xml', data: container },
    { path: 'OEBPS/content.opf', data: opf },
    { path: 'OEBPS/nav.xhtml', data: nav },
    { path: 'OEBPS/style.css', data: css },
    ...manuscript.chapters.map((_, i) => ({ path: `OEBPS/${chapterFiles[i]}`, data: chapterBodies[i] })),
  ];
}

export interface FormatValidation { ok: boolean; issues: string[]; lastChapterFound: boolean; finalParagraphFound: boolean; entryCount?: number }

export function validateEpub(bytes: Uint8Array, manuscript: Manuscript): FormatValidation {
  const issues: string[] = [];
  const zip = readZip(bytes);
  const byPath = new Map(zip.entries.map((e) => [e.path, e]));
  if (zip.firstPath !== 'mimetype' || !zip.firstUncompressed) issues.push('mimetype is not the first stored entry.');
  if (byPath.get('mimetype')?.text !== 'application/epub+zip') issues.push('The mimetype text is wrong.');
  if (!byPath.has('META-INF/container.xml')) issues.push('The container file is missing.');
  const opf = byPath.get('OEBPS/content.opf')?.text ?? '';
  if (!opf.includes('<dc:title>') || !opf.includes('nav.xhtml')) issues.push('The package document is incomplete.');
  const nav = byPath.get('OEBPS/nav.xhtml')?.text ?? '';
  if (!nav.includes('epub:type="toc"')) issues.push('The navigation document has no table of contents.');
  const lastIndex = manuscript.chapters.length - 1;
  const lastText = byPath.get(`OEBPS/chapter-${lastIndex + 1}.xhtml`)?.text ?? '';
  const lastChapterFound = !!lastText && lastText.includes(xmlEscape(sanitizeBookText(manuscript.chapters[lastIndex].title)));
  const lastPara = sanitizeBookText(manuscript.chapters[lastIndex].paragraphs[manuscript.chapters[lastIndex].paragraphs.length - 1] ?? '');
  const finalParagraphFound = !!lastPara && stripXml(lastText).includes(normalize(lastPara));
  if (!lastChapterFound) issues.push('The final chapter is missing from the EPUB.');
  if (!finalParagraphFound) issues.push('The final paragraph is missing from the EPUB.');
  if (manuscript.chapters.some((_, i) => !byPath.has(`OEBPS/chapter-${i + 1}.xhtml`))) issues.push('A chapter file is missing from the EPUB.');
  return { ok: issues.length === 0, issues, lastChapterFound, finalParagraphFound, entryCount: zip.entries.length };
}

export function buildDocxBytes(manuscript: Manuscript): Uint8Array {
  const parts = docxParts(manuscript.title, bookMarkdown(manuscript), 'plain');
  return buildZip(Object.entries(parts).map(([path, data]) => ({ path, data })));
}

export function validateDocx(bytes: Uint8Array, manuscript: Manuscript): FormatValidation {
  const issues: string[] = [];
  const zip = readZip(bytes);
  const byPath = new Map(zip.entries.map((e) => [e.path, e]));
  if (!byPath.has('[Content_Types].xml')) issues.push('The content types part is missing.');
  if (!byPath.has('_rels/.rels')) issues.push('The package relationships part is missing.');
  const xml = byPath.get('word/document.xml')?.text ?? '';
  const text = stripXml(xml);
  const lastIndex = manuscript.chapters.length - 1;
  const lastChapterFound = text.includes(normalize(sanitizeBookText(manuscript.chapters[lastIndex].title)));
  const lastPara = normalize(sanitizeBookText(manuscript.chapters[lastIndex].paragraphs[manuscript.chapters[lastIndex].paragraphs.length - 1] ?? ''));
  const finalParagraphFound = !!lastPara && text.includes(lastPara);
  if (!lastChapterFound) issues.push('The final chapter heading is missing from the DOCX.');
  if (!finalParagraphFound) issues.push('The final paragraph is missing from the DOCX.');
  return { ok: issues.length === 0, issues, lastChapterFound, finalParagraphFound, entryCount: zip.entries.length };
}

export interface DeliveryRecord {
  format: 'pdf' | 'epub' | 'docx' | 'markdown';
  ok: boolean;
  path?: string;
  verified: boolean;
  bytes: number;
  hash?: string;
  warnings: PdfValidationIssue[];
  reason?: string;
  detail?: Record<string, unknown>;
}

async function deliverBytes(input: {
  format: 'epub' | 'docx' | 'markdown';
  bytes: Uint8Array;
  fileName: string;
  fs: BookFileSystem;
  validate: (bytes: Uint8Array) => FormatValidation & { warnings?: PdfValidationIssue[] };
}): Promise<DeliveryRecord> {
  const { fs, bytes, format, fileName } = input;
  const tempPath = `${fs.tmpDir.replace(/\/+$/, '')}/book-${format}-${Date.now()}.tmp`;
  const finalPath = `${fs.outDir.replace(/\/+$/, '')}/${fileName}`;
  const warnings: PdfValidationIssue[] = [];
  try {
    await fs.mkdir(fs.tmpDir);
    await fs.writeBase64(tempPath, bytesToBase64(bytes));
  } catch (error) {
    return { format, ok: false, verified: false, bytes: bytes.length, warnings, reason: `The temporary ${format} file could not be written: ${(error as Error)?.message || String(error)}` };
  }
  const tempBytes = base64ToBytes(await fs.readBase64(tempPath));
  const tempCheck = input.validate(tempBytes);
  const tempHash = bytesHash(tempBytes);
  if (!tempCheck.ok) {
    await fs.unlink(tempPath).catch(() => undefined);
    return { format, ok: false, verified: false, bytes: tempBytes.length, warnings, reason: `The temporary ${format} file did not validate: ${tempCheck.issues.join(' ')}`, detail: { issues: tempCheck.issues } };
  }
  try {
    await fs.mkdir(fs.outDir);
    if (await fs.exists(finalPath)) await fs.unlink(finalPath);
    await fs.move(tempPath, finalPath);
  } catch (error) {
    return { format, ok: false, verified: false, bytes: bytes.length, warnings, reason: `The ${format} file could not be finalized: ${(error as Error)?.message || String(error)}` };
  }
  const finalBytes = base64ToBytes(await fs.readBase64(finalPath));
  const finalCheck = input.validate(finalBytes);
  const hashMatches = bytesHash(finalBytes) === tempHash;
  if (!finalCheck.ok || !hashMatches) {
    await fs.unlink(finalPath).catch(() => undefined);
    return { format, ok: false, verified: false, bytes: finalBytes.length, warnings, reason: `The reopened ${format} file did not match the validated temporary file.` };
  }
  return { format, ok: true, path: finalPath, verified: true, bytes: finalBytes.length, hash: tempHash, warnings, detail: { ...finalCheck } };
}

export interface FinalBookExports {
  pdf: FinalizeTypesetResult;
  epub: DeliveryRecord;
  docx: DeliveryRecord;
  markdown: DeliveryRecord;
  allOk: boolean;
  /** Editorial evidence status for the real critic, revision, review and finalized PDF chain. */
  editorial: EditorialReleaseStatus;
}

/** Typesets, validates, finalizes and reopens all four final formats. Never hides a failed format. */
export async function exportFinalBookFormats(input: {
  manuscript: Manuscript;
  brief?: BookBrief;
  fs: BookFileSystem;
  now?: Date;
  requireFontEmbedding?: boolean;
  fonts?: PdfFontOverrides;
  /** Project to record the validated PDF and editorial evidence under. */
  projectId?: string;
  critic?: CriticRunState;
  writer?: WriterTurnResult;
  review?: FinalEditorReport;
}): Promise<FinalBookExports> {
  const { manuscript, fs } = input;
  const brief = input.brief ?? { genre: 'fiction' };
  const name = safeBookName(manuscript.title);
  const pdf = await finalizeTypesetBook({ manuscript, brief, fs, now: input.now, requireFontEmbedding: input.requireFontEmbedding, fonts: input.fonts });
  const epubBytes = buildZip(buildEpubEntries(manuscript, brief, input.now ?? new Date()));
  const epub = await deliverBytes({ format: 'epub', bytes: epubBytes, fileName: `${name}-${manuscript.versionId}.epub`, fs, validate: (bytes) => validateEpub(bytes, manuscript) });
  const docxBytes = buildDocxBytes(manuscript);
  const docx = await deliverBytes({ format: 'docx', bytes: docxBytes, fileName: `${name}-${manuscript.versionId}.docx`, fs, validate: (bytes) => validateDocx(bytes, manuscript) });
  const mdText = bookMarkdown(manuscript);
  const mdRecord = await deliverBytes({
    format: 'markdown', bytes: utf8(mdText), fileName: `${name}-${manuscript.versionId}.md`, fs,
    validate: (bytes) => {
      const text = utf8Decode(bytes);
      const issues: string[] = [];
      const lastIndex = manuscript.chapters.length - 1;
      const lastPara = normalize(sanitizeBookText(manuscript.chapters[lastIndex].paragraphs[manuscript.chapters[lastIndex].paragraphs.length - 1] ?? ''));
      const lastChapterFound = text.includes(sanitizeBookText(manuscript.chapters[lastIndex].title));
      const finalParagraphFound = !!lastPara && normalize(text).includes(lastPara);
      if (!lastChapterFound) issues.push('The final chapter heading is missing.');
      if (!finalParagraphFound) issues.push('The final paragraph is missing.');
      return { ok: issues.length === 0, issues, lastChapterFound, finalParagraphFound };
    },
  });
  const evidence = {
    critic: input.critic, writer: input.writer, review: input.review,
    manuscriptVersion: manuscript.versionId, finalize: pdf,
  };
  const editorial = input.projectId
    ? recordEditorialRelease(input.projectId, evidence)
    : evaluateEditorialRelease(buildEditorialArtifacts(evidence));
  return { pdf, epub, docx, markdown: mdRecord, allOk: pdf.ok && epub.ok && docx.ok && mdRecord.ok, editorial };
}

/** Real-device file system backed by react-native-fs. Imported lazily so pure tests do not need native modules. */
export function rnfsBookFileSystem(outDir: string, tmpDir: string): BookFileSystem {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const RNFS = require('@dr.pogodin/react-native-fs').default ?? require('@dr.pogodin/react-native-fs');
  return {
    outDir, tmpDir,
    writeBase64: (path, base64) => RNFS.writeFile(path, base64, 'base64'),
    readBase64: (path) => RNFS.readFile(path, 'base64'),
    move: (from, to) => RNFS.moveFile(from, to),
    exists: (path) => RNFS.exists(path),
    unlink: (path) => RNFS.unlink(path),
    mkdir: (path) => RNFS.mkdir(path).catch(() => undefined),
  };
}

/** Hash helper for callers that want to compare a delivered file with a saved copy. */
export const deliveryHash = (bytes: Uint8Array): string => sha256(Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join(''));

import { replaceControlCharacters, stripControlCharacters } from '../utils/controlCharacters';
/**
 * Saves text as a Word document (.docx): headings, paragraphs, bullet lists, bold, italic, code and simple tables. A .docx is a zip of a
 * few XML files, written here directly (no library), so what goes into the XML is tested without a phone. The zip itself is made by the
 * phone's zip tool, the same one the slide export uses. Anything from a model or a document is XML-escaped.
 */
import RNFS from 'react-native-fs';
import { zip } from 'react-native-zip-archive';

const xml = (text: string): string => stripControlCharacters(text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c as '&']), [9, 10, 13]);

/** How a document looks: the same markdown, set in different type. "plain" is what Atlas always made. */
export type DocumentStyle = 'plain' | 'professional' | 'pretty';
export interface DocumentLook { font?: string; headingColor?: string; titleColor?: string; ruleColor?: string }
export const DOCUMENT_LOOKS: Record<DocumentStyle, DocumentLook> = {
  plain: {},
  professional: { font: 'Calibri', headingColor: '1F3864', titleColor: '1F3864', ruleColor: '1F3864' },
  pretty: { font: 'Georgia', headingColor: '0F766E', titleColor: '134E4A', ruleColor: '34D399' },
};

interface Run { text: string; bold?: boolean; italic?: boolean; code?: boolean; size?: number; font?: string; color?: string }
const run = ({ text, bold, italic, code, size, font, color }: Run): string => {
  const family = code ? 'Courier New' : font;
  const props = `${family ? '<w:rFonts w:ascii="'.concat(String(family), '" w:hAnsi="', String(family), '"/>') : ''}${bold ? '<w:b/>' : ''}${italic ? '<w:i/>' : ''}${color ? '<w:color w:val="'.concat(String(color), '"/>') : ''}${size ? '<w:sz w:val="'.concat(String(size), '"/>') : ''}`;
  return `<w:r>${props ? '<w:rPr>'.concat(String(props), '</w:rPr>') : ''}<w:t xml:space="preserve">${xml(text)}</w:t></w:r>`;
};

/** **bold**, *italic* and `code` inside a line, as runs. */
function inline(text: string, base: Omit<Run, 'text'> = {}): string {
  const out: string[] = [];
  const re = /\*\*([^*]+)\*\*|\*([^*\s][^*]*)\*|`([^`]+)`/g;
  let last = 0; let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(run({ ...base, text: text.slice(last, m.index) }));
    if (m[1] !== undefined) out.push(run({ ...base, text: m[1], bold: true }));
    else if (m[2] !== undefined) out.push(run({ ...base, text: m[2], italic: true }));
    else out.push(run({ ...base, text: m[3], code: true }));
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(run({ ...base, text: text.slice(last) }));
  return out.join('');
}

const para = (runs: string, props = ''): string => `<w:p>${props ? '<w:pPr>'.concat(String(props), '</w:pPr>') : ''}${runs}</w:p>`;
const HEADING_SIZE: Record<number, number> = { 1: 36, 2: 30, 3: 26 };

/** One line of markdown as a Word paragraph, in the look of the document style. */
export function paragraphFor(line: string, style: DocumentStyle = 'plain'): string {
  const look = DOCUMENT_LOOKS[style];
  const body = { font: look.font };
  if (/^\s*-{3,}\s*$/.test(line)) return '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
  const heading = /^(#{1,6})\s+(.*)$/.exec(line);
  if (heading) {
    const level = Math.min(3, heading[1].length);
    return para(inline(heading[2], { ...body, bold: true, size: HEADING_SIZE[level], color: look.headingColor }), '<w:spacing w:before="240" w:after="80"/>');
  }
  const bullet = /^\s*[-*•]\s+(.*)$/.exec(line);
  if (bullet) return para(run({ ...body, text: '• ' }) + inline(bullet[1], body), '<w:ind w:left="540" w:hanging="270"/>');
  const numbered = /^\s*(\d{1,3})[.)]\s+(.*)$/.exec(line);
  if (numbered) return para(run({ ...body, text: `${numbered[1]}. ` }) + inline(numbered[2], body), '<w:ind w:left="540" w:hanging="360"/>');
  if (/^\s*\|.*\|\s*$/.test(line)) {
    const cells = line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
    if (cells.every((c) => /^:?-{2,}:?$/.test(c))) return ''; // the separator row of a table
    return para(cells.map((c, i) => (i ? '<w:r><w:tab/></w:r>' : '') + inline(c)).join(''), '<w:tabs><w:tab w:val="left" w:pos="2400"/><w:tab w:val="left" w:pos="4800"/><w:tab w:val="left" w:pos="7200"/></w:tabs>');
  }
  if (!line.trim()) return para('');
  return para(inline(line.trimEnd(), body), '<w:spacing w:after="120"/>');
}

/** The files of a .docx for a title and some markdown text, by path inside the zip. */
export function docxParts(title: string, markdown: string, style: DocumentStyle = 'plain'): Record<string, string> {
  const look = DOCUMENT_LOOKS[style];
  const rule = look.ruleColor ? `<w:pBdr><w:bottom w:val="single" w:sz="12" w:space="6" w:color="${look.ruleColor}"/></w:pBdr><w:spacing w:after="240"/>` : '';
  const titleBlock = para(run({ text: title || 'Atlantis', bold: true, size: 44, font: look.font, color: look.titleColor }), rule);
  const lines = markdown.split('\n');
  // A leading H1 that repeats the document title would otherwise appear twice.
  const first = lines.findIndex((line) => line.trim() !== '');
  const firstHeading = first >= 0 ? /^#\s+(.+?)\s*#*\s*$/.exec(lines[first].trim()) : null;
  if (firstHeading && firstHeading[1].trim().toLowerCase() === (title || '').trim().toLowerCase()) lines.splice(first, 1);
  const body = [titleBlock, ...lines.map((line) => paragraphFor(line, style))].filter(Boolean).join('');
  return {
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    'word/document.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`,
  };
}

/** A file name safe on every phone. */
export const docxName = (title: string): string => `${replaceControlCharacters(title || 'Atlantis', ' ').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Atlantis'}.docx`;

/** Writes the document into the app's cache and returns its path (share it, then delete it). */
export async function writeDocx(title: string, markdown: string, style: DocumentStyle = 'plain'): Promise<string> {
  const stamp = `${Date.now()}`;
  const temp = `${RNFS.CachesDirectoryPath}/docx-${stamp}`;
  const target = `${RNFS.CachesDirectoryPath}/${docxName(title)}`;
  try {
    for (const [file, content] of Object.entries(docxParts(title, markdown, style))) {
      const absolute = `${temp}/${file}`;
      await RNFS.mkdir(absolute.slice(0, absolute.lastIndexOf('/')));
      await RNFS.writeFile(absolute, content, 'utf8');
    }
    await RNFS.unlink(target).catch(() => undefined);
    await zip(temp, target);
    return target;
  } finally { await RNFS.unlink(temp).catch(() => undefined); }
}

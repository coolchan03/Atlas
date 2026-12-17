/**
 * Opening a file from the device into the library: text, Markdown, CSV, HTML source and code files. The file is read as text,
 * checked against the library's limits and added as a new file, then it opens in the editor that fits it. Nothing is run:
 * HTML is kept as source text, never rendered as a page.
 */
import RNFS from 'react-native-fs';
import { MAX_REVISION_CHARS, cleanLanguage, type ArtifactFormat } from './model';
import { parseCodeInfo } from '../components/codeView/codeInfo';

const TEXT_EXT: Record<string, ArtifactFormat> = { md: 'markdown', markdown: 'markdown', txt: 'text', text: 'text', csv: 'csv', html: 'html', htm: 'html' };
const CODE_EXT = new Set(['ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs', 'py', 'json', 'css', 'sh', 'ps1', 'kt', 'java', 'sql', 'yaml', 'yml', 'rs', 'go', 'cs', 'cpp', 'c', 'h', 'hpp', 'rb', 'php', 'swift', 'xml', 'toml', 'ini', 'bat']);

/** What format a file name opens as, or undefined when it is not a text file the editors handle. */
export function formatForFileName(name: string): { format: ArtifactFormat; language?: string } | undefined {
  const ext = /\.([A-Za-z0-9]{1,8})$/.exec(name.trim())?.[1]?.toLowerCase();
  if (!ext) return undefined;
  if (TEXT_EXT[ext]) return { format: TEXT_EXT[ext] };
  if (CODE_EXT.has(ext)) return { format: 'code', language: cleanLanguage(parseCodeInfo(name).language) };
  return undefined;
}

export const IMPORTABLE_HINT = 'Text, Markdown, CSV, HTML source and code files of up to 160,000 characters.';

/** Reads a picked file. Throws a plain sentence when it cannot be opened here. */
export async function readImportable(path: string, name: string): Promise<{ title: string; format: ArtifactFormat; language?: string; text: string }> {
  const kind = formatForFileName(name);
  if (!kind) throw new Error(`"${name}" is not a file type the editors open. ${IMPORTABLE_HINT}`);
  const stat = await RNFS.stat(path);
  if (Number(stat.size) > MAX_REVISION_CHARS * 4) throw new Error(`"${name}" is too large to edit here. ${IMPORTABLE_HINT}`);
  const text = await RNFS.readFile(path, 'utf8');
  if (text.length > MAX_REVISION_CHARS) throw new Error(`"${name}" is too large to edit here. ${IMPORTABLE_HINT}`);
  if (!text.trim()) throw new Error(`"${name}" is empty.`);
  if (text.includes('\u0000')) throw new Error(`"${name}" is not a text file.`);
  return { title: name.trim().slice(0, 100), ...kind, text };
}

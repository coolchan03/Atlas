/**
 * Saves markdown as a PDF in the app cache and returns its path. Same route as the Word export: the file is written as text,
 * since the PDF writer produces ASCII only. Share it with shareItem.
 */
import RNFS from 'react-native-fs';
import { buildPdf, markdownToBlocks, type PdfLayout } from './pdfWriter';
import { replaceControlCharacters } from '../../utils/controlCharacters';

export const pdfName = (title: string): string =>
  `${replaceControlCharacters(title || 'Atlantis', ' ').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Atlantis'}.pdf`;

/** Writes the PDF and returns the file path. `layout` "slides" makes landscape pages, one per heading. */
export async function writePdf(title: string, markdown: string, layout: PdfLayout = 'document'): Promise<string> {
  if (!markdown.trim()) throw new Error('The PDF needs some content.');
  const target = `${RNFS.CachesDirectoryPath}/${pdfName(title)}`;
  await RNFS.unlink(target).catch(() => undefined);
  await RNFS.writeFile(target, buildPdf(markdownToBlocks(markdown), title, layout), 'utf8');
  return target;
}

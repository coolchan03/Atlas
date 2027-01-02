/**
 * Saves markdown as a PDF in the app cache and returns its path. The file embeds the bundled
 * PT Serif font faces, keeps Unicode text, and is reopened and checked before it replaces an older copy.
 */
import RNFS from 'react-native-fs';
import { buildEmbeddedPdfBytes, markdownToBlocks, type PdfLayout } from './pdfWriter';
import { loadPdfFontSet, type PdfAssetReader, type PdfFontOverrides } from './pdfFonts';
import { validateEmbeddedPdf } from './pdfValidation';
import { replaceControlCharacters } from '../../utils/controlCharacters';

export const pdfName = (title: string): string =>
  `${replaceControlCharacters(title || 'Atlantis', ' ').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Atlantis'}.pdf`;

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') return Buffer.from(bytes).toString('base64');
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
}

export interface WritePdfOptions {
  fonts?: PdfFontOverrides;
  readAsset?: PdfAssetReader;
  /** Where to save the PDF; when omitted it is saved in the app cache with a name made from the title. */
  targetPath?: string;
}

/** Writes the PDF and returns the file path. `layout` "slides" makes landscape pages, one per heading. */
// eslint-disable-next-line max-params -- public export signature used by book, slides, tools and tests.
export async function writePdf(title: string, markdown: string, layout: PdfLayout = 'document', options: WritePdfOptions = {}): Promise<string> {
  if (!markdown.trim()) throw new Error('The PDF needs some content.');
  const blocks = markdownToBlocks(markdown);
  const fonts = await loadPdfFontSet(options.fonts, options.readAsset);
  const built = await buildEmbeddedPdfBytes(blocks, title, layout, fonts);
  const validation = await validateEmbeddedPdf({ bytes: built.bytes, expectedBlocks: built.usedText });
  if (!validation.ok) {
    throw new Error(`The PDF could not be verified: ${validation.issues.map((issue) => issue.message).join(' ')} The manuscript is unchanged.`);
  }
  const target = options.targetPath?.trim() || `${RNFS.CachesDirectoryPath}/${pdfName(title)}`;
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const temp = `${target}.${stamp}.tmp`;
  const backup = `${target}.${stamp}.bak`;
  let backedUp = false;
  try {
    await RNFS.writeFile(temp, bytesToBase64(built.bytes), 'base64');
    const parent = target.slice(0, target.lastIndexOf('/'));
    if (parent) await RNFS.mkdir(parent).catch(() => undefined);
    if (await RNFS.exists(target)) {
      await RNFS.moveFile(target, backup);
      backedUp = true;
    }
    await RNFS.moveFile(temp, target);
  } catch (error) {
    await RNFS.unlink(temp).catch(() => undefined);
    if (backedUp) await RNFS.moveFile(backup, target).catch(() => undefined);
    throw new Error(`The PDF could not be saved: ${(error as Error)?.message || String(error)}. The previous file was kept when possible; the manuscript is unchanged.`);
  }
  if (backedUp) await RNFS.unlink(backup).catch(() => undefined);
  return target;
}

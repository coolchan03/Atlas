/** Scanning pages into a searchable PDF: the vision model reads each photo, the PDF is built from the photos and the (editable) text, and saved where the person chooses. */
import RNFS from 'react-native-fs';
import { askAboutPicture } from '../services/pictureAsk';
import { fromBase64 } from '../atlasVoice/wavTrim';
import { toBase64 } from '../atlasVoice/jingles';
import { safeFileName, saveToPhone } from '../study/exportFiles';
import { buildPdf } from './pdf';

const READ_PROMPT = 'Copy all the text on this page exactly as printed or written, one line per line, in reading order. Do not add, fix, translate or explain anything. If there is no text, reply with nothing.';

export const readPageText = (uri: string, mimeType: string | undefined): Promise<string> => askAboutPicture({ uri, mimeType }, READ_PROMPT, 'Reading a page');

const path = (uri: string): string => uri.replace(/^file:\/\//, '');

export interface MadePdf { saved: string | null; notes: string[] }

/** Builds the PDF from the pages (in order) and lets the person choose where it goes. `saved` is null when they closed the picker. */
export async function makeSearchablePdf(title: string, pages: Array<{ uri: string; text: string }>): Promise<MadePdf> {
  const jpegs = await Promise.all(pages.map(async (p) => ({ jpeg: fromBase64(await RNFS.readFile(path(p.uri), 'base64')), text: p.text })));
  const r = buildPdf(jpegs);
  if ('error' in r) throw new Error(r.error);
  const notes: string[] = [];
  if (r.rotated.length) notes.push(`Page${r.rotated.length === 1 ? '' : 's'} ${r.rotated.join(', ')} may show sideways in some PDF viewers (the photo carries a rotation flag). Take those pages again with the phone held upright.`);
  if (r.skippedCharacters) notes.push(`${r.skippedCharacters} character${r.skippedCharacters === 1 ? '' : 's'} outside the Latin alphabet are in the picture but not in the searchable text.`);
  const saved = await saveToPhone(safeFileName(title || 'Scan', 'pdf'), 'application/pdf', (target) => RNFS.writeFile(target, toBase64(r.pdf), 'base64'));
  return { saved, notes };
}

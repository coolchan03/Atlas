/**
 * Editing a PowerPoint file, first draft. The deck is unpacked, exact text edits are applied to the slides, and the result is packed into a
 * NEW copy beside the original; the original is never touched. Only the words change: layout, pictures, notes and animation are kept.
 */
import RNFS from 'react-native-fs';
import { zip } from 'react-native-zip-archive';
import { safeUnzip } from '../utils/safeExtract';
import { readEdits } from './readEdits';
import { editSlides, type SlideFiles } from './slideXml';
import { reserveEditedCopyPath } from './editedCopyPath';
import { confirmEditedCopy } from './editApproval';

/** Replaces exact text on the slides and saves a copy. Returns what to tell the person. */
export async function editPresentation(path: string, rawEdits: unknown): Promise<string> {
  if (!/\.pptx$/i.test(path)) return 'Only PowerPoint (.pptx) files can be edited here.';
  const edits = readEdits(rawEdits);
  const temp = `${RNFS.CachesDirectoryPath}/pptx-edit-${Date.now()}`;
  const built = `${RNFS.CachesDirectoryPath}/pptx-edit-${Date.now()}.pptx`;
  try {
    await safeUnzip(path, temp);
    const folder = `${temp}/ppt/slides`;
    if (!(await RNFS.exists(folder))) return 'Nothing was changed. This file has no slides.';
    const files: SlideFiles = {};
    for (const f of await RNFS.readDir(folder)) {
      if (/^slide\d+\.xml$/.test(f.name)) files[f.path] = await RNFS.readFile(f.path, 'utf8');
    }
    const result = editSlides(files, edits);
    if (!result.ok) return `Nothing was changed. ${result.reason}`;
    const review = edits.map((edit) => `Replace “${edit.old}” with “${edit.new}”`);
    if (!(await confirmEditedCopy('PowerPoint', path, review))) return 'The edit was declined. No copy was saved.';
    for (const [file, xml] of Object.entries(result.files)) await RNFS.writeFile(file, xml, 'utf8');
    await RNFS.unlink(built).catch(() => undefined);
    await zip(temp, built);
    const output = await reserveEditedCopyPath(path, (candidate) => RNFS.exists(candidate));
    const target = output.path;
    try { await RNFS.copyFile(built, target); } finally { output.release(); }
    return `Changed ${result.changed} piece${result.changed === 1 ? '' : 's'} of slide text and saved a copy: ${target}. The original is unchanged. Layout, pictures and notes are kept.`;
  } finally {
    await RNFS.unlink(temp).catch(() => undefined);
    await RNFS.unlink(built).catch(() => undefined);
  }
}

/**
 * Editing a Word file in place of its XML, so it keeps its look. The .docx is unpacked, the exact text edits are made in the
 * document's runs (and its headers, footers and footnotes), new paragraphs can be added after a given one in the same style, and the
 * result is packed into a NEW copy beside the original. Fonts, pictures, tables, headers and page layout are all kept, because only
 * the words that change are touched. The original is never changed.
 */
import RNFS from 'react-native-fs';
import { zip } from 'react-native-zip-archive';
import { safeUnzip } from '../utils/safeExtract';
import { readEdits } from './readEdits';
import { addParagraphs, editRuns, type XmlFiles } from './runText';
import { reserveEditedCopyPath } from './editedCopyPath';
import { confirmEditedCopy } from './editApproval';
import { atomicCopyFile } from './atomicSave';
import { visibleEditDiff } from './editSummary';

const PARTS = /^(document|header\d*|footer\d*|footnotes|endnotes)\.xml$/;

/** The additions the model gave: paragraphs to add after a paragraph that holds `after`. */
export function readAdds(raw: unknown): Array<{ after: string; text: string }> {
  if (!Array.isArray(raw)) return [];
  return raw.map((a) => ({ after: String((a as { after?: unknown })?.after ?? ''), text: String((a as { text?: unknown })?.text ?? '') }));
}

/** Changes the words of a Word file and saves a copy beside it. Returns what to tell the person. */
export async function editWordDocument(path: string, rawEdits: unknown, rawAdds?: unknown): Promise<string> {
  if (!/\.docx$/i.test(path)) return 'Only Word (.docx) files can be edited here.';
  const edits = readEdits(rawEdits);
  const adds = readAdds(rawAdds);
  if (!edits.length && !adds.length) return 'Nothing was changed. No edits or additions were given.';
  const stamp = Date.now();
  const temp = `${RNFS.CachesDirectoryPath}/docx-edit-${stamp}`;
  const built = `${RNFS.CachesDirectoryPath}/docx-edit-${stamp}.docx`;
  try {
    await safeUnzip(path, temp);
    const folder = `${temp}/word`;
    if (!(await RNFS.exists(`${folder}/document.xml`))) return 'Nothing was changed. This file does not look like a Word document.';
    let files: XmlFiles = {};
    for (const f of await RNFS.readDir(folder)) if (PARTS.test(f.name)) files[f.path] = await RNFS.readFile(f.path, 'utf8');
    if (edits.length) {
      const result = editRuns(files, 'word', edits);
      if (!result.ok) return `Nothing was changed. ${result.reason}`;
      files = result.files;
    }
    if (adds.length) {
      const doc = `${folder}/document.xml`;
      const added = addParagraphs(files[doc], adds);
      if (!added.ok) return `Nothing was changed. ${added.reason}`;
      files = { ...files, [doc]: added.xml };
    }
    const review = [
      ...edits.map((edit) => `Replace “${edit.old}” with “${edit.new}”`),
      ...adds.map((add) => `Add “${add.text}” after “${add.after}”`),
    ];
    if (!(await confirmEditedCopy('Word', path, review))) return 'The edit was declined. No copy was saved.';
    for (const [file, xml] of Object.entries(files)) await RNFS.writeFile(file, xml, 'utf8');
    await RNFS.unlink(built).catch(() => undefined);
    await zip(temp, built);
    const output = await reserveEditedCopyPath(path, (candidate) => RNFS.exists(candidate));
    const target = output.path;
    try { await atomicCopyFile(built, target); } finally { output.release(); }
    const parts = [edits.length && `${edits.length} edit${edits.length === 1 ? '' : 's'}`, adds.length && `${adds.length} new paragraph${adds.length === 1 ? '' : 's'}`].filter(Boolean).join(' and ');
    const diff = visibleEditDiff([
      ...edits.map((edit) => ({ oldText: edit.old, newText: edit.new })),
      ...adds.map((add) => ({ added: add.text })),
    ]);
    return `Made ${parts} and saved a copy: ${target}. The original is unchanged. Fonts, pictures, tables and layout are kept.${diff ? `\n\n${diff}` : ''}`;
  } finally {
    await RNFS.unlink(temp).catch(() => undefined);
    await RNFS.unlink(built).catch(() => undefined);
  }
}

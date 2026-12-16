/**
 * The edit_pdf tool: reads the PDF, runs the steps (pdfEdit.ts), and saves a NEW copy beside the original, ending in "(edited)".
 * Words are found and taken out from the file itself; the phone's PDF reader is only asked when they cannot be, to say why.
 */
import RNFS from 'react-native-fs';
import { NativeModules } from 'react-native';
import type { ToolDefinition } from '../services/tools/types';
import { resolvePath } from '../atlasTools/deviceTools';
import { editPdf, readSteps, type TextBox } from './pdfEdit';
import { reserveEditedCopyPath } from '../documents/editedCopyPath';
import { confirmEditedCopy } from '../documents/editApproval';

const readBase64 = (path: string): Promise<string> => RNFS.readFile(path, 'base64');

export async function runPdfEditTool(args: Record<string, unknown>): Promise<string> {
  const given = typeof args.path === 'string' ? args.path.trim() : '';
  if (!given) throw new Error('Missing required parameter: path');
  const path = await resolvePath(given);
  if (!/\.pdf$/i.test(path)) return 'Only PDF files can be changed with this tool.';
  if (!(await RNFS.exists(path))) return `The PDF was not found: ${path}`;
  const { steps, unknown } = readSteps(args.steps);
  if (unknown.length) return `Nothing was changed. These steps are not known: ${unknown.join(', ')}. Use rotate, remove, move, add_page, add_text, change_text or join.`;
  if (!steps.length) return 'Nothing was changed. No steps were given.';
  const reader = NativeModules.PDFExtractorModule as { findText?: (p: string, i: number, t: string) => Promise<TextBox[]> } | undefined;
  const find = async (page: number, text: string): Promise<TextBox[]> => {
    if (!reader?.findText) return [];
    return reader.findText(path, page, text);
  };
  let result;
  try {
    result = await editPdf(await readBase64(path), steps, { find, readPdf: async (p) => readBase64(await resolvePath(p)) });
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    return /encrypted/i.test(why) ? 'Nothing was changed. This PDF is locked with a password.' : `Nothing was changed. ${why}`;
  }
  const review = steps.map((step) => JSON.stringify(step));
  if (!(await confirmEditedCopy('PDF', path, review))) return 'The edit was declined. No copy was saved.';
  const output = await reserveEditedCopyPath(path, (candidate) => RNFS.exists(candidate));
  const target = output.path;
  try { await RNFS.writeFile(target, result.base64, 'base64'); } finally { output.release(); }
  const note = result.changedWords ? ' The old words were taken out of the file, not covered, and the new ones are written in a standard font, so they can look a little different.' : '';
  return `Saved a copy: ${target}. I ${result.done.join(', ')}. The original is unchanged.${note}`;
}

export const PDF_EDIT_TOOL_SPECS: ToolDefinition[] = [{
  id: 'edit_pdf', name: 'edit_pdf', displayName: 'Change a PDF', icon: 'file-text',
  description: 'Change a PDF and save a new copy beside it; the original is never changed. Steps run in order, page numbers count from 1: '
    + '{"op":"rotate","pages":[2],"degrees":90}, {"op":"remove","pages":[3,4]}, {"op":"move","order":[2,1,3]} (every page once, new order), '
    + '{"op":"add_page","after":2} (blank page), {"op":"add_text","page":1,"text":"...","position":"top|bottom|center|top right","size":12} or with "x" and "y" in points from the top left, '
    + '{"op":"change_text","old":"exact words on the page","new":"replacement","page":1} (takes the old words out of the file and writes the new ones in their place; "new":"" just removes them), '
    + '{"op":"join","file":"other.pdf"} (adds its pages at the end). For form fields use pdf_form_fill instead. Read the PDF first so changed words are exact.',
  parameters: {
    path: { type: 'string', description: 'The PDF, in the workspace or a full path', required: true },
    steps: { type: 'array', description: 'The changes, in order, as described above', required: true },
  },
}];

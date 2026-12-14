/**
 * The edit_pdf tool: reads the PDF, runs the steps (pdfEdit.ts), and saves a NEW copy beside the original, ending in "(edited)".
 * Finding words for a change uses the phone's or the Windows app's PDF reader, which knows where each letter is on the page.
 */
import RNFS from 'react-native-fs';
import { NativeModules } from 'react-native';
import type { ToolDefinition } from '../services/tools/types';
import { resolvePath } from '../atlasTools/deviceTools';
import { editPdf, readSteps, type TextBox } from './pdfEdit';

const readBase64 = (path: string): Promise<string> => RNFS.readFile(path, 'base64');
const dirOf = (p: string): string => p.slice(0, Math.max(0, p.lastIndexOf('/')));
const stemOf = (p: string): string => p.slice(p.lastIndexOf('/') + 1).replace(/\.pdf$/i, '');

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
    if (!reader?.findText) throw new Error('Changing words in a PDF is not available here. Pages and new text still work.');
    return reader.findText(path, page, text);
  };
  let result;
  try {
    result = await editPdf(await readBase64(path), steps, { find, readPdf: async (p) => readBase64(await resolvePath(p)) });
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    return /encrypted/i.test(why) ? 'Nothing was changed. This PDF is locked with a password.' : `Nothing was changed. ${why}`;
  }
  const target = `${dirOf(path)}/${stemOf(path)} (edited).pdf`;
  await RNFS.writeFile(target, result.base64, 'base64');
  const note = result.changedWords ? ' Changed words are written over a white box in a standard font, so they can look a little different, and the old words are still in the file underneath: this does not remove private information.' : '';
  return `Saved a copy: ${target}. I ${result.done.join(', ')}. The original is unchanged.${note}`;
}

export const PDF_EDIT_TOOL_SPECS: ToolDefinition[] = [{
  id: 'edit_pdf', name: 'edit_pdf', displayName: 'Change a PDF', icon: 'file-text',
  description: 'Change a PDF and save a new copy beside it; the original is never changed. Steps run in order, page numbers count from 1: '
    + '{"op":"rotate","pages":[2],"degrees":90}, {"op":"remove","pages":[3,4]}, {"op":"move","order":[2,1,3]} (every page once, new order), '
    + '{"op":"add_page","after":2} (blank page), {"op":"add_text","page":1,"text":"...","position":"top|bottom|center|top right","size":12} or with "x" and "y" in points from the top left, '
    + '{"op":"change_text","old":"exact words on the page","new":"replacement","page":1} (covers the old words with a white box and writes the new ones over them), '
    + '{"op":"join","file":"other.pdf"} (adds its pages at the end). For form fields use pdf_form_fill instead. Read the PDF first so changed words are exact.',
  parameters: {
    path: { type: 'string', description: 'The PDF, in the workspace or a full path', required: true },
    steps: { type: 'array', description: 'The changes, in order, as described above', required: true },
  },
}];

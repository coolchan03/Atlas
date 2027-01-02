/**
 * The chat tool that writes a PDF on request: a resume, a book chapter, a report, a table, or a slide deck ("slides" layout).
 * The model supplies markdown; the file is saved in the app cache and offered to share. Writing a file is a write action, so
 * the person approves each call.
 */
import type { ToolDefinition } from '../tools/types';
import { shareItem } from '../../utils/shareItem';
import { writePdf } from './pdfExport';

export const PDF_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'write_pdf',
    name: 'write_pdf',
    displayName: 'Write a PDF',
    icon: 'file-text',
    description:
      'Create a PDF document the person asked for: a resume, a book chapter, a report, a table, or a slide presentation. Write the content as markdown: "#" for the title, "##" for sections, bullets, pipe tables, and "---" for a page break. Use layout "slides" for a presentation, with each "##" as a slide.',
    parameters: {
      title: { type: 'string', description: 'The document title, also used for the file name', required: true },
      content: { type: 'string', description: 'The full document as markdown', required: true },
      layout: { type: 'string', description: '"document" (portrait pages, the default) or "slides" (landscape, one heading per page)' },
    },
  },
];

/** Writes the PDF at a chosen path (or the app cache), offers a cache copy to share, and returns the path. */
export async function runWritePdfTool(args: Record<string, unknown>, options: { targetPath?: string } = {}): Promise<string> {
  const title = String(args.title ?? '').trim();
  const content = String(args.content ?? '');
  if (!title) throw new Error('Missing required parameter: title');
  if (!content.trim()) throw new Error('Missing required parameter: content');
  const layout = args.layout === 'slides' ? 'slides' : 'document';
  const targetPath = options.targetPath?.trim() || undefined;
  const file = targetPath ? await writePdf(title, content, layout, { targetPath }) : await writePdf(title, content, layout);
  if (targetPath) return `Saved the PDF "${title}" (${layout} layout) at ${file}.`;
  let offered = true;
  try { await shareItem({ title, file }); } catch { offered = false; }
  return `Saved the PDF "${title}" (${layout} layout) at ${file}.${offered ? ' It was offered to share.' : ' Open it from its folder to share it.'}`;
}

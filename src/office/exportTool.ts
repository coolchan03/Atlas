/**
 * Saving an item as a real file: Word (.docx), PowerPoint (.pptx), PDF, HTML, Markdown or CSV. Documents become Word, HTML or Markdown;
 * sheets become CSV; slide decks become PowerPoint or PDF through the exporter the presentation editor already uses. Files for
 * documents and sheets go in the Atlas workspace folder; a deck goes where the presentation exporter puts its files. The person is asked first.
 */
import RNFS from 'react-native-fs';
import { useArtifacts } from '../artifacts/store';
import type { ToolSpec } from '../aitools/types';
import { workspaceDir } from '../atlasTools/deviceTools';
import { writeDocx, docxName } from '../services/docxExport';
import { exportPresentation } from '../services/presentationExport';
import { PRESENTATION_TEMPLATES } from '../services/presentationTemplates';
import { toHtml } from './document';
import { sheetToCsv, type Sheet } from './sheet';
import type { Deck } from './slides';

const fileSafe = (title: string): string => (title.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Atlas');
const FORMATS: Record<string, string[]> = { document: ['docx', 'html', 'md'], sheet: ['csv'], slides: ['pptx', 'pdf'] };

export const EXPORT_TOOLS: ToolSpec[] = [
  { name: 'office_export', description: 'Save a document, sheet or slide deck as a file: Word (docx), HTML or Markdown for a document; CSV for a sheet; PowerPoint (pptx) or PDF for a deck. The person is asked first.', tags: ['export', 'save as', 'word', 'docx', 'powerpoint', 'pptx', 'pdf', 'csv', 'download', 'file', 'share'],
    input: { id: { type: 'string', description: 'The item id', required: true }, format: { type: 'string', description: 'docx, html, md, csv, pptx or pdf (which ones depends on the kind)', required: true, enum: ['docx', 'html', 'md', 'csv', 'pptx', 'pdf'] } },
    output: 'Where the file was saved.', permissions: ['files.write'], confirm: true,
    run: async (a) => {
      const art = useArtifacts.getState().get(String(a.id ?? ''));
      const allowed = art ? FORMATS[art.kind] : undefined;
      if (!art || !allowed) throw new Error(`There is no document, sheet or deck with the id "${String(a.id)}".`);
      if (!allowed.includes(a.format)) throw new Error(`A ${art.kind} can be saved as: ${allowed.join(', ')}.`);
      const title = fileSafe(art.title);
      if (art.kind === 'slides') {
        const deck = JSON.parse(art.data) as Deck;
        const out = await exportPresentation(deck.slides, PRESENTATION_TEMPLATES[0], title, a.format);
        return { saved: out.name, location: out.uri };
      }
      const dir = await workspaceDir();
      const target = `${dir}/${a.format === 'docx' ? docxName(title) : `${title}.${a.format}`}`;
      if (art.kind === 'sheet') await RNFS.writeFile(target, `${sheetToCsv(JSON.parse(art.data) as Sheet)}\n`, 'utf8');
      else {
        const { text } = JSON.parse(art.data) as { text: string };
        if (a.format === 'docx') { const made = await writeDocx(title, text); await RNFS.unlink(target).catch(() => undefined); await RNFS.copyFile(made, target); await RNFS.unlink(made).catch(() => undefined); }
        else await RNFS.writeFile(target, a.format === 'html' ? toHtml(text, art.title) : text, 'utf8');
      }
      return { saved: target.slice(target.lastIndexOf('/') + 1), location: target };
    } },
];

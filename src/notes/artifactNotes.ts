/**
 * The documents, sheets, slides, research reports and knowledge graphs the AI made, as passages for "Ask my notes". Each passage says where it
 * came from ("Document \"Budget plan\""), so an answer can point back to it. Switched-off items and private content are not special-cased:
 * everything here was made on this phone by the person's own request.
 */
import { useArtifacts, type Artifact } from '../artifacts/store';
import type { Graph } from '../graph/graph';
import { sheetToCsv, type Sheet } from '../office/sheet';
import { deckToMarkdown, type Deck } from '../office/slides';
import { buildReport, type Job } from '../research/job';
import { splitIntoParts } from '../workflows/longText';
import type { NotePassage } from './types';

const PIECE = 700;
const MAX_TEXT = 40_000;

function textOf(a: Artifact): string {
  try {
    const d = JSON.parse(a.data);
    switch (a.kind) {
      case 'document': return String(d.text ?? '');
      case 'sheet': return sheetToCsv(d as Sheet);
      case 'slides': return deckToMarkdown(d as Deck);
      case 'report': return Array.isArray(d.questions) ? buildReport(d as Job) : '';
      case 'graph': { const g = d as Graph; const name = (id: string): string => g.nodes.find((n) => n.id === id)?.name ?? id; return g.edges.map((e) => `${name(e.from)} ${e.relation} ${name(e.to)}`).join('. '); }
      default: return '';
    }
  } catch { return ''; }
}

const LABEL: Record<string, string> = { document: 'Document', sheet: 'Sheet', slides: 'Slides', report: 'Research', graph: 'Knowledge graph' };

/** Passages from every saved item that has readable text. */
export function collectArtifactNotes(): NotePassage[] {
  const out: NotePassage[] = [];
  for (const a of useArtifacts.getState().artifacts) {
    const label = LABEL[a.kind];
    const text = label ? textOf(a).slice(0, MAX_TEXT).trim() : '';
    if (!text) continue;
    for (const p of splitIntoParts(text, PIECE)) out.push({ text: p, source: `${label} "${a.title.slice(0, 40)}"`, at: a.updatedAt });
  }
  return out;
}

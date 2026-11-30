/**
 * The AI's office tools: make, read, change and list documents, spreadsheets and slide decks. Each is saved in the common artifact store
 * (so it has versions, favorites and recent items like everything else) and every change is done by code on the part named, not by asking
 * a small model to rewrite the whole file. Four tools cover all three kinds, which keeps the list the model must learn short.
 */
import { useArtifacts, type Artifact } from '../artifacts/store';
import type { Schema, ToolSpec } from '../aitools/types';
import { MAX_DOC_CHARS, appendText, outline, replaceSection, replaceText, toHtml } from './document';
import { computeSheet, setCells, sheetFromCsv, sheetToCsv, type Sheet } from './sheet';
import { addSlide, deckFromMarkdown, deckToMarkdown, editSlide, removeSlide, type Deck } from './slides';

type Kind = 'document' | 'sheet' | 'slides';
const KINDS: Kind[] = ['document', 'sheet', 'slides'];
type Args = Record<string, any>;
type Edited = { data: unknown; note: string } | { error: string };

const parse = <T>(a: Artifact): T => JSON.parse(a.data) as T;
const asError = (r: object): string | null => ('error' in r ? String((r as { error: string }).error) : null);

function find(id: unknown, kind?: Kind): Artifact {
  const a = useArtifacts.getState().get(String(id ?? ''));
  if (!a || !KINDS.includes(a.kind as Kind)) throw new Error(`There is no document, sheet or deck with the id "${String(id)}". Use office_list to see them.`);
  if (kind && a.kind !== kind) throw new Error(`"${a.title}" is a ${a.kind}, not a ${kind}.`);
  return a;
}

const sheetSummary = (sheet: Sheet): unknown => {
  const c = computeSheet(sheet);
  return { rows: c.rows, columns: c.cols, errors: c.errors, values: c.values.slice(0, 60).map((r) => r.map((v) => (v === null ? '' : v))), note: c.rows > 60 ? `Showing 60 of ${c.rows} rows.` : undefined };
};

/** What each kind does for create / read / edit. */
interface Handler {
  create: (a: Args) => { data: unknown } | { error: string };
  read: (art: Artifact, format: string) => unknown;
  edit: (art: Artifact, a: Args) => Edited;
}

const need = (v: unknown, name: string): string => { if (typeof v !== 'string' || !v.trim()) throw new Error(`${name} is required for this operation.`); return v; };

const DOCUMENT: Handler = {
  create: (a) => (String(a.content ?? '').length > MAX_DOC_CHARS ? { error: `A document holds at most ${MAX_DOC_CHARS} characters.` } : { data: { text: String(a.content ?? '') } }),
  read: (art, format) => {
    const { text } = parse<{ text: string }>(art);
    return format === 'html' ? { html: toHtml(text, art.title) } : { headings: outline(text).map((h) => `${'#'.repeat(h.level)} ${h.title}`), characters: text.length, text: text.length > 8000 ? `${text.slice(0, 8000)}\n[cut: ${text.length - 8000} more characters; read a heading's section by editing or ask for html]` : text };
  },
  edit: (art, a) => {
    const { text } = parse<{ text: string }>(art);
    const step = DOC_STEPS[a.operation];
    if (!step) return { error: `For a document the operations are: ${Object.keys(DOC_STEPS).join(', ')}.` };
    const r = step(text, a);
    const err = asError(r);
    if (err) return { error: err };
    const next = (r as { text: string }).text;
    return next.length > MAX_DOC_CHARS ? { error: `That would make the document longer than ${MAX_DOC_CHARS} characters.` } : { data: { text: next }, note: String(a.operation) };
  },
};
const DOC_STEPS: Record<string, (text: string, a: Args) => object> = {
  append: (t, a) => ({ text: appendText(t, need(a.text, 'text')) }),
  replace_section: (t, a) => replaceSection(t, need(a.heading, 'heading'), need(a.text, 'text')),
  replace_text: (t, a) => replaceText(t, need(a.find, 'find'), String(a.replacement ?? '')),
};

const SHEET: Handler = {
  create: (a) => { const r = a.content ? sheetFromCsv(String(a.content)) : { sheet: { cells: {} } }; const e = asError(r); return e ? { error: e } : { data: (r as { sheet: Sheet }).sheet }; },
  read: (art, format) => (format === 'csv' ? { csv: sheetToCsv(parse<Sheet>(art)) } : { ...(sheetSummary(parse<Sheet>(art)) as object), formulas: Object.fromEntries(Object.entries(parse<Sheet>(art).cells).filter(([, v]) => v.trim().startsWith('=')).slice(0, 60)) }),
  edit: (art, a) => {
    if (a.operation !== 'set_cells') return { error: 'For a sheet the operation is set_cells, with cells like {"B2": "=SUM(A1:A9)", "A1": "Total"}.' };
    if (!a.cells || typeof a.cells !== 'object' || Array.isArray(a.cells)) return { error: 'cells must be an object of cell address to value, such as {"A1": "Name", "B2": 12}.' };
    const r = setCells(parse<Sheet>(art), a.cells);
    const err = asError(r);
    return err ? { error: err } : { data: (r as { sheet: Sheet }).sheet, note: 'set cells' };
  },
};

const SLIDES: Handler = {
  create: (a) => ({ data: deckFromMarkdown(String(a.content ?? ''), String(a.title)) }),
  read: (art) => ({ outline: deckToMarkdown(parse<Deck>(art)), slides: parse<Deck>(art).slides.length }),
  edit: (art, a) => {
    const deck = parse<Deck>(art);
    const fields = { layout: a.layout, title: a.slideTitle, subtitle: a.subtitle, bullets: a.bullets };
    const r = a.operation === 'add_slide' ? addSlide(deck, fields, a.position)
      : a.operation === 'edit_slide' ? editSlide(deck, Number(a.position), fields)
        : a.operation === 'remove_slide' ? removeSlide(deck, Number(a.position))
          : { error: 'For a deck the operations are: add_slide, edit_slide, remove_slide.' };
    const err = asError(r);
    return err ? { error: err } : { data: (r as { deck: Deck }).deck, note: String(a.operation) };
  },
};

const HANDLERS: Record<Kind, Handler> = { document: DOCUMENT, sheet: SHEET, slides: SLIDES };
const idArg: Schema = { type: 'string', description: 'The id from office_create or office_list', required: true };

export const OFFICE_TOOLS: ToolSpec[] = [
  { name: 'office_create', description: 'Make and save a document (markdown text), a spreadsheet (CSV; cells starting with = are formulas that are worked out) or a slide deck (a markdown outline: # title, ## per slide, - bullets).', tags: ['document', 'spreadsheet', 'slides', 'presentation', 'report', 'write', 'draft', 'memo', 'letter', 'budget', 'sheet', 'deck', 'create', 'make'],
    input: { kind: { type: 'string', description: 'What to make', required: true, enum: KINDS }, title: { type: 'string', description: 'Its name', required: true, maxLength: 80 }, content: { type: 'string', description: 'Markdown for a document or deck, CSV for a sheet', maxLength: MAX_DOC_CHARS } },
    output: 'The id to use with the other office tools, and a summary.', permissions: ['compute'],
    run: (a) => {
      const kind = a.kind as Kind;
      const made = HANDLERS[kind].create(a);
      if ('error' in made) throw new Error(made.error);
      const art = useArtifacts.getState().create({ kind, title: String(a.title).trim(), data: JSON.stringify(made.data) });
      return { id: art.id, kind, title: art.title, ...(HANDLERS[kind].read(art, 'summary') as object) };
    } },
  { name: 'office_open', description: 'Read a saved document, sheet or deck: headings and text, worked-out cell values and formulas, or the slide outline. format html or csv gives a version to share.', tags: ['read', 'open', 'view', 'show', 'document', 'sheet', 'slides', 'outline', 'export', 'html', 'csv'],
    input: { id: idArg, format: { type: 'string', description: 'summary (default), html (document) or csv (sheet)', enum: ['summary', 'html', 'csv'] } },
    output: 'The content, shaped for its kind.', permissions: ['compute'],
    run: (a) => { const art = find(a.id); useArtifacts.getState().open(art.id); return { title: art.title, kind: art.kind, ...(HANDLERS[art.kind as Kind].read(art, a.format ?? 'summary') as object) }; } },
  { name: 'office_edit', description: 'Change a saved item by operation. Document: append, replace_section (heading + text), replace_text (find + replacement). Sheet: set_cells (cells object, formulas start with =). Deck: add_slide, edit_slide, remove_slide (position from 1; slideTitle, subtitle, bullets, layout). The earlier version is kept.', tags: ['edit', 'change', 'update', 'append', 'replace', 'revise', 'add slide', 'set cell', 'formula', 'document', 'sheet', 'slides'],
    input: { id: idArg, operation: { type: 'string', description: 'What to do', required: true, enum: ['append', 'replace_section', 'replace_text', 'set_cells', 'add_slide', 'edit_slide', 'remove_slide'] }, text: { type: 'string', description: 'Text to add or use as the new section body', maxLength: MAX_DOC_CHARS }, heading: { type: 'string', description: 'The heading of the section (replace_section)' }, find: { type: 'string', description: 'Text to find (replace_text)' }, replacement: { type: 'string', description: 'What to put instead (replace_text)' }, cells: { type: 'object', description: 'Cell address to new value (set_cells)' }, position: { type: 'integer', description: 'Slide number from 1', min: 1, max: 40 }, slideTitle: { type: 'string', description: 'Slide title' }, subtitle: { type: 'string', description: 'Slide subtitle' }, bullets: { type: 'array', description: 'Slide bullets', items: { type: 'string' } }, layout: { type: 'string', description: 'Slide layout', enum: ['title', 'bullets', 'closing', 'section', 'twoColumn', 'quote', 'stat', 'agenda'] } },
    output: 'What changed, or what was wrong.', permissions: ['compute'],
    run: (a) => {
      const art = find(a.id);
      const r = HANDLERS[art.kind as Kind].edit(art, a);
      if ('error' in r) throw new Error(r.error);
      const saved = useArtifacts.getState().update(art.id, { data: JSON.stringify(r.data), note: r.note });
      return { id: art.id, changed: r.note, ...(saved ? (HANDLERS[art.kind as Kind].read(saved, 'summary') as object) : {}) };
    } },
  { name: 'office_list', description: 'List the saved documents, sheets and decks (newest first), optionally only one kind or titles containing some words.', tags: ['list', 'find', 'my documents', 'my files', 'recent', 'saved', 'documents', 'sheets', 'slides'],
    input: { kind: { type: 'string', description: 'Only this kind', enum: KINDS }, text: { type: 'string', description: 'Words in the title' } },
    output: 'Each item: id, kind, title, last changed.', permissions: ['compute'],
    run: (a) => useArtifacts.getState().find({ text: a.text }).filter((x) => KINDS.includes(x.kind as Kind) && (!a.kind || x.kind === a.kind)).slice(0, 30).map((x) => ({ id: x.id, kind: x.kind, title: x.title, changed: new Date(x.updatedAt).toISOString().slice(0, 16) })) },
];

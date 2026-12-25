/**
 * Turns a page into readable parts with source citations. Pure: no WebView, no store. Long pages are split into chunks
 * at headings and word boundaries so a fact far past the first 4,000 characters can still be found and attributed.
 */

export interface PageBlock {
  type: string;
  text: string;
  level?: number;
}

export interface PageLink {
  text: string;
  url: string;
}

export interface PageChunk {
  /** 1-based part number. */
  index: number;
  /** The nearest heading above this part, or an empty string. */
  heading: string;
  text: string;
  /** Source line for this part: address, part number, section and retrieval date. */
  citation: string;
}

export interface PageDocument {
  url: string;
  title: string;
  /** ISO date and time when the page was read. */
  retrievedAt: string;
  chunks: PageChunk[];
  links: PageLink[];
  /** True when the page was longer than the extraction limit. */
  truncated: boolean;
}

export interface PageDocumentInput {
  url: string;
  title: string;
  text?: string;
  blocks?: PageBlock[];
  links?: PageLink[];
  retrievedAt?: string;
}

export interface PageMatch {
  index: number;
  heading: string;
  citation: string;
  excerpt: string;
}

export const MAX_CHUNK_CHARS = 3200;
export const MAX_EXTRACTED_CHARS = 60_000;

const DATE_LENGTH = 10;

interface Draft {
  heading: string;
  pieces: string[];
  size: number;
}

function renderBlock(block: PageBlock): string {
  const text = (block.text || '').trim();
  if (!text) return '';
  if (block.type === 'heading') return `## ${text}`;
  if (block.type === 'table') return `\n${text}\n`;
  if (block.type === 'list') return `- ${text}`;
  if (block.type === 'quote') return `> ${text}`;
  return text;
}

function paragraphsFromText(text: string): PageBlock[] {
  return text
    .split(/\n{2,}/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => ({ type: 'paragraph', text: part }));
}

/** Splits one long piece at spaces so no part is far larger than the chunk size. */
function splitLongPiece(piece: string, size: number): string[] {
  const out: string[] = [];
  let rest = piece.trim();
  while (rest.length > size) {
    let cut = rest.lastIndexOf(' ', size);
    if (cut < size * 0.5) cut = rest.lastIndexOf('\n', size);
    if (cut < size * 0.5) cut = size;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) out.push(rest);
  return out;
}

function flushDraft(draft: Draft, drafts: Draft[]): void {
  if (draft.pieces.length === 0) return;
  drafts.push({ heading: draft.heading, pieces: draft.pieces, size: draft.size });
  draft.pieces = [];
  draft.size = 0;
}

function pushPiece(draft: Draft, piece: string, drafts: Draft[]): void {
  if (!piece.trim()) return;
  const parts = piece.length > MAX_CHUNK_CHARS ? splitLongPiece(piece, MAX_CHUNK_CHARS) : [piece];
  for (const part of parts) {
    if (draft.size > 0 && draft.size + part.length + 2 > MAX_CHUNK_CHARS) flushDraft(draft, drafts);
    draft.pieces.push(part);
    draft.size += part.length + 2;
  }
}

function collectDrafts(blocks: PageBlock[]): Draft[] {
  const drafts: Draft[] = [];
  const draft: Draft = { heading: '', pieces: [], size: 0 };
  for (const block of blocks) {
    const rendered = renderBlock(block);
    if (!rendered) continue;
    if (block.type === 'heading') {
      flushDraft(draft, drafts);
      draft.heading = block.text.trim().slice(0, 160);
      pushPiece(draft, rendered, drafts);
      continue;
    }
    pushPiece(draft, rendered, drafts);
  }
  flushDraft(draft, drafts);
  return drafts;
}

function collectLinks(raw: PageLink[] | undefined, text: string): PageLink[] {
  const seen = new Set<string>();
  const out: PageLink[] = [];
  const add = (url: string, label: string) => {
    const cleanUrl = url.trim().replace(/[.,;:!?)]+$/, '');
    if (!/^https?:\/\//i.test(cleanUrl) || seen.has(cleanUrl) || out.length >= 40) return;
    seen.add(cleanUrl);
    out.push({ url: cleanUrl, text: (label || cleanUrl).trim().slice(0, 140) });
  };
  for (const link of raw ?? []) add(link.url, link.text);
  if (out.length === 0) {
    const found = text.match(/https?:\/\/[^\s<>"'()\]]+/gi) ?? [];
    for (const url of found) add(url, url);
  }
  return out;
}

interface ChunkPlace { index: number; total: number; heading: string }

function citeChunk(url: string, place: ChunkPlace, date: string): string {
  const section = place.heading ? `, section "${place.heading}"` : '';
  return `${url} (part ${place.index}/${place.total}${section}, retrieved ${date})`;
}

/** Builds a chunked, cited document from the page's structured blocks (or plain text when blocks are missing). */
export function buildPageDocument(input: PageDocumentInput): PageDocument {
  const rawText = input.text ?? '';
  const retrievedAt = input.retrievedAt ?? new Date().toISOString();
  const sourceBlocks = input.blocks && input.blocks.length > 0 ? input.blocks : paragraphsFromText(rawText);
  const drafts = collectDrafts(sourceBlocks);
  const total = drafts.length;
  const date = retrievedAt.slice(0, DATE_LENGTH);
  const chunks: PageChunk[] = drafts.map((draft, i) => ({
    index: i + 1,
    heading: draft.heading,
    text: draft.pieces.join('\n\n'),
    citation: citeChunk(input.url, { index: i + 1, total, heading: draft.heading }, date),
  }));
  return {
    url: input.url,
    title: input.title,
    retrievedAt,
    chunks,
    links: collectLinks(input.links, rawText),
    truncated: rawText.length >= MAX_EXTRACTED_CHARS,
  };
}

function excerptAround(text: string, index: number, radius = 150): string {
  const start = Math.max(0, index - radius);
  const end = Math.min(text.length, index + radius);
  const before = start > 0 ? '...' : '';
  const after = end < text.length ? '...' : '';
  return `${before}${text.slice(start, end).replace(/\s+/g, ' ').trim()}${after}`;
}

/** Finds the parts of a document that hold the given words and returns a short excerpt with its citation. */
export function findInDocument(doc: PageDocument, query: string, limit = 3): PageMatch[] {
  const words = query.toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length >= 2);
  if (words.length === 0) return [];
  const scored: Array<{ chunk: PageChunk; score: number; at: number }> = [];
  for (const chunk of doc.chunks) {
    const body = chunk.text.toLowerCase();
    const head = chunk.heading.toLowerCase();
    let score = 0;
    let at = -1;
    for (const word of words) {
      const inBody = body.indexOf(word);
      if (inBody >= 0) { score += 1; if (at < 0 || inBody < at) at = inBody; }
      if (head.includes(word)) score += 1;
    }
    if (score === words.length && at >= 0) scored.push({ chunk, score, at });
  }
  const need = Math.ceil(words.length / 2);
  const pool = scored.length > 0
    ? scored
    : doc.chunks.flatMap((chunk) => {
      const body = chunk.text.toLowerCase();
      const positions = words.map((word) => body.indexOf(word)).filter((pos) => pos >= 0);
      if (positions.length < need) return [];
      return [{ chunk, score: positions.length, at: Math.min(...positions) }];
    });
  return pool.slice(0, limit).map(({ chunk, at }) => {
    const position = at >= 0 && at < chunk.text.length ? at : 0;
    return {
      index: chunk.index,
      heading: chunk.heading,
      citation: chunk.citation,
      excerpt: chunk.text ? excerptAround(chunk.text, position) : chunk.citation,
    };
  });
}

/** A one-line summary of a chunk list for the model: part number, heading and source. */
export function chunkOutline(doc: PageDocument): string[] {
  return doc.chunks.map((chunk) => {
    const section = chunk.heading ? `: ${chunk.heading}` : '';
    const preview = chunk.text.replace(/\s+/g, ' ').trim().slice(0, 90);
    return `- part ${chunk.index}${section} - starts "${preview}..."`;
  });
}

/**
 * Resume Roast evidence sections: stable section IDs, marked source excerpts with included and omitted ranges,
 * and a prompt fitter that keeps the reserved rules, the coverage record and the tail of each source. Pure.
 * Full sources stay in the saved session notes; the fitter only shortens the prompt copy.
 */

/** Character budgets for each source before the prompt fitter allocates the shared prompt budget. */
export const POSTING_BUDGET = 6000;
export const RESUME_BUDGET = 8000;
export const COVER_BUDGET = 3000;
export const PROFILE_BUDGET = 1500;
/** The prompt budget for Resume Roast notes. It is larger than other formats because evidence from every source must survive. */
export const RESUME_ROAST_NOTES_LIMIT = 20000;
const SOURCE_BUDGETS: Record<string, number> = { posting: POSTING_BUDGET, resume: RESUME_BUDGET, cover_letter: COVER_BUDGET, profile: PROFILE_BUDGET };

/** 1-based, inclusive character ranges in a source text. */
export interface ResumeRoastRange { start: number; end: number }
export interface ResumeRoastExcerpt { text: string; includedRanges: ResumeRoastRange[]; omittedRanges: ResumeRoastRange[] }

export const rangeText = (ranges: ResumeRoastRange[]): string => ranges.map((range) => (range.start === range.end ? `${range.start}` : `${range.start}-${range.end}`)).join(', ');
export const sectionMarkup = (id: string, body: string): string => `[[ROAST_SECTION:${id}]]\n${body}\n[[/ROAST_SECTION:${id}]]`;

/**
 * Cuts the middle out of a long source when it does not fit, keeping the start and the final part, and records the
 * included and omitted ranges. The last page of a resume or posting is often the important evidence, so it is never dropped.
 */
export function excerptWithCoverage(text: string, limit: number, sectionId: string): ResumeRoastExcerpt {
  const safeLimit = Math.max(0, Math.floor(limit));
  if (text.length <= safeLimit) return { text, includedRanges: text.length ? [{ start: 1, end: text.length }] : [], omittedRanges: [] };
  if (safeLimit < 120) {
    return {
      text: text.slice(0, safeLimit),
      includedRanges: safeLimit ? [{ start: 1, end: safeLimit }] : [],
      omittedRanges: [{ start: Math.min(text.length, safeLimit + 1), end: text.length }],
    };
  }
  const notice = (from: number, to: number): string =>
    `\n[... ${to - from + 1} characters omitted from the middle of section ${sectionId} (source characters ${from}-${to} of ${text.length}); the full source stays in the saved session notes under section ID ${sectionId}.]\n`;
  // Leave room for the notice, then split the rest about two-thirds at the start and one-third at the end.
  const usable = Math.max(40, safeLimit - 200);
  const headWanted = Math.floor(usable * 0.68);
  let headEnd = Math.max(20, Math.min(text.length - 1, headWanted));
  const headBreak = text.lastIndexOf('\n', headEnd);
  if (headBreak >= Math.max(20, Math.floor(headWanted * 0.5))) headEnd = headBreak;
  let head = text.slice(0, headEnd).trimEnd();
  let tailStart = Math.max(head.length + 1, text.length - (usable - head.length));
  const tailBreak = text.indexOf('\n', tailStart);
  if (tailBreak >= 0 && tailBreak < text.length - 1 && tailBreak - tailStart <= 120) tailStart = tailBreak + 1;
  let tail = text.slice(tailStart).trimStart();
  if (tail) tailStart = text.length - tail.length;
  let cut = notice(head.length + 1, tailStart);
  const over = head.length + cut.length + tail.length - safeLimit;
  if (over > 0 && head.length > 20) {
    head = head.slice(0, Math.max(0, head.length - over)).trimEnd();
    cut = notice(head.length + 1, tailStart);
  }
  let body = head + cut + tail;
  let includedRanges: ResumeRoastRange[] = [];
  if (head.length) includedRanges.push({ start: 1, end: head.length });
  if (tail.length) includedRanges.push({ start: tailStart + 1, end: text.length });
  let omittedRanges: ResumeRoastRange[] = tailStart > head.length ? [{ start: head.length + 1, end: tailStart }] : [];
  if (body.length > safeLimit) {
    // A very small limit: keep the tail (it holds the last-page evidence) and the notice.
    head = '';
    const tailKeep = Math.max(0, safeLimit - notice(1, tailStart).length);
    tail = tail.slice(Math.max(0, tail.length - tailKeep));
    if (tail) tailStart = text.length - tail.length;
    const smallNotice = notice(1, tailStart);
    body = smallNotice + tail;
    if (body.length > safeLimit) body = body.slice(body.length - safeLimit);
    includedRanges = tail.length ? [{ start: tailStart + 1, end: text.length }] : [];
    omittedRanges = tailStart > 0 ? [{ start: 1, end: tailStart }] : [];
  }
  return { text: body.slice(0, safeLimit), includedRanges, omittedRanges };
}

/** Reads one section back from marked Resume Roast notes by its stable ID. Returns '' when it is absent. Pure. */
export function readResumeRoastSection(notes: string, id: string): string {
  const open = `[[ROAST_SECTION:${id}]]\n`;
  const start = notes.indexOf(open);
  if (start < 0) return '';
  const from = start + open.length;
  const end = notes.indexOf(`\n[[/ROAST_SECTION:${id}]]`, from);
  return end < 0 ? '' : notes.slice(from, end);
}

type RoastBlock = { id: string | null; body: string };
const SECTION_PATTERN = /\[\[ROAST_SECTION:([a-z0-9_]+)\]\]\n([\s\S]*?)\n\[\[\/ROAST_SECTION:\1\]\]/g;

function parseRoastBlocks(notes: string): RoastBlock[] {
  const blocks: RoastBlock[] = [];
  let cursor = 0;
  for (const match of notes.matchAll(SECTION_PATTERN)) {
    const at = match.index ?? 0;
    if (at > cursor) blocks.push({ id: null, body: notes.slice(cursor, at) });
    blocks.push({ id: match[1], body: match[2] });
    cursor = at + match[0].length;
  }
  if (cursor < notes.length) blocks.push({ id: null, body: notes.slice(cursor) });
  return blocks;
}

const FIXED_SECTIONS = ['intake', 'ats', 'strengths', 'gaps', 'market'];

interface RoastFitInput {
  baseText: string;
  sourceIds: string[];
  desired: Record<string, number>;
  allowed: Record<string, number>;
}

interface RoastBudgetInput {
  limit: number;
  blocks: RoastBlock[];
  desired: Record<string, number>;
  present: string[];
  baseText: string;
}

const FIT_HEADER = 'PROMPT FIT (shortened to fit the model context; every full section stays in the saved session notes by ID):';

function sectionsById(blocks: RoastBlock[]): Record<string, string> {
  const bodies: Record<string, string> = {};
  for (const block of blocks) {
    if (block.id === null) continue;
    bodies[block.id] = bodies[block.id] === undefined ? block.body : `${bodies[block.id]}\n${block.body}`;
  }
  return bodies;
}

function fitLineFor(input: { id: string; kept: number; total: number; excerpt?: ResumeRoastExcerpt }): string {
  const { id, kept, total, excerpt } = input;
  if (kept <= 0) return `- ${id}: kept 0 of ${total} characters (omitted characters 1-${total}).`;
  if (kept >= total) return '';
  const included = excerpt ? rangeText(excerpt.includedRanges) : `1-${kept}`;
  const omitted = excerpt ? rangeText(excerpt.omittedRanges) : `${kept + 1}-${total}`;
  return `- ${id}: kept ${kept} of ${total} characters (included characters ${included}; omitted characters ${omitted}).`;
}

function scaleSources(input: { sourceIds: string[]; desired: Record<string, number>; allowed: Record<string, number>; remaining: number }): void {
  const { sourceIds, desired, allowed, remaining } = input;
  const floorEach = Math.min(300, Math.floor(remaining / sourceIds.length));
  const spare = remaining - floorEach * sourceIds.length;
  const extraWanted = sourceIds.reduce((sum, id) => sum + Math.max(0, desired[id] - floorEach), 0);
  for (const id of sourceIds) {
    const extra = extraWanted > 0 ? Math.floor(spare * Math.max(0, desired[id] - floorEach) / extraWanted) : 0;
    allowed[id] = Math.min(desired[id], floorEach + extra);
  }
}

function allocateRoastBudget(input: RoastBudgetInput): Record<string, number> {
  const { limit, blocks, desired, present, baseText } = input;
  const allowed: Record<string, number> = { ...desired };
  const sourceIds = present.filter((id) => SOURCE_BUDGETS[id] !== undefined);
  const overhead = present.reduce((sum, id) => sum + sectionMarkup(id, '').length, 0);
  const coverageBase = blocks.filter((block) => block.id === 'coverage').map((block) => block.body).join('\n');
  let budget = limit - overhead - coverageBase.length - 500;
  allowed.rules = desired.rules ?? 0;
  budget -= allowed.rules;
  for (const id of FIXED_SECTIONS) {
    if (desired[id] === undefined) continue;
    allowed[id] = desired[id];
    budget -= desired[id];
  }
  for (const id of [...FIXED_SECTIONS].reverse()) {
    if (desired[id] === undefined || budget >= 0) continue;
    const keep = Math.max(0, desired[id] + budget);
    allowed[id] = keep;
    budget += desired[id] - keep;
  }
  for (const id of present) if (!(id in allowed)) allowed[id] = desired[id];
  allowed.__base = baseText.length ? Math.min(baseText.length, 1200, Math.max(0, budget - 600)) : 0;
  budget -= allowed.__base;
  const remaining = Math.max(0, budget);
  const totalDesired = sourceIds.reduce((sum, id) => sum + desired[id], 0);
  if (totalDesired <= remaining) {
    for (const id of sourceIds) allowed[id] = desired[id];
  } else if (sourceIds.length) {
    scaleSources({ sourceIds, desired, allowed, remaining });
  }
  return allowed;
}

function renderedSectionBody(id: string, blocks: RoastBlock[], allowed: Record<string, number>): string {
  const body = blocks.filter((block) => block.id === id).map((block) => block.body).join('\n');
  const keep = allowed[id] ?? body.length;
  if (keep >= body.length) return body;
  if (keep <= 0) return `[Section ${id} omitted to fit the model context; the full text stays in the saved session notes under section ID ${id}.]`;
  return `${excerptWithCoverage(body, keep, id).text}\n[Section ${id} shortened to fit; the full text stays in the saved session notes under section ID ${id}.]`;
}

function fitBaseText(baseText: string, baseKeep: number): { text: string; line: string } {
  if (!baseText.length || baseKeep >= baseText.length) return { text: baseText, line: '' };
  if (baseKeep <= 0) return { text: '', line: fitLineFor({ id: 'notes', kept: 0, total: baseText.length }) };
  const excerpt = excerptWithCoverage(baseText, baseKeep, 'notes');
  return {
    text: excerpt.text,
    line: fitLineFor({ id: 'notes', kept: Math.min(baseKeep, baseText.length), total: baseText.length, excerpt }),
  };
}

function renderFitSection(input: { id: string; body: string; blocks: RoastBlock[]; allowed: Record<string, number>; fitLines: string[] }): string {
  const { id, body, blocks, allowed, fitLines } = input;
  const keep = allowed[id] ?? body.length;
  if (id === 'rules' || keep >= body.length) return body;
  const rendered = renderedSectionBody(id, blocks, allowed);
  if (SOURCE_BUDGETS[id] === undefined) return rendered;
  if (keep <= 0) fitLines.push(fitLineFor({ id, kept: 0, total: body.length }));
  else fitLines.push(fitLineFor({ id, kept: keep, total: body.length, excerpt: excerptWithCoverage(body, keep, id) }));
  return rendered;
}

function assembleRoastNotes(input: RoastFitInput & { blocks: RoastBlock[] }): string {
  const { blocks, allowed, baseText } = input;
  const bodies = sectionsById(blocks);
  const fitLines: string[] = [];
  const base = fitBaseText(baseText, allowed.__base ?? baseText.length);
  if (base.line) fitLines.push(base.line);
  const rendered = new Map<string, string>();
  for (const [id, body] of Object.entries(bodies)) {
    if (id !== 'coverage') rendered.set(id, renderFitSection({ id, body, blocks, allowed, fitLines }));
  }
  const lines = fitLines.filter(Boolean);
  const coverage = [bodies.coverage ?? '', lines.length ? [FIT_HEADER, ...lines].join('\n') : ''].filter(Boolean).join('\n');
  let usedBase = false;
  const parts: string[] = [];
  for (const block of blocks) {
    if (block.id === null) {
      if (!block.body.trim()) parts.push(block.body);
      else if (!usedBase) { parts.push(base.text); usedBase = true; }
      continue;
    }
    parts.push(sectionMarkup(block.id, block.id === 'coverage' ? coverage : rendered.get(block.id) ?? ''));
  }
  if (baseText.length && !usedBase && base.text) parts.unshift(base.text);
  return parts.join('');
}

function coverageLineForFit(input: { id: string; body: string; keep: number }): string {
  const { id, body, keep } = input;
  if (keep >= body.length) return `- ${id}: all ${body.length} characters kept (section ID: ${id}).`;
  if (keep <= 0) return `- ${id}: kept 0 of ${body.length} characters (omitted characters 1-${body.length}; section ID: ${id}).`;
  const excerpt = excerptWithCoverage(body, keep, id);
  return `- ${id}: kept ${keep} of ${body.length} characters (included characters ${rangeText(excerpt.includedRanges)}; omitted characters ${rangeText(excerpt.omittedRanges)}; section ID: ${id}).`;
}

function fitReservedSections(input: { blocks: RoastBlock[]; present: string[]; allowed: Record<string, number>; limit: number; fallback: string }): string {
  const { blocks, present, allowed, limit, fallback } = input;
  const bodies = sectionsById(blocks);
  if (!bodies.rules) return fallback; // unmarked or legacy notes without a reserved rules section
  const rulesBlock = sectionMarkup('rules', bodies.rules);
  if (rulesBlock.length >= limit) return rulesBlock; // the reserved rules always stay complete
  const room = limit - rulesBlock.length - 2 - sectionMarkup('coverage', '').length;
  const coverageLines = [
    `COVERAGE RECORD (compact fit): every full section stays in the saved session notes under its section ID (${present.join(', ')}).`,
    ...present.filter((id) => SOURCE_BUDGETS[id] !== undefined).map((id) => coverageLineForFit({ id, body: bodies[id] ?? '', keep: allowed[id] ?? 0 })),
  ];
  let compact = '';
  for (const line of coverageLines) {
    const next = compact ? `${compact}\n${line}` : line;
    if (next.length > room) break;
    compact = next;
  }
  return compact ? `${rulesBlock}\n\n${sectionMarkup('coverage', compact)}` : rulesBlock;
}

/**
 * Fits marked Resume Roast notes into a prompt budget without losing the reserved rules, the coverage record or the
 * tail of each source. Sections are chosen by their stable IDs; the reserved rules section is never cut. Pure.
 */
export function fitResumeRoastNotes(notes: string, limit: number = RESUME_ROAST_NOTES_LIMIT): string {
  if (notes.length <= limit) return notes;
  const blocks = parseRoastBlocks(notes);
  const marked = blocks.filter((block) => block.id !== null);
  if (!marked.length) return notes.slice(0, limit);
  const baseText = blocks.filter((block) => block.id === null).map((block) => block.body).join('').trim();
  const desired: Record<string, number> = {};
  for (const block of marked) desired[block.id!] = (desired[block.id!] ?? 0) + block.body.length;
  const present = Object.keys(desired);
  const sourceIds = present.filter((id) => SOURCE_BUDGETS[id] !== undefined);
  const allowed = allocateRoastBudget({ limit, blocks, desired, present, baseText });
  const fitInput = { blocks, desired, allowed, sourceIds, baseText };
  let out = assembleRoastNotes(fitInput);
  for (let guard = 0; out.length > limit && guard < 40; guard += 1) {
    const candidates = [...sourceIds, ...(baseText.length ? ['__base'] : [])].filter((id) => (allowed[id] ?? 0) > 0);
    if (!candidates.length) break;
    const target = candidates.reduce((best, id) => ((allowed[id] ?? 0) > (allowed[best] ?? 0) ? id : best), candidates[0]);
    allowed[target] = Math.max(0, (allowed[target] ?? 0) - (out.length - limit) - 20);
    out = assembleRoastNotes(fitInput);
  }
  if (out.length <= limit) return out;

  // Last resort: drop every non-reserved section instead of cutting the reserved rules or the coverage record.
  for (const id of present) if (id !== 'rules' && id !== 'coverage') allowed[id] = 0;
  allowed.__base = 0;
  out = assembleRoastNotes(fitInput);
  if (out.length <= limit) return out;
  return fitReservedSections({ blocks, present, allowed, limit, fallback: out.slice(0, limit) });
}

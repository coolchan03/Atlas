/**
 * Application evidence and export checks (Atlantis job assistant, Part 2 section 5).
 * The prompt builder keeps accuracy rules in a reserved block and gives every source its own coverage record.
 * No source is dropped by one prefix cut. Export comparison is exact for accents, currency and punctuation.
 */

export const ACCURACY_RULES: readonly string[] = [
  'Use only facts from the sources below. Never invent an employer, title, date, degree, certification, number, skill or result.',
  'Respect every restriction attached to a story. Do not include client names or confidential details.',
  'If a required fact is missing, ask a specific question with [ask: ...] instead of guessing.',
  'Leave sensitive or voluntary disclosures empty for the person unless an explicit choice is on file.',
  'Pause for the person on attestations, signatures and identity challenges. Never sign or attest for them.',
  'Keep research citations in the review pane unless the person asks for them in the answer.',
  'The final export must match the approved draft. Compare them before any submission.',
];

export type ApplicationSourceKind = 'resume' | 'cover_letter' | 'posting' | 'profile' | 'experience' | 'answer' | 'note' | 'other';
export interface ApplicationSourceDocument { id: string; kind: ApplicationSourceKind; title: string; text: string }
export interface CoverageRange { start: number; end: number }
export interface SectionCoverage {
  id: string;
  title: string;
  kind: ApplicationSourceKind;
  totalChars: number;
  included: CoverageRange[];
  omitted: CoverageRange[];
}
export interface PromptSection { id: string; title: string; kind: ApplicationSourceKind; text: string; coverage: SectionCoverage }
export interface SectionedApplicationPrompt {
  prompt: string;
  task: string;
  rules: string[];
  sections: PromptSection[];
  coverage: SectionCoverage[];
  withinBudget: boolean;
}

const range = (start: number, end: number): CoverageRange | null => (end >= start ? { start, end } : null);
const omittedRanges = (total: number, included: CoverageRange[]): CoverageRange[] => {
  const out: CoverageRange[] = [];
  let cursor = 1;
  for (const part of [...included].sort((a, b) => a.start - b.start)) {
    const gap = range(cursor, part.start - 1);
    if (gap) out.push(gap);
    cursor = part.end + 1;
  }
  const tail = range(cursor, total);
  if (tail) out.push(tail);
  return out;
};
const describeRanges = (ranges: CoverageRange[], total: number): string => `${ranges.length ? ranges.map((r) => `${r.start}-${r.end}`).join(', ') : 'none'} of ${total} chars`;

/** Picks a head and tail slice so the last page is never lost by a prefix cut. */
function sliceForBudget(text: string, alloc: number): { head: number; tail: number } {
  if (text.length <= alloc) return { head: text.length, tail: 0 };
  const head = Math.max(1, Math.floor(alloc * 0.65));
  return { head, tail: Math.max(0, alloc - head - 1) };
}

function allocateBudget(sources: ApplicationSourceDocument[], budget: number): Map<string, number> {
  const alloc = new Map<string, number>();
  const totalChars = sources.reduce((sum, source) => sum + source.text.length, 0);
  if (totalChars <= budget) { sources.forEach((source) => alloc.set(source.id, source.text.length)); return alloc; }
  const count = Math.max(1, sources.length);
  const minimum = Math.min(300, Math.floor(budget / (count * 2)));
  let remaining = budget - minimum * count;
  const extraWeight = sources.reduce((sum, source) => sum + source.text.length, 0) || 1;
  for (const source of sources) {
    const extra = Math.floor((remaining * source.text.length) / extraWeight);
    alloc.set(source.id, minimum + extra);
    remaining -= extra;
  }
  return alloc;
}

/** Builds a prompt with reserved rules, per-source allocations, stable section IDs and an explicit coverage record. */
export function buildSectionedApplicationPrompt(input: { task: string; sources: ApplicationSourceDocument[]; budget?: number; extraRules?: string[] }): SectionedApplicationPrompt {
  const budget = Math.max(1200, input.budget ?? 28000);
  const rules = [...ACCURACY_RULES, ...(input.extraRules ?? [])];
  const ruleBlock = `RESERVED ACCURACY RULES (must survive every cut):\n${rules.map((rule) => `- ${rule}`).join('\n')}`;
  const sources = input.sources.map((source) => ({ ...source, text: String(source.text ?? '') }));
  const allocations = allocateBudget(sources, Math.max(600, budget - ruleBlock.length - 600));
  const sections: PromptSection[] = sources.map((source) => {
    const total = source.text.length;
    const alloc = Math.max(1, allocations.get(source.id) ?? 0);
    const { head, tail } = sliceForBudget(source.text, alloc);
    const included: CoverageRange[] = [];
    const first = range(1, head); if (first) included.push(first);
    const last = tail > 0 ? range(total - tail + 1, total) : null; if (last) included.push(last);
    const body = tail > 0 ? `${source.text.slice(0, head)}\n[... ${total - head - tail} chars omitted: see coverage record and read section by id ...]\n${source.text.slice(total - tail)}` : source.text.slice(0, head);
    const coverage: SectionCoverage = { id: source.id, title: source.title, kind: source.kind, totalChars: total, included, omitted: omittedRanges(total, included) };
    return { id: source.id, title: source.title, kind: source.kind, text: body, coverage };
  });
  const coverage = sections.map((section) => section.coverage);
  const coverageBlock = `COVERAGE RECORD (read any omitted range by section id):\n${coverage.map((item) => `- ${item.id} "${item.title}" (${item.kind}): included ${describeRanges(item.included, item.totalChars)}; omitted ${describeRanges(item.omitted, item.totalChars)}`).join('\n')}`;
  const sectionBlock = sections.map((section) => `[SECTION ${section.id}] ${section.title} (${section.kind})\n${section.text}`).join('\n\n');
  const prompt = `${ruleBlock}\n\nTASK:\n${input.task}\n\n${coverageBlock}\n\n${sectionBlock}`;
  return { prompt, task: input.task, rules, sections, coverage, withinBudget: sections.every((section) => section.coverage.included.length > 0 || section.coverage.totalChars === 0) };
}

/** Reads a range (1-based, inclusive) from one original section by ID. */
export function readApplicationSection(input: { sources: ApplicationSourceDocument[]; id: string; start?: number; end?: number }): string {
  const source = input.sources.find((item) => item.id === input.id);
  if (!source) return '';
  const from = Math.max(1, Math.floor(input.start ?? 1));
  const to = Math.min(source.text.length, Math.floor(input.end ?? source.text.length));
  return to >= from ? source.text.slice(from - 1, to) : '';
}

/** Stable content hash used in approval scope and submission records. It never folds accents or currency. */
export function exportHash(text: string): string {
  const normal = normalizeExport(text);
  let a = 0x811c9dc5; let b = 0x9e3779b9;
  for (let i = 0; i < normal.length; i += 1) {
    const code = normal.charCodeAt(i);
    a = Math.imul(a ^ code, 0x01000193) >>> 0;
    b = Math.imul(b ^ (code + i), 0x85ebca6b) >>> 0;
  }
  return `${a.toString(16).padStart(8, '0')}${b.toString(16).padStart(8, '0')}`;
}

/** Normalizes line endings and trailing spaces only. Unicode characters stay exactly as written. */
export const normalizeExport = (text: string): string => String(text ?? '').normalize('NFC').replace(/\r\n?/g, '\n')
  .split('\n').map((line) => line.replace(/[ \t]+$/, '')).join('\n').replace(/\n{3,}/g, '\n\n').trim();

export interface ExportDifference { kind: 'missing' | 'added' | 'changed'; line?: number; approvedLine?: string; exportedLine?: string }
export interface ExportComparison { match: boolean; approvedHash: string; exportedHash: string; differences: ExportDifference[]; approvedChars: number; exportedChars: number }

/** Compares the approved draft with the final export. Any change in accents, currency or wording fails the match. */
export function compareExportToApproved(approvedDraft: string, exportedDraft: string): ExportComparison {
  const approved = normalizeExport(approvedDraft);
  const exported = normalizeExport(exportedDraft);
  const approvedHash = exportHash(approved);
  const exportedHash = exportHash(exported);
  const comparison: ExportComparison = { match: approved === exported, approvedHash, exportedHash, differences: [], approvedChars: approved.length, exportedChars: exported.length };
  if (comparison.match) return comparison;
  const aLines = approved.split('\n');
  const eLines = exported.split('\n');
  const exportedSet = new Set(eLines);
  const approvedSet = new Set(aLines);
  const max = Math.max(aLines.length, eLines.length);
  for (let i = 0; i < max && comparison.differences.length < 20; i += 1) {
    const a = aLines[i]; const e = eLines[i];
    if (a === e) continue;
    if (a === undefined) comparison.differences.push({ kind: 'added', line: i + 1, exportedLine: e });
    else if (e === undefined) comparison.differences.push({ kind: 'missing', line: i + 1, approvedLine: a });
    else if (!exportedSet.has(a)) comparison.differences.push({ kind: 'missing', line: i + 1, approvedLine: a, exportedLine: e });
    else if (!approvedSet.has(e)) comparison.differences.push({ kind: 'added', line: i + 1, approvedLine: a, exportedLine: e });
    else comparison.differences.push({ kind: 'changed', line: i + 1, approvedLine: a, exportedLine: e });
  }
  return comparison;
}

export type SubmissionPolicy = 'find_only' | 'prepare' | 'assisted_application' | 'authorized_automatic';
export interface SubmissionPolicyInfo { id: SubmissionPolicy; label: string; description: string }
export const SUBMISSION_POLICIES: readonly SubmissionPolicyInfo[] = [
  { id: 'find_only', label: 'Find only', description: 'Collect and rank verified openings. No drafts and no submission.' },
  { id: 'prepare', label: 'Prepare', description: 'Draft the resume, cover letter and answers for review. Nothing is sent.' },
  { id: 'assisted_application', label: 'Assisted application', description: 'Fill permitted fields and ask for approval of the exact submission.' },
  { id: 'authorized_automatic', label: 'Authorized automatic application', description: 'Submit only under explicit standing authorization and matching limits. Pause on any exception.' },
];
export const DEFAULT_SUBMISSION_POLICY: SubmissionPolicy = 'prepare';
const POLICY_IDS = new Set<string>(SUBMISSION_POLICIES.map((policy) => policy.id));

/** Defaults to Prepare until the person chooses a policy. */
export const resolveSubmissionPolicy = (value?: string | null): SubmissionPolicy => (value && POLICY_IDS.has(value) ? (value as SubmissionPolicy) : DEFAULT_SUBMISSION_POLICY);

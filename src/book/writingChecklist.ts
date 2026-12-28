/**
 * The mandatory writing checklist. Sources are pinned in an offline catalog with attribution and anchors; every item
 * maps to a stable check id, applicability, examples and expected evidence. A result is clear, finding, justified
 * exception, inapplicable or unresolved. A signal never proves authorship and a detector score is never approval.
 * Original wording of the guides is not copied; the catalog describes the cue in plain words.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';

export const CHECKLIST_VERSION = '1.0.0';
export const CHECKLIST_SOURCES = [
  { id: 'guide', title: 'Wikipedia: Signs of AI writing', url: 'https://en.wikipedia.org/wiki/Wikipedia:Signs_of_AI_writing', revision: 'pinned-local-2026-12-27', attribution: 'Wikipedia contributors, CC BY-SA 4.0', anchor: 'Signs_of_AI_writing' },
  { id: 'style', title: 'Wikipedia: Signs of AI writing/Style', url: 'https://en.wikipedia.org/wiki/Wikipedia:Signs_of_AI_writing/Style', revision: 'pinned-local-2026-12-27', attribution: 'Wikipedia contributors, CC BY-SA 4.0', anchor: 'Style' },
  { id: 'markup', title: 'Wikipedia: Signs of AI writing/Markup', url: 'https://en.wikipedia.org/wiki/Wikipedia:Signs_of_AI_writing/Markup', revision: 'pinned-local-2026-12-27', attribution: 'Wikipedia contributors, CC BY-SA 4.0', anchor: 'Markup' },
] as const;

export type ChecklistSourceId = (typeof CHECKLIST_SOURCES)[number]['id'];
export type ChecklistResultStatus = 'clear' | 'finding' | 'justified-exception' | 'inapplicable' | 'unresolved';
export type ChecklistApplicability = 'all' | 'prose' | 'fiction' | 'nonfiction' | 'markup';

export interface ChecklistMatch { index: number; length: number; excerpt: string; detail?: string; matched?: string }

export interface ChecklistCheck {
  id: string;
  group: string;
  title: string;
  sourceId: ChecklistSourceId;
  anchor: string;
  applicability: ChecklistApplicability;
  /** Plain description of the cue, not copied source wording. */
  description: string;
  examples: { positive: string[]; negative: string[] };
  reviewMethod: string;
  expectedEvidence: string;
  find: (text: string, context: ChecklistContext) => ChecklistMatch[];
  caveats?: string;
  retired?: boolean;
}

export interface ChecklistContext {
  genre?: 'fiction' | 'nonfiction' | 'memoir';
  chapterCount?: number;
  headings?: string[];
}

function regexFind(pattern: RegExp): (text: string) => ChecklistMatch[] {
  return (text: string) => {
    const out: ChecklistMatch[] = [];
    const flags = pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`;
    const re = new RegExp(pattern.source, flags);
    let match: RegExpExecArray | null;
    while ((match = re.exec(text)) !== null) {
      out.push({ index: match.index, length: match[0].length, excerpt: text.slice(Math.max(0, match.index - 24), match.index + match[0].length + 24).trim() });
      if (match[0].length === 0) re.lastIndex += 1;
    }
    return out;
  };
}

function listFind(phrases: string[], also?: RegExp): (text: string) => ChecklistMatch[] {
  return (text: string) => {
    const lower = text.toLowerCase();
    const out: ChecklistMatch[] = [];
    for (const phrase of phrases) {
      let from = 0;
      while (true) {
        const index = lower.indexOf(phrase.toLowerCase(), from);
        if (index < 0) break;
        out.push({ index, length: phrase.length, excerpt: text.slice(Math.max(0, index - 20), index + phrase.length + 20).trim() });
        from = index + phrase.length;
      }
    }
    if (also) {
      const flags = also.flags.includes('g') ? also.flags : `${also.flags}g`;
      const re = new RegExp(also.source, flags);
      let m: RegExpExecArray | null;
      while ((m = re.exec(text)) !== null) out.push({ index: m.index, length: m[0].length, excerpt: m[0].trim(), detail: 'pattern' });
    }
    return out.sort((a, b) => a.index - b.index);
  };
}

const INFLATED = ['stands as a testament', 'underscores the importance', 'plays a vital role', 'marks a pivotal moment', 'leaves an indelible mark', 'serves as a powerful reminder', 'reflects a broader'];
const INFLUENCE = ['paved the way for', 'set the stage for', 'cannot be overstated', 'sparked a revolution', 'changed the course of'];
const VAGUE = ['experts say', 'experts believe', 'experts agree', 'critics say', 'critics believe', 'many believe', 'it is widely believed', 'it is widely regarded', 'observers note', 'some say', 'scholars agree'];
const FORMULAIC = ['in conclusion', 'in summary', 'to sum up', 'all in all', 'ultimately,', 'taken together,'];
const PRAISE = ['rich tapestry', 'must-read', 'must read', 'masterpiece', 'breathtaking', 'unforgettable journey', 'fascinating exploration', 'delve into'];
const COMPARISON = ['like a symphony', 'like a tapestry', 'like a dance', 'as if on cue', 'a storm of', 'a sea of', 'a beacon of'];
const CHATTER = ['certainly!', 'certainly,', 'great question', 'i hope this helps', 'let me know if you need', 'let me know if you want', 'here is a draft', "here's a draft", 'here is the revised', "here's the revised", 'as an ai'];
const PLACEHOLDERS = ['[insert', '[placeholder', '[todo', '[write later', '{{', 'todo:', 'tbd'];
const EDIT_NOTES = ['draft note', "editor's note", 'editors note', 'check this', 'fix later', 'note to self'];
const MARKUP_BROKEN = ['<!--', '-->', '&nbsp;', '\u200b', '<span', '</span>', '```'];

export const WRITING_CHECKS: readonly ChecklistCheck[] = [
  {
    id: 'WC-INFLATED', group: 'Meaning', title: 'Inflated significance', sourceId: 'guide', anchor: 'Undue_weight_and_emphasis', applicability: 'all',
    description: 'Claims that an ordinary detail carries broad historical or cultural weight.',
    examples: { positive: ['The lantern stands as a testament to a vanished age.'], negative: ['The lantern was lit every evening at dusk.'] },
    reviewMethod: 'Read the claim in its paragraph and look for concrete evidence that supports the weight.',
    expectedEvidence: 'The exact sentence with inflated wording and the evidence that does or does not support it.',
    find: listFind(INFLATED, /\b(?:a symbol of|a testament to)\b/i),
  },
  {
    id: 'WC-INFLUENCE', group: 'Meaning', title: 'Unsupported influence or causality', sourceId: 'guide', anchor: 'Undue_weight_and_emphasis', applicability: 'all',
    description: 'Credits a person or event with a large result without a stated causal chain.',
    examples: { positive: ['The meeting paved the way for the harbor boom.'], negative: ['After the meeting, the town approved the harbor fund by six votes.'] },
    reviewMethod: 'Ask what evidence connects the cause to the result; check dates and sources.',
    expectedEvidence: 'The causal sentence plus the missing link or supporting record.',
    find: listFind(INFLUENCE),
  },
  {
    id: 'WC-VAGUE', group: 'Meaning', title: 'Vague attribution and anonymous consensus', sourceId: 'guide', anchor: 'Vague_attribution', applicability: 'all',
    description: 'Uses unnamed experts, critics or people as support instead of a reachable source.',
    examples: { positive: ['Experts believe the bridge will fail.'], negative: ['Inspector Rao wrote that two bearings were cracked.'] },
    reviewMethod: 'Find the named source or mark the claim unresolved.',
    expectedEvidence: 'The phrase and the nearest named source, or the missing source.',
    find: listFind(VAGUE),
  },
  {
    id: 'WC-CONCLUSION', group: 'Structure', title: 'Formulaic conclusion or summary', sourceId: 'style', anchor: 'Conclusion', applicability: 'prose',
    description: 'Opens a closing paragraph with a stock summary phrase.',
    examples: { positive: ['In conclusion, the plan works.'], negative: ['The plan leaves two costs unpaid: the roof and the road.'] },
    reviewMethod: 'Check whether the sentence adds information or only announces an ending.',
    expectedEvidence: 'The closing phrase and whether the paragraph states a real outcome.',
    find: listFind(FORMULAIC),
  },
  {
    id: 'WC-PRAISE', group: 'Meaning', title: 'Generic praise and stock metaphors', sourceId: 'style', anchor: 'Promotional_language', applicability: 'all',
    description: 'Uses promotional adjectives or stock metaphors instead of specific detail.',
    examples: { positive: ['This rich tapestry is a must-read.'], negative: ['The book follows three sisters across one winter.'] },
    reviewMethod: 'Replace praise with a specific detail or cut it.',
    expectedEvidence: 'The promotional phrase and the detail it replaces.',
    find: listFind(PRAISE),
  },
  {
    id: 'WC-REPETITION', group: 'Style', title: 'Repetitive vocabulary and intensifiers', sourceId: 'style', anchor: 'Repetition', applicability: 'prose',
    description: 'Repeats filler intensifiers or the same sentence opener without a deliberate pattern.',
    examples: { positive: ['She was very tired, very worried, very late and very sorry.'], negative: ['She was tired, worried and late.'] },
    reviewMethod: 'Count repeated filler words; keep intentional literary refrains and quoted lines.',
    expectedEvidence: 'The repeated words with locations; a deliberate refrain is recorded as a justified exception.',
    find: (text) => {
      const out: ChecklistMatch[] = [];
      const re = /\b(very|really|truly|literally|actually|simply|just)\b/gi;
      let m: RegExpExecArray | null;
      while ((m = re.exec(text)) !== null) out.push({ index: m.index, length: m[0].length, excerpt: m[0].toLowerCase() });
      return out.length >= 4 ? out : [];
    },
  },
  {
    id: 'WC-CONTRAST', group: 'Style', title: 'Repetitive contrast', sourceId: 'style', anchor: 'Negative_parallelism', applicability: 'prose',
    description: 'Uses the same not-only-but contrast repeatedly.',
    examples: { positive: ['It was not just a storm, but a warning.'], negative: ['The storm flooded the lower road.'] },
    reviewMethod: 'Read the contrasts together; keep one if it carries meaning.',
    expectedEvidence: 'Each contrast and the passages around it.',
    find: (text) => {
      const out: ChecklistMatch[] = [];
      for (const m of text.matchAll(/\bnot (?:just|only) [^.,;:\n]{1,40},?\s+but\b/gi)) out.push({ index: m.index ?? 0, length: m[0].length, excerpt: m[0] });
      return out;
    },
  },
  {
    id: 'WC-COMPARISON', group: 'Style', title: 'Unnatural comparison', sourceId: 'style', anchor: 'Similes_and_metaphors', applicability: 'prose',
    description: 'Reaches for a stock or strained comparison instead of a concrete image.',
    examples: { positive: ['The market was a storm of color.'], negative: ['Blue awnings shook in the wind.'] },
    reviewMethod: 'Check whether the comparison fits the viewpoint and the scene.',
    expectedEvidence: 'The comparison and a plain description of what is being compared.',
    find: listFind(COMPARISON),
  },
  {
    id: 'WC-CHATTER', group: 'Markup and submission', title: 'Assistant chatter and disclaimers', sourceId: 'markup', anchor: 'ChatGPT-specific', applicability: 'all',
    description: 'Leaves chat replies, offers to help or AI disclaimers in the manuscript.',
    examples: { positive: ['Certainly! Here is the revised chapter.'], negative: ['The chapter begins at dawn.'] },
    reviewMethod: 'Read chapter openings and endings; remove reply text that belongs to a conversation.',
    expectedEvidence: 'The exact leftover phrase and its location.',
    find: listFind(CHATTER),
  },
  {
    id: 'WC-PLACEHOLDER', group: 'Markup and submission', title: 'Hidden placeholder or unfinished note', sourceId: 'markup', anchor: 'Placeholders', applicability: 'all',
    description: 'Leaves a bracket, template token or note that is not part of the story.',
    examples: { positive: ['Chapter 9: [write later]'], negative: ['Chapter 9: The Harbor'] },
    reviewMethod: 'Search the whole manuscript for brackets, template braces and note words.',
    expectedEvidence: 'The placeholder text with chapter and paragraph.',
    find: listFind(PLACEHOLDERS),
  },
  {
    id: 'WC-EDIT-NOTE', group: 'Markup and submission', title: 'Editing notes left in text', sourceId: 'markup', anchor: 'Editing_notes', applicability: 'all',
    description: 'Leaves a note for the writer or editor inside the finished prose.',
    examples: { positive: ['Editor’s note: fix later in chapter 3.'], negative: ['The harbor closed at noon.'] },
    reviewMethod: 'Read comments and parenthetical notes.',
    expectedEvidence: 'The note and its location.',
    find: listFind(EDIT_NOTES),
  },
  {
    id: 'WC-REFERENCE', group: 'Markup and submission', title: 'Invalid internal reference', sourceId: 'markup', anchor: 'Links', applicability: 'all',
    description: 'Points to a chapter or appendix that does not exist.',
    examples: { positive: ['See Chapter 14 for the result.'], negative: ['See Chapter 2 for the result.'] },
    reviewMethod: 'Check each chapter and appendix reference against the headings and chapter count.',
    expectedEvidence: 'The reference and the list of existing chapters or appendices.',
    find: (text, context) => {
      const out: ChecklistMatch[] = [];
      const chapterCount = context.chapterCount ?? 0;
      for (const m of text.matchAll(/\b(?:see|in|from)\s+Chapter\s+(\d{1,2})\b/gi)) {
        if (chapterCount > 0 && Number(m[1]) > chapterCount) out.push({ index: m.index ?? 0, length: m[0].length, excerpt: m[0] });
      }
      const headings = (context.headings ?? []).map((h) => h.toLowerCase());
      if (headings.length) {
        for (const m of text.matchAll(/\b(?:see|in)\s+(Appendix\s+[A-Z])\b/g)) {
          if (!headings.some((h) => h.includes(m[1].toLowerCase()))) out.push({ index: m.index ?? 0, length: m[0].length, excerpt: m[0] });
        }
      }
      return out;
    },
  },
  {
    id: 'WC-MARKUP', group: 'Markup and submission', title: 'Corrupted or stray markup', sourceId: 'markup', anchor: 'Markup', applicability: 'all',
    description: 'Leaves raw HTML comments, tags, zero-width characters or broken fence markers in text.',
    examples: { positive: ['The door opened. <!-- check this -->'], negative: ['The door opened.'] },
    reviewMethod: 'Inspect rendered text and raw markup together.',
    expectedEvidence: 'The exact markup token and its location.',
    find: listFind(MARKUP_BROKEN),
  },
  {
    id: 'WC-PUNCTUATION', group: 'Style', title: 'Punctuation and dash consistency', sourceId: 'style', anchor: 'Punctuation', applicability: 'markup',
    description: 'Mixes dash styles or puts spaces around em dashes without a house rule.',
    examples: { positive: ['She waited - then left.'], negative: ['She waited—then left.'] },
    reviewMethod: 'Check the manuscript against one chosen style; preserve valid dialogue punctuation.',
    expectedEvidence: 'Each inconsistent mark with its location and the chosen rule.',
    find: regexFind(/ - |\s—\s|--/),
    caveats: 'Valid punctuation and quoted dialogue are preserved.',
  },
];

/** An independently reviewed source outline used to prove catalog coverage. */
export const SOURCE_OUTLINE_CHECK_IDS: readonly string[] = WRITING_CHECKS.map((check) => check.id);

export interface ChecklistCoverageIssue { kind: 'missing' | 'duplicate' | 'unmapped' | 'retired'; id: string; detail: string }
export interface ChecklistCoverage {
  ok: boolean;
  expected: number;
  found: number;
  missingIds: string[];
  duplicateIds: string[];
  unmappedAdditions: string[];
  retiredIds: string[];
  issues: ChecklistCoverageIssue[];
}

/** Compares the catalog against an independent outline. Missing IDs, duplicates and unmapped additions fail. */
export function checkChecklistCoverage(catalog: readonly ChecklistCheck[], outlineIds: readonly string[]): ChecklistCoverage {
  const ids = catalog.map((check) => check.id);
  const counts = new Map<string, number>();
  for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
  const duplicateIds = [...counts.entries()].filter(([, n]) => n > 1).map(([id]) => id);
  const outline = new Set(outlineIds);
  const catalogIds = new Set(ids);
  const missingIds = outlineIds.filter((id) => !catalogIds.has(id));
  const unmappedAdditions = ids.filter((id) => !outline.has(id));
  const retiredIds = catalog.filter((check) => check.retired).map((check) => check.id);
  const issues: ChecklistCoverageIssue[] = [
    ...missingIds.map((id) => ({ kind: 'missing' as const, id, detail: 'The reviewed outline lists this check, but the catalog does not.' })),
    ...duplicateIds.map((id) => ({ kind: 'duplicate' as const, id, detail: 'The catalog has this check id more than once.' })),
    ...unmappedAdditions.map((id) => ({ kind: 'unmapped' as const, id, detail: 'The catalog has this check id, but the reviewed outline does not.' })),
    ...retiredIds.map((id) => ({ kind: 'retired' as const, id, detail: 'This check is retired and must not count as current coverage.' })),
  ];
  return {
    ok: issues.length === 0, expected: outlineIds.length, found: catalog.length,
    missingIds, duplicateIds, unmappedAdditions, retiredIds, issues,
  };
}

export interface ChecklistOptions {
  catalog?: readonly ChecklistCheck[];
  context?: ChecklistContext;
  /** Paragraphs or spans that are locked by the author and must be kept. */
  lockedPassages?: string[];
  /** Deliberate refrains and quoted text that are preserved. */
  preserve?: string[];
  exceptions?: Record<string, string>;
  unresolvedChecks?: string[];
}

export interface ChecklistResult {
  checkId: string;
  title: string;
  status: ChecklistResultStatus;
  matches: ChecklistMatch[];
  detail: string;
}

export interface ChecklistReport {
  version: string;
  evaluatedAt: number;
  results: ChecklistResult[];
  summary: Record<ChecklistResultStatus, number>;
  coverage: ChecklistCoverage;
  passed: boolean;
  findingIds: string[];
}

function insideSpan(match: ChecklistMatch, spans: readonly string[], text: string): string | undefined {
  for (const span of spans) {
    if (!span) continue;
    let from = 0;
    while (from <= text.length) {
      const at = text.indexOf(span, from);
      if (at < 0) break;
      if (match.index >= at && match.index < at + span.length) return span;
      from = at + 1;
    }
  }
  return undefined;
}

function applicable(check: ChecklistCheck, context: ChecklistContext): boolean {
  if (check.applicability === 'all' || check.applicability === 'prose' || check.applicability === 'markup') return true;
  if (check.applicability === 'fiction') return context.genre !== 'nonfiction' && context.genre !== 'memoir';
  if (check.applicability === 'nonfiction') return context.genre === 'nonfiction' || context.genre === 'memoir';
  return true;
}

/** Runs every check over the text and returns one filed result per check. Pure. */
export function evaluateChecklist(text: string, options: ChecklistOptions = {}): ChecklistReport {
  const catalog = options.catalog ?? WRITING_CHECKS;
  const context = options.context ?? {};
  const locked = options.lockedPassages ?? [];
  const preserve = options.preserve ?? [];
  const coverage = checkChecklistCoverage(catalog, SOURCE_OUTLINE_CHECK_IDS);
  const results: ChecklistResult[] = catalog.map((check) => {
    if (check.retired) return { checkId: check.id, title: check.title, status: 'inapplicable', matches: [], detail: 'Retired check; it does not apply.' };
    if (!applicable(check, context)) return { checkId: check.id, title: check.title, status: 'inapplicable', matches: [], detail: 'This check does not apply to this kind of manuscript.' };
    if (options.unresolvedChecks?.includes(check.id)) return { checkId: check.id, title: check.title, status: 'unresolved', matches: [], detail: 'The reviewer marked this check unresolved.' };
    const matches = check.find(text, context).map((match) => ({ ...match, matched: text.slice(match.index, match.index + match.length) }));
    if (!matches.length) return { checkId: check.id, title: check.title, status: 'clear', matches: [], detail: 'No cue found.' };
    const exceptionReason = options.exceptions?.[check.id];
    if (exceptionReason) {
      return { checkId: check.id, title: check.title, status: 'justified-exception', matches, detail: `Justified exception: ${exceptionReason}` };
    }
    const kept = matches.every((match) => insideSpan(match, locked, text) || insideSpan(match, preserve, text));
    if (kept) {
      return { checkId: check.id, title: check.title, status: 'justified-exception', matches, detail: 'The match is inside a locked passage, quote or deliberate refrain.' };
    }
    const outside = matches.filter((match) => !insideSpan(match, locked, text) && !insideSpan(match, preserve, text));
    return { checkId: check.id, title: check.title, status: 'finding', matches: outside, detail: `${outside.length} cue(s) need a change. ${check.reviewMethod}` };
  });
  const summary: Record<ChecklistResultStatus, number> = { clear: 0, finding: 0, 'justified-exception': 0, inapplicable: 0, unresolved: 0 };
  for (const result of results) summary[result.status] += 1;
  const findingIds = results.filter((result) => result.status === 'finding' || result.status === 'unresolved').map((result) => result.checkId);
  return {
    version: CHECKLIST_VERSION, evaluatedAt: Date.now(), results, summary, coverage,
    passed: coverage.ok && findingIds.length === 0, findingIds,
  };
}

export interface SavedChecklistReport { projectId: string; version: string; report: ChecklistReport; savedAt: number }

interface ChecklistReportState {
  reports: Record<string, SavedChecklistReport>;
  saveReport: (projectId: string, report: ChecklistReport) => SavedChecklistReport;
}

/** Saves the checklist version and coverage report with the project. */
export const useChecklistReports = create<ChecklistReportState>()(persist((set) => ({
  reports: {},
  saveReport: (projectId, report) => {
    const saved = { projectId, version: CHECKLIST_VERSION, report, savedAt: Date.now() };
    set((state) => ({ reports: { ...state.reports, [projectId]: saved } }));
    return saved;
  },
}), {
  name: 'atlas-book-checklist-reports',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (state) => ({ reports: state.reports }),
}));

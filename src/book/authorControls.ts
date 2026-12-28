/** Author controls: continuity review, character knowledge, timeline, open threads, phrase preferences, counts, print preview, critic report. */
import { lintStyle, type StyleRules } from '../writing/styleLint';

export interface ChapterLike { title: string; text: string }
export interface AuthorBible { characters?: string[]; timeline?: string[]; threads?: string[] }
export interface AuthorControlsInput { chapters: ChapterLike[]; bible: AuthorBible; phrasePreferences?: StyleRules; genre?: 'fiction' | 'nonfiction' }
export interface CriticFindingLike { severity: 'blocking' | 'major' | 'minor'; problem: string; evidence?: string }

export function chapterWordCounts(chapters: ChapterLike[]): Array<{ title: string; words: number }> {
  return chapters.map((c) => ({ title: c.title, words: c.text.trim() ? c.text.trim().split(/\s+/).length : 0 }));
}

export function unresolvedThreads(threads: string[]): string[] {
  return threads.map((t) => t.trim()).filter((t) => /^(open|unresolved|todo)\b/i.test(t) || /\?$/.test(t));
}

export function characterKnowledge(chapters: ChapterLike[], characters: string[]): Array<{ character: string; mentions: number; firstChapter: string | null }> {
  return characters.map((character) => {
    const name = character.trim();
    if (!name) return { character: name, mentions: 0, firstChapter: null };
    const re = new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi');
    let mentions = 0;
    let firstChapter: string | null = null;
    for (const chapter of chapters) {
      const found = chapter.text.match(re)?.length ?? 0;
      mentions += found;
      if (found && firstChapter === null) firstChapter = chapter.title;
    }
    return { character: name, mentions, firstChapter };
  });
}

export function timelineView(chapters: ChapterLike[], timeline: string[]): Array<{ chapter: string; entries: string[] }> {
  const markers = timeline.map((t) => t.trim()).filter(Boolean);
  return chapters.map((chapter) => ({ chapter: chapter.title, entries: markers.filter((m) => chapter.text.toLowerCase().includes(m.toLowerCase())) }));
}

/** Review only continuity problems; style and critic findings stay out of this list. */
export function continuityOnlyFindings(findings: CriticFindingLike[]): CriticFindingLike[] {
  return findings.filter((f) => /\b(contradict|timeline|character|age|place|remember|forgot|already|never)\b/i.test(f.problem));
}

export function phrasePreferenceFindings(chapters: ChapterLike[], rules: StyleRules): Array<{ chapter: string; term: string; line: number }> {
  return chapters.flatMap((chapter) => lintStyle(chapter.text, rules).map((f) => ({ chapter: chapter.title, term: f.term, line: f.line })));
}

export function printPreview(input: { chapters: ChapterLike[]; wordsPerPage?: number }): { pages: number; chapterStarts: Array<{ title: string; page: number }> } {
  const perPage = Math.max(1, input.wordsPerPage ?? 250);
  let words = 0;
  const chapterStarts = input.chapters.map((c) => {
    const wordsIn = c.text.trim() ? c.text.trim().split(/\s+/).length : 0;
    const page = Math.floor(words / perPage) + 1;
    words += wordsIn;
    return { title: c.title, page };
  });
  return { pages: Math.max(1, Math.ceil(words / perPage)), chapterStarts };
}

export function criticReport(findings: CriticFindingLike[]): string {
  const order = { blocking: 0, major: 1, minor: 2 } as const;
  const sorted = [...findings].sort((a, b) => order[a.severity] - order[b.severity]);
  if (!sorted.length) return 'Critic report: no findings.';
  return ['Critic report (separate from continuity):', ...sorted.map((f) => `- [${f.severity}] ${f.problem}${f.evidence ? ` ("${f.evidence}")` : ''}`)].join('\n');
}

/** Reads characters, timeline events and open threads from a simple Markdown story bible. Missing sections stay empty. */
export function hintsFromStoryBible(text: string): AuthorBible {
  const characters: string[] = [];
  const timeline: string[] = [];
  const threads: string[] = [];
  let section = '';
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const heading = /^#{1,4}\s+(.+)$/.exec(line);
    if (heading) { section = heading[1].toLowerCase(); continue; }
    const item = /^(?:[-*•]|\d+[.)])\s+(.+)$/.exec(line)?.[1]?.trim();
    if (!item) continue;
    const clean = item.replace(/^\*\*([^*]+)\*\*\s*[:\-–—]?\s*/, '$1: ').trim();
    if (/character|cast|people|protagon/.test(section)) {
      const name = clean.split(/\s*[:\-–—(]/)[0].trim();
      if (name && name.length <= 60) characters.push(name);
    } else if (/timeline|events|when|chronolog/.test(section)) {
      const event = clean.replace(/^[^:–—-]+[:–—-]\s*/, '').trim();
      if (event) timeline.push(event.slice(0, 120));
    } else if (/thread|open|unresolved|mystery|question/.test(section)) {
      threads.push(/^(open|unresolved|todo)\b/i.test(clean) || /\?$/.test(clean) ? clean : `Open: ${clean}`);
    }
  }
  return { characters: [...new Set(characters)], timeline: [...new Set(timeline)], threads: [...new Set(threads)] };
}

/** Reads review or critic lines into findings; severity tags are kept when present. */
export function findingsFromReview(text: string): CriticFindingLike[] {
  const out: CriticFindingLike[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || /^critic report\b/i.test(line)) continue;
    const match = /^(?:[-*]|\d+[.)])\s*(?:\[(blocking|major|minor)\]\s*)?(.+)$/i.exec(line);
    if (!match || !match[2].trim()) continue;
    const severity = (match[1]?.toLowerCase() as CriticFindingLike['severity'] | undefined)
      ?? (/blocking|plot hole|contradict/i.test(match[2]) ? 'major' : 'minor');
    out.push({ severity, problem: match[2].trim().slice(0, 300) });
    if (out.length >= 30) break;
  }
  return out;
}

export function authorControlSummary(input: AuthorControlsInput): {
  wordCounts: Array<{ title: string; words: number }>; totalWords: number; openThreads: string[];
  characters: Array<{ character: string; mentions: number; firstChapter: string | null }>;
  timeline: Array<{ chapter: string; entries: string[] }>;
  phrases: Array<{ chapter: string; term: string; line: number }>;
  preview: { pages: number; chapterStarts: Array<{ title: string; page: number }> };
} {
  const wordCounts = chapterWordCounts(input.chapters);
  const characters = characterKnowledge(input.chapters, input.bible.characters ?? []);
  const timeline = timelineView(input.chapters, input.bible.timeline ?? []);
  const phrases = input.phrasePreferences ? phrasePreferenceFindings(input.chapters, input.phrasePreferences) : [];
  return {
    wordCounts, totalWords: wordCounts.reduce((sum, c) => sum + c.words, 0),
    openThreads: unresolvedThreads(input.bible.threads ?? []), characters, timeline, phrases,
    preview: printPreview({ chapters: input.chapters }),
  };
}

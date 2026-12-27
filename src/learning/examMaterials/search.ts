/** Simple, offline search and filters for the exam source catalog. Pure. */
import { EXAM_SOURCES, type ExamSource, type ExamSourceKind } from './catalog';

export interface SourceFilter {
  query?: string;
  kind?: ExamSourceKind | 'all';
  subject?: string | 'all';
}

const STOP = new Set(['the', 'and', 'for', 'with', 'from', 'study', 'exam', 'exams', 'material', 'materials', 'source', 'sources', 'notes', 'help', 'about', 'this', 'that', 'into', 'your']);

/** Common exam topics mapped to the subject names used in the catalog, so "calculus" finds Math books. */
const TOPIC_SUBJECTS: Record<string, string[]> = {
  calculus: ['math'], algebra: ['math'], geometry: ['math'], trigonometry: ['math'], arithmetic: ['math'],
  statistics: ['statistics', 'math'], probability: ['statistics', 'math'],
  economics: ['economics'], macroeconomics: ['economics'], microeconomics: ['economics'], inflation: ['economics'], labor: ['economics', 'labor studies'], finance: ['economics', 'business'],
  physics: ['physics'], chemistry: ['chemistry'], biology: ['biology'], anatomy: ['medicine', 'biology'], physiology: ['medicine', 'biology'], nursing: ['nursing', 'medicine'], medicine: ['medicine'],
  history: ['history'], literature: ['literature'], philosophy: ['philosophy'], writing: ['humanities', 'language'], reading: ['reading comprehension'], language: ['language'],
  engineering: ['engineering'], computer: ['computer science'], programming: ['computer science'], coding: ['computer science'], astronomy: ['astronomy'], accounting: ['business'], business: ['business'],
};

/** Lowercase words of two or more letters, without common filler. */
export function searchWords(text: string): string[] {
  return [...new Set(
    text.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
      .split(/[^a-z0-9+#]+/).filter((word) => word.length >= 2 && !STOP.has(word)),
  )];
}

function sourceText(source: ExamSource): string {
  return [source.title, source.organization, source.description, source.license, source.subjects.join(' '), source.levels.join(' '), source.kind].join(' ').toLowerCase();
}

/** Filters the catalog by source type, subject and query words. An empty query returns the whole filtered list. */
export function filterSources(filter: SourceFilter = {}, catalog: ExamSource[] = EXAM_SOURCES): ExamSource[] {
  const words = searchWords(filter.query ?? '');
  return catalog.filter((source) => {
    if (filter.kind && filter.kind !== 'all' && source.kind !== filter.kind) return false;
    if (filter.subject && filter.subject !== 'all' && !source.subjects.some((s) => s.toLowerCase() === filter.subject!.toLowerCase())) return false;
    if (!words.length) return true;
    const haystack = sourceText(source);
    return words.every((word) => haystack.includes(word) || (TOPIC_SUBJECTS[word] ?? []).some((alias) => haystack.includes(alias)));
  });
}

/** How well a source matches a topic: title hits count most, then subject and organization, then the rest. Zero means no match. */
export function sourceMatchScore(source: ExamSource, topic: string): number {
  const words = searchWords(topic);
  if (!words.length) return 0;
  const title = source.title.toLowerCase();
  const subjects = source.subjects.join(' ').toLowerCase();
  const org = source.organization.toLowerCase();
  const body = sourceText(source);
  let score = 0;
  for (const word of words) {
    if (title.includes(word)) score += 4;
    if (subjects.includes(word)) score += 3;
    if (org.includes(word)) score += 2;
    if (body.includes(word)) score += 1;
    for (const alias of TOPIC_SUBJECTS[word] ?? []) {
      if (subjects.includes(alias)) score += 3;
      else if (body.includes(alias)) score += 1;
    }
  }
  return score;
}

/** Catalog sources that match a topic, best match first. */
export function sourcesForTopic(topic: string, catalog: ExamSource[] = EXAM_SOURCES, limit = 6): ExamSource[] {
  return catalog
    .map((source) => ({ source, score: sourceMatchScore(source, topic) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.source.title.localeCompare(b.source.title))
    .slice(0, limit)
    .map((entry) => entry.source);
}

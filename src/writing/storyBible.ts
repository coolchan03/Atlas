/**
 * The story bible: one project document ("Story bible.md") with a section for each kind of fact a writer keeps. The model saves
 * one fact at a time (save_story_bible), so it lands under its section and the other sections stay as they are. Pure: text in,
 * text out. The storage and the tool call live in services/tools/handlers.ts.
 */
import { STORY_BIBLE_TEMPLATE } from '../projects/setupFiles';

export const BIBLE_SECTIONS = {
  characters: 'Characters',
  places: 'Places',
  timeline: 'Timeline',
  rules: 'Rules of the world',
} as const;

export type BibleSection = keyof typeof BIBLE_SECTIONS;
export const BIBLE_SECTION_KEYS = Object.keys(BIBLE_SECTIONS) as BibleSection[];

const isHeading = (line: string) => /^##\s/.test(line);

/** Where a section's heading is, and where the section ends (the next "## " heading, or the end). -1 when it is missing. */
function sectionSpan(lines: string[], heading: string): { start: number; end: number } {
  const start = lines.findIndex((l) => l.trim().toLowerCase() === heading.toLowerCase());
  if (start === -1) return { start, end: lines.length };
  let end = start + 1;
  while (end < lines.length && !isHeading(lines[end])) end++;
  return { start, end };
}

/**
 * The bible with `body` put under the section's heading. `append` (the default) adds to what the section already has;
 * `replace` swaps it out. A missing section is added at the end, and an empty bible starts from the template.
 */
export function putBibleSection(bible: string, edit: { section: BibleSection; body: string; mode?: 'append' | 'replace' }): string {
  const heading = `## ${BIBLE_SECTIONS[edit.section]}`;
  const base = (bible.trim() ? bible : STORY_BIBLE_TEMPLATE).trimEnd();
  const lines = base.split('\n');
  const clean = edit.body.trim();
  const { start, end } = sectionSpan(lines, heading);
  if (start === -1) return `${base}\n\n${heading}\n\n${clean}\n`;

  const kept = edit.mode === 'replace' ? '' : lines.slice(start + 1, end).join('\n').trim();
  const text = [kept, clean].filter(Boolean).join('\n');
  const head = lines.slice(0, start + 1).join('\n');
  const tail = lines.slice(end).join('\n').trimEnd();
  const rest = tail ? `\n${tail}\n` : '';
  return `${head}\n\n${text}\n${rest}`;
}

/** The section key a model named ("characters", "Rules of the world", ...), or undefined for anything else. */
export function bibleSectionFor(name: string | undefined): BibleSection | undefined {
  const wanted = (name ?? '').trim().toLowerCase();
  return BIBLE_SECTION_KEYS.find((key) => key === wanted || BIBLE_SECTIONS[key].toLowerCase() === wanted);
}

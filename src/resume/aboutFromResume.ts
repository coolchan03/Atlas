import type { AboutMe } from '../stores/aboutMeStore';

/** Words that head a resume or CV rather than name the person. */
const HEADINGS = /^(resume|r[ée]sum[ée]|cv|curriculum vitae|contact|profile|summary|experience|education|skills)$/i;
const NOT_A_TITLE = /@|https?:|www\.|\d{3,}/;

/** A name is two to four words of letters, with no digits, contact details or heading words. */
const looksLikeName = (line: string) => {
  if (HEADINGS.test(line) || NOT_A_TITLE.test(line)) return false;
  const words = line.split(/\s+/);
  return words.length >= 2 && words.length <= 4 && words.every((w) => /^[\p{L}'.-]+$/u.test(w));
};

/**
 * Reads the name and current job title from pasted resume or CV text, for the "About me" box.
 * A "Title: ..." line wins. Otherwise the title is the short line right after the name.
 * Fields that cannot be read are left out, so they are never guessed.
 */
export function aboutFromResume(text: string): Partial<Pick<AboutMe, 'name' | 'work'>> {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const out: Partial<Pick<AboutMe, 'name' | 'work'>> = {};

  const labelled = lines.map((l) => /^(job title|title|role|position)\s*:\s*(.+)$/i.exec(l)).find(Boolean);
  const nameIndex = lines.findIndex(looksLikeName);
  if (nameIndex >= 0) out.name = lines[nameIndex];

  if (labelled) {
    out.work = labelled[2].slice(0, 200);
  } else if (nameIndex >= 0) {
    const next = lines[nameIndex + 1];
    if (next && next.split(/\s+/).length <= 6 && !NOT_A_TITLE.test(next) && !HEADINGS.test(next)) out.work = next.slice(0, 200);
  }
  return out;
}

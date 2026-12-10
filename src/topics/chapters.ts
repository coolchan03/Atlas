/**
 * The chapters of a textbook, found in its text: lines such as "Chapter 7: Leases", "CHAPTER 7 Leases" or "Unit 3 - Ratios". A real chapter
 * heading is followed by pages of text; the same words in a table of contents are followed by the next entry straight away, so those are
 * dropped. A course can then be built with one unit per chapter, each ending in a test of that chapter. Pure, so it is tested without a device.
 */
export interface Chapter { number: number; title: string; /** How much text follows the heading before the next chapter. */ size: number; /** The first lines of the chapter, for naming it. */ lead?: string; /** What the chapter is mainly about in one to three words ("Cash", "Liabilities"), when it has been worked out. */ subject?: string; /** The page its heading is on, when the text is read by page ("(p. 12)" markers). */ firstPage?: number; /** The page its text ends on (the page the last character of its body is on). */ lastPage?: number }

const HEADING = /^\s*(?:\(p\. \d+\)\s*)?(chapter|unit|module|lesson|part)\s+(\d{1,3}|[ivxlc]{1,6}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty)\b[\s:.\-–—]*(.{0,90})$/i;
const ROMAN: Record<string, number> = { i: 1, v: 5, x: 10, l: 50, c: 100 };
const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
const toNumber = (token: string): number => {
  if (/^\d+$/.test(token)) return Number(token);
  if (WORDS.includes(token.toLowerCase())) return WORDS.indexOf(token.toLowerCase());
  let total = 0; const t = token.toLowerCase();
  for (let i = 0; i < t.length; i++) total += (ROMAN[t[i]] < (ROMAN[t[i + 1]] ?? 0) ? -1 : 1) * ROMAN[t[i]];
  return total;
};

const MIN_BODY = 1200; // a chapter has at least this much text after its heading; a contents-page entry does not

/** The chapter's title on a line after its number: the first short line without a full stop (a title is not a sentence), within the next few lines. */
function titleBelow(lines: string[], from: number): string {
  for (let i = from; i < Math.min(lines.length, from + 4); i++) {
    const t = lines[i].replace(/^\s*\(p\. \d+\)\s*/, '').trim();
    if (!t) continue;
    if (HEADING.test(t) || t.length < 3 || t.length > 90 || /[.!?]$/.test(t) || /^\d+$/.test(t)) return '';
    return t.replace(/\.{2,}.*$/, '').replace(/\s+\d+$/, '').trim();
  }
  return '';
}

/** Headings that look like chapters are taken from a book up to this many; more than that is a book whose lessons or parts are not its chapters. */
const MAX_DETECTED_CHAPTERS = 400;

/** The page each "(p. N)" marker of a page-read text starts, by position in the text. */
function pageMarks(text: string): Array<{ at: number; page: number }> {
  return [...text.matchAll(/\(p\. (\d+)\)/g)].map((m) => ({ at: m.index ?? 0, page: Number(m[1]) }));
}

/** The page a position falls on: the last marker at or before it (undefined when the text has no markers before it). */
function pageAt(marks: Array<{ at: number; page: number }>, at: number): number | undefined {
  let page: number | undefined;
  for (const m of marks) { if (m.at > at) break; page = m.page; }
  return page;
}

export function findChapters(text: string): Chapter[] {
  const marks = pageMarks(text);
  const lines = text.replace(/\r/g, '').split('\n');
  const heads: Array<{ number: number; title: string; at: number; kind: string }> = [];
  let offset = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const m = HEADING.exec(line);
    if (m && line.length < 140) {
      let title = m[3].trim().replace(/\.{2,}.*$/, '').replace(/\s+\d+$/, '').trim();
      // Many books put the title on the line after "Chapter 7": take it from there.
      if (!title) title = titleBelow(lines, i + 1);
      heads.push({ number: toNumber(m[2]), title, at: offset, kind: m[1].toLowerCase() });
    }
    offset += line.length + 1;
  }
  // Keep each heading that has a real body; when the same number appears twice (contents, then the chapter), the later one with a body wins.
  // A chapter's body runs to the next heading of the SAME kind: a "Part 1" or "Lesson 2" inside a chapter must not cut the chapter short
  // (that dropped chapters whose first section started soon after their heading) or take a chapter's number.
  const withBody = heads.map((h, i) => ({ ...h, size: (heads.slice(i + 1).find((n) => n.kind === h.kind)?.at ?? text.length) - h.at }));
  const realAll = withBody.filter((h) => h.size >= MIN_BODY);
  // The chapters are the heading kind that numbers the most distinct things (chapters, rather than the parts inside them).
  const distinct = (kind: string) => new Set(realAll.filter((h) => h.kind === kind).map((h) => h.number)).size;
  // "Chapter" is the chapters whenever there are a few of them (a book's lessons or parts inside them number more, but are not its chapters).
  const kinds = [...new Set(realAll.map((h) => h.kind))].sort((a, b) => (distinct('chapter') >= 3 ? Number(b === 'chapter') - Number(a === 'chapter') : 0) || distinct(b) - distinct(a));
  const real = realAll.filter((h) => h.kind === kinds[0]);
  const byNumber = new Map<number, (typeof real)[number]>();
  for (const h of real) { const kept = byNumber.get(h.number); if (!kept || h.size > kept.size) byNumber.set(h.number, h); }
  const clean = (t: string) => t.replace(/\(p\. \d+\)/g, ' ').replace(/\s+/g, ' ').trim();
  return [...byNumber.values()].sort((a, b) => a.number - b.number).slice(0, MAX_DETECTED_CHAPTERS).map((h) => ({ number: h.number, title: h.title, size: h.size, lead: clean(text.slice(h.at, h.at + 600)).slice(0, 320), firstPage: pageAt(marks, h.at), lastPage: pageAt(marks, h.at + h.size - 1) }));
}

const LEAD_IN = /^(?:assume|suppose|consider|imagine|understanding|introduction to|an? introduction to|an? overview of|overview of|learning objectives?(?: for)?|the basics of|about)\s+(?:that\s+)?(?:the\s+|an?\s+)?/i;
const CLAUSE = /\s+(?:chooses?|decides?|that|which|who|when|where|how|why|is|are|was|were|can|will|would|should|using)\s+|[,;:(–—]/i;
const LEADING_FILLER = /^(?:of|the|and|a|an|in|on|to|for|with)\s+/i;
const titleCase = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/**
 * What a chapter is mainly about, in a few words, taken from its heading: "Assume the County chooses to report the Television Reception
 * Improvement Fund as a special revenue fund" is about the County, "Cash and Cash Equivalents" stays as it is. A short heading is kept
 * whole; a long one is cut at its first clause. The AI names chapters better (see nameChapters); this is what is used when it cannot.
 */
export function shortSubject(title: string): string {
  const t = title.replace(/\s+/g, ' ').trim().replace(/[.:;,]+$/, '');
  if (!t) return '';
  if (t.split(' ').length <= 4 && t.length <= 32) return titleCase(t);
  const stripped = t.replace(LEAD_IN, '').replace(LEADING_FILLER, '');
  const first = stripped.split(CLAUSE)[0].trim();
  const words = (first.length >= 3 ? first : stripped).split(' ').filter(Boolean).slice(0, 5);
  return titleCase(words.join(' ').replace(/\s+(?:and|of|the|in|on|for|with|to|a|an)$/i, ''));
}

/** The prompt that asks the AI for each chapter's subject, and a strict reader of its answer. */
export function subjectPrompt(chapters: Chapter[]): { system: string; user: string } {
  const list = chapters.map((c, i) => `${i + 1}. ${c.title || '(untitled)'}${c.lead ? ' — starts: '.concat(String(c.lead.slice(0, 160))) : ''}`).join('\n');
  return {
    system: 'You name the chapters of a textbook by their main subject. Reply with ONLY JSON.',
    user: `For each chapter below give the main subject in one to three words, like a table of contents entry: "Cash", "Liabilities", "Governmental funds", "Photosynthesis". Not a sentence, no chapter number.\n${list}\n\nReply with ONLY a JSON array of ${chapters.length} strings, in the same order.`,
  };
}
export function parseSubjects(raw: string, count: number): string[] | null {
  const m = raw.match(/\[[\s\S]*\]/);
  if (!m) return null;
  try {
    const arr = JSON.parse(m[0]);
    if (!Array.isArray(arr) || arr.length !== count) return null;
    return arr.map((x) => String(x ?? '').replace(/^\s*\d+[.)\-–:]\s*/, '').replace(/["*]/g, '').trim().slice(0, 32));
  } catch { return null; }
}

import { type CoursePlan, type PlannedSquare } from './formats';
import { CHAPTER_SQUARES, deepChapter } from './chapterSequence';

/** "7 – Leases": the number, then what the chapter is mainly about (not the book's long heading). */
export const chapterName = (c: Chapter): string => {
  const subject = (c.subject?.trim() || shortSubject(c.title));
  return subject ? `${c.number} – ${subject}` : `Chapter ${c.number}`;
};

/** How a chapter or square title written the old way ("Chapter 1: Assume the County chooses...: key terms") reads now ("1 – County: key terms"). Anything else is unchanged. */
export function friendlyTitle(text: string): string {
  const m = /^(?:chapter|unit|module|lesson|part)\s+(\d{1,3})\s*[:.\-–—]\s*(.+?)((?::\s*(?:key terms|worked example|quiz|assignment|chapter exam|true or false|fill the blanks|case study|type the answer|read and answer|match|sort|calculations)))?$/i.exec(text.trim());
  if (!m) return text;
  const short = shortSubject(m[2]);
  return short ? `${m[1]} – ${short}${m[3] ?? ''}` : text;
}

/** A book's name as the board shows it: no file extension, no underscores. */
/** The pages a chapter runs over, as the book prints them: "pp. 12-30", "p. 12", or nothing when the text was not read by page. */
export const pageRange = (first?: number, last?: number): string => (first === undefined ? '' : last === undefined || last === first ? `p. ${first}` : `pp. ${first}-${last}`);

export const bookLabel = (doc: string): string => doc.replace(/\.[A-Za-z0-9]{2,4}$/, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40) || doc;

/** A bigger exam over several chapters comes after this many chapters, and a final exam closes a book of two or more. */
export const REVIEW_EVERY = 4;
type Square = Omit<PlannedSquare, 'key'>;

/**
 * The squares of a run of chapters, with a bigger mixed exam after every REVIEW_EVERY chapters (not after the last chapter, which is
 * followed by the final exam) and a final exam over everything at the end of two or more chapters. `label` names the book or course.
 */
function chaptersWithReviews(chapters: Chapter[], label: string, make: (c: Chapter) => Square[]): Square[] {
  const out: Square[] = [];
  const short = label.slice(0, 28); // so the range and "review exam" always fit in a title
  // An exam sits in the unit of the chapter it follows, so it is not a chapter of its own in the board's lists.
  const exam = (e: { title: string; unit: string; covers: string; topics: string[] }): Square => ({
    format: 'quiz', title: e.title.slice(0, 60), unit: e.unit, checkpoint: true, covers: e.topics.slice(0, 12),
    focus: `A bigger exam over ${e.covers}: harder mixed questions that join the chapters together, like a real exam`,
  });
  const topicOf = (c: Chapter) => c.title || chapterName(c);
  let unit = label;
  chapters.forEach((c, i) => {
    const squares = make(c);
    unit = squares[0]?.unit ?? unit;
    out.push(...squares);
    const done = i + 1;
    if (done % REVIEW_EVERY === 0 && done < chapters.length) {
      const first = chapters[done - REVIEW_EVERY];
      const covered = chapters.slice(done - REVIEW_EVERY, done).map(topicOf);
      out.push(exam({ title: `${short}: chapters ${first.number}-${c.number} review exam`, unit, covers: `chapters ${first.number} to ${c.number} of ${label}`, topics: covered }));
    }
  });
  if (chapters.length >= 2) out.push(exam({ title: `${short}: final exam`, unit, covers: `every chapter of ${label}`, topics: chapters.map(topicOf) }));
  return out;
}

/**
 * A course through several textbooks ONE AT A TIME: all of the first book's chapters in order, then the second book's, and so on. Every chapter
 * of every book is kept (nothing is picked or merged away), and each chapter is read, then its key terms, a worked example, a quiz, an assignment
 * and a chapter exam, before the next chapter starts. Every square carries the book it comes from.
 */
export function bookByBookPlan(books: Array<{ doc: string; chapters: Chapter[] }>, title: string): CoursePlan {
  const squares: PlannedSquare[] = [];
  for (const b of books) {
    const label = bookLabel(b.doc);
    chaptersWithReviews(b.chapters, label, (c) => deepChapter({ name: chapterName(c), unit: `${label}: ${chapterName(c)}`, about: `from ${label}`, topic: c.title || undefined }, CHAPTER_SQUARES))
      .forEach((sq) => squares.push({ key: `s${squares.length + 1}`, ...sq, book: b.doc }));
  }
  // After the last book, one exam over all of them.
  const lastUnit = squares[squares.length - 1]?.unit ?? title;
  if (books.length >= 2) squares.push({ key: `s${squares.length + 1}`, format: 'quiz', title: `${title.slice(0, 28)}: whole course exam`, unit: lastUnit, checkpoint: true, focus: `A big exam over every textbook of the course (${books.map((b) => bookLabel(b.doc)).join(', ')}): harder mixed questions that join the books together` });
  const order = books.map((b) => bookLabel(b.doc)).join(', then ');
  return { title, summary: `Every chapter of every textbook, one book at a time: ${order}. Each chapter is read, then its key terms, a worked example, a quiz, an assignment and a chapter exam. A bigger review exam follows every ${REVIEW_EVERY} chapters, each book ends with a final exam, and one exam closes the whole course.`, style: 'One textbook at a time, one chapter at a time, with six squares in each chapter and a bigger exam after every few.', theme: title, squares };
}

/** Six squares for every chapter (the reading, key terms, a worked example, a quiz, an assignment and a chapter exam), with a bigger exam after every few chapters and a final exam. */
export function chapterPlan(chapters: Chapter[], book: string, manyBooks = false): CoursePlan {
  const used = chapters;
  const squares: PlannedSquare[] = [];
  const add = (sq: Square) => squares.push({ key: `s${squares.length + 1}`, ...sq });
  // The unit is named for what the chapter is mainly about ("7 – Leases"), not just its number; passages are still matched on the book's full heading.
  const about = manyBooks ? 'from all the textbooks in the project' : 'of the textbook';
  // Passages and questions are matched on the book's full heading (`topic`), while the board shows the short name.
  chaptersWithReviews(used, book, (c) => deepChapter({ name: chapterName(c), unit: chapterName(c), about, topic: c.title || undefined }, CHAPTER_SQUARES)).forEach(add);
  return { title: book, summary: manyBooks ? 'Every chapter of every textbook, with the same subject in different books made one unit: read it, learn its terms, see it worked, then quiz, assignment and chapter exam.' : 'Every chapter of the book, one unit each: read it, learn its terms, see it worked, then quiz, assignment and chapter exam.', style: "The book's own order, one chapter at a time, with six squares in each chapter.", theme: book, squares };
}

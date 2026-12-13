/**
 * Replacing text in PowerPoint slide XML. Pure text work. Each edit names the exact old text, which must appear in exactly one place in the
 * whole deck, inside one text run (one <a:t>). Text that PowerPoint split across runs (a word with a different colour in the middle) is not
 * found, and the reply says so rather than guessing. Everything else on the slide, including layout, pictures and animation, is untouched.
 */
import type { ExactEdit } from '../coding/exactEdit';

export type SlideFiles = Record<string, string>;
export type SlideEditResult = { ok: true; files: SlideFiles; changed: number } | { ok: false; reason: string };

const RUN = /(<a:t(?:\s[^>]*)?>)([^<]*)(<\/a:t>)/g;
const decode = (s: string): string => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const encode = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const slideNumber = (name: string): number => Number(/slide(\d+)\.xml$/.exec(name)?.[1] ?? 0);

const occurrences = (text: string, find: string): number => (find ? text.split(find).length - 1 : 0);

function replaceInFiles(files: SlideFiles, edit: ExactEdit): { files: SlideFiles; count: number; where: string } {
  let count = 0;
  let where = '';
  for (const [name, xml] of Object.entries(files)) {
    for (const m of xml.matchAll(RUN)) {
      const n = occurrences(decode(m[2]), edit.old);
      if (n) { count += n; where = `slide ${slideNumber(name)}`; }
    }
  }
  if (count !== 1) return { files, count, where };
  const out: SlideFiles = {};
  for (const [name, xml] of Object.entries(files)) {
    out[name] = xml.replace(RUN, (...m: string[]) => {
      const [whole, open, text, close] = m;
      const plain = decode(text);
      return occurrences(plain, edit.old) ? `${open}${encode(plain.replace(edit.old, () => edit.new))}${close}` : whole;
    });
  }
  return { files: out, count, where };
}

/** Applies each edit in order. One that is missing or matches more than once stops everything, so nothing is half applied. */
export function editSlides(files: SlideFiles, edits: ExactEdit[]): SlideEditResult {
  if (!edits.length) return { ok: false, reason: 'No edits were given.' };
  let current = files;
  for (let i = 0; i < edits.length; i += 1) {
    if (!edits[i].old) return { ok: false, reason: `Edit ${i + 1} has no old text.` };
    const step = replaceInFiles(current, edits[i]);
    if (step.count === 0) return { ok: false, reason: `Edit ${i + 1} did not match any slide text. The text may be split into pieces by formatting, or it is not on a slide.` };
    if (step.count > 1) return { ok: false, reason: `Edit ${i + 1} matched ${step.count} places. Add more of the surrounding words so it matches once.` };
    current = step.files;
  }
  return { ok: true, files: current, changed: edits.length };
}

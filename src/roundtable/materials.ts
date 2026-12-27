/** Pure helpers for imported roundtable material. Kept apart from the screen so they are easy to test. */

export const MAX_MATERIAL_CHARS = 6000;

/** Topic from a file name, such as "cell_notes.pdf" -> "cell notes". */
export function materialTopic(name: string): string {
  return name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
}

/** One labelled block of source text, shortened to fit the roundtable prompt. */
export function materialBlock(name: string, text: string): string {
  const clean = text.replace(/\r\n/g, '\n').trim();
  const cut = clean.length > MAX_MATERIAL_CHARS
    ? `${clean.slice(0, MAX_MATERIAL_CHARS).trimEnd()}\n[Material shortened to fit the class.]`
    : clean;
  return `MATERIAL: ${name}\n${cut}`;
}

/** Existing notes first, then the new material block. */
export function appendMaterialToNotes(notes: string, name: string, text: string): string {
  return [notes.trim(), materialBlock(name, text)].filter(Boolean).join('\n\n');
}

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
    ? `${clean.slice(0, MAX_MATERIAL_CHARS).trimEnd()}\n[Material shortened.]`
    : clean;
  return `MATERIAL: ${name}\n${cut}`;
}

/** Existing notes first, then the new material block. */
export function appendMaterialToNotes(notes: string, name: string, text: string): string {
  return [notes.trim(), materialBlock(name, text)].filter(Boolean).join('\n\n');
}

/** How much the speakers read once files are attached. */
export const MATERIAL_NOTES_LIMIT = 7000;
const SHORTENED = '\n[Material shortened.]';

export const hasMaterial = (notes: string): boolean => /(^|\n)MATERIAL: /.test(notes);

/** Cuts the notes to the limit, sharing the room between the attached files so a later file is not left out. */
export function fitMaterialNotes(notes: string, limit: number): string {
  if (notes.length <= limit) return notes;
  const parts = notes.split(/\n\n(?=MATERIAL: )/);
  const own = parts[0].startsWith('MATERIAL: ') ? '' : parts.shift()!;
  if (!parts.length) return notes.slice(0, limit);
  // Typed notes keep at least a third, and more when the files leave room.
  const filesLength = parts.reduce((sum, part) => sum + part.length + 2, 0);
  const kept = own.slice(0, Math.max(Math.floor(limit / 3), limit - filesLength));
  let room = limit - kept.length - 2 * parts.length;
  // Shortest first, so what a short file does not use goes to the longer ones.
  const fitted = new Array<string>(parts.length);
  parts.map((text, index) => ({ text, index }))
    .sort((a, b) => a.text.length - b.text.length)
    .forEach(({ text, index }, done) => {
      const share = Math.floor(room / (parts.length - done));
      fitted[index] = text.length <= share ? text : `${text.slice(0, Math.max(0, share - SHORTENED.length))}${SHORTENED}`;
      room -= fitted[index].length;
    });
  return [kept, ...fitted].filter(Boolean).join('\n\n');
}

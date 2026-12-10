/**
 * Notes the vision model adds after its description: a look-alike comparison for an identified item, and a request for a
 * closer photo. The model writes them as one JSON line at the end. Pure: the text in, the parts out.
 */
import type { Lookalike } from '../components/LookalikeCompareCard';

export interface PictureNotes {
  identified: string;
  lookalikes: Lookalike[];
  closeupReason: string;
}

/** Appended to the description prompt. Asks for the JSON line the parser below reads. */
export const NOTES_INSTRUCTION = 'After the description, on its own last line, write only this JSON: {"identified":"name or empty","lookalikes":[{"name":"","difference":""}],"closeup":"reason or empty"}. Put a name in "identified" only for a plant, mushroom, animal or object you can name from the picture. Use "closeup" only when a closer look with the torch on would settle what the picture shows.';

const EMPTY: PictureNotes = { identified: '', lookalikes: [], closeupReason: '' };

const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** Splits the model text into the description and the notes. A missing or broken notes line gives empty notes. */
export function splitPictureNotes(raw: string): { description: string; notes: PictureNotes } {
  const start = raw.lastIndexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end <= start) return { description: raw.trim(), notes: EMPTY };
  let parsed: any;
  try {
    parsed = JSON.parse(raw.slice(start, end + 1));
  } catch {
    return { description: raw.trim(), notes: EMPTY };
  }
  if (!parsed || typeof parsed !== 'object' || !('identified' in parsed || 'closeup' in parsed || 'lookalikes' in parsed)) {
    return { description: raw.trim(), notes: EMPTY };
  }
  const lookalikes: Lookalike[] = (Array.isArray(parsed.lookalikes) ? parsed.lookalikes : [])
    .map((l: any) => ({ name: text(l?.name, 60), difference: text(l?.difference, 200) }))
    .filter((l: Lookalike) => l.name.length > 0)
    .slice(0, 4);
  return {
    description: raw.slice(0, start).trim(),
    notes: { identified: text(parsed.identified, 60), lookalikes, closeupReason: text(parsed.closeup, 200) },
  };
}

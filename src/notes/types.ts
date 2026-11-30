/** A piece of something the person wrote, said or had the AI make, with a place to point back to. */
export interface NotePassage { text: string; /** Where it came from, e.g. "Journal 2026-11-20". */ source: string; at: number }

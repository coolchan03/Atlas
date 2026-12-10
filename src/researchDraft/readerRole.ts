/**
 * Reader role: builds a prompt that asks the model to read a draft as one
 * named target reader and report where that reader gets confused, bored or lost.
 * Paragraphs are numbered so every finding can point back to [P<n>].
 * Pure logic. The caller sends the prompt to whichever model is active.
 */

export interface ReaderProfile {
  /** Who the reader is, e.g. "Priya, a nurse who reads for pleasure". */
  name: string;
  /** What they already know about the subject. */
  background: string;
  /** Why they are reading the piece. */
  goal: string;
}

/** Splits a draft into paragraphs on blank lines. Empty paragraphs are dropped. */
export function splitParagraphs(draft: string): string[] {
  return draft
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter((p) => p.length > 0);
}

export function buildReaderPrompt(profile: ReaderProfile, draft: string): string {
  const paragraphs = splitParagraphs(draft);
  const numbered = paragraphs.map((p, i) => `[P${i + 1}] ${p}`).join('\n\n');

  return [
    `You are reading this draft as ${profile.name}.`,
    `Background: ${profile.background}`,
    `Reason for reading: ${profile.goal}`,
    '',
    'Read the paragraphs in order, the way this reader would. Do not edit the text and do not act as an editor.',
    'Report only the places where this reader:',
    '- gets confused (a term, step or claim they cannot follow),',
    '- gets bored (the text repeats, pads or slows down without payoff),',
    '- gets lost (they cannot tell where the piece is going or how a section connects to the last).',
    '',
    'For each finding give the paragraph reference, such as [P3], the type (confused, bored or lost), a quote of no more than 12 words, and one sentence on what the reader needed instead.',
    'If a paragraph causes no problem for this reader, do not mention it.',
    '',
    'Draft:',
    numbered,
  ].join('\n');
}

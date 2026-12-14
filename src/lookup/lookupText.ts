/**
 * The words read from a picture on the Look up screen: which lines a drawn box holds, the selected text in reading
 * order, and the question a chat asks to search for it.
 */
import type { Box } from './lookupBox';

/** One line of words, with where it sits in fractions of the upright picture. */
export interface TextLine { text: string; left: number; top: number; width: number; height: number }

/** A search question is cut to this many characters, so a whole page of copied text does not flood the chat. */
export const MAX_SEARCH_CHARS = 500;

/** The lines whose middle falls inside the box. */
export function linesInBox(lines: TextLine[], box: Box): number[] {
  const picked: number[] = [];
  lines.forEach((line, i) => {
    const x = line.left + line.width / 2;
    const y = line.top + line.height / 2;
    if (x >= box.left && x <= box.left + box.width && y >= box.top && y <= box.top + box.height) picked.push(i);
  });
  return picked;
}

/** Adds a line to the selection, or takes it out when it is already there. */
export function toggleLine(picked: number[], index: number): number[] {
  return picked.includes(index) ? picked.filter((i) => i !== index) : [...picked, index];
}

/** The selected lines in the order the picture reads, one per line, whatever order they were tapped in. */
export function selectedText(lines: TextLine[], picked: number[]): string {
  return [...new Set(picked)].filter((i) => i >= 0 && i < lines.length).sort((a, b) => a - b).map((i) => lines[i].text.trim()).filter(Boolean).join('\n');
}

/** The chat question that searches the web for the selected words. */
export function searchPrompt(text: string): string {
  const words = text.replace(/\s+/g, ' ').trim();
  const kept = words.length > MAX_SEARCH_CHARS ? `${words.slice(0, MAX_SEARCH_CHARS)}...` : words;
  return `Search the web for "${kept}" and tell me what it is, with the source of each fact.`;
}

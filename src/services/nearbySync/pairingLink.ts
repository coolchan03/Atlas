/**
 * Finds the pairing invitation in whatever the person pasted or received. Messaging apps wrap long links, add a line break,
 * or put the link inside a sentence, so the link is taken from anywhere in the text instead of requiring the whole field to be
 * exactly the link. Pure.
 */
/** The link's own characters. A line break or tab inside the link is a wrap and is removed; a space ends the link, since it starts the next words. */
const LINK = /atlas:\/\/sync\?(?:[\r\n\t]*[A-Za-z0-9_\-.~%&=+/:])+/;

/** The invitation link in the text, or null when there is none. Wrapping whitespace inside the link is removed. */
export function extractPairingLink(text: string | null | undefined): string | null {
  if (!text) return null;
  const found = LINK.exec(text);
  return found ? found[0].replace(/\s+/g, '') : null;
}

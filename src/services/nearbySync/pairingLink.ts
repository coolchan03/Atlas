import { codeForLink, formatCode } from '../../pairing/pairingCode';

/**
 * Finds the pairing invitation in whatever the person pasted or received. Messaging apps wrap long links, add a line break,
 * or put the link inside a sentence, so the link is taken from anywhere in the text instead of requiring the whole field to be
 * exactly the link. Pure.
 */
/** The link's own characters. A line break or tab inside the link is a wrap and is removed; a space ends the link, since it starts the next words. */
const LINK = /atlas:\/\/sync\?(?:[\r\n\t]*[A-Za-z0-9_\-.~%&=+/:])+/;

/**
 * The invitation ends with its key: 32 random bytes as URL-safe base64 with no padding, which is always 43 characters.
 * Cutting the link after the key stops words that follow a line break, or a full stop, from being read as part of it.
 */
const KEY_LENGTH = 43;
const KEY_MARKER = 'key=';

function trimInvitationTail(link: string): string {
  const keyAt = link.lastIndexOf(KEY_MARKER);
  return keyAt < 0 ? link.replace(/[.,;:!?)]+$/, '') : link.slice(0, keyAt + KEY_MARKER.length + KEY_LENGTH);
}

/** The invitation link in the text, or null when there is none. Wrapping whitespace inside the link is removed. */
export function extractPairingLink(text: string | null | undefined): string | null {
  if (!text) return null;
  const found = LINK.exec(text);
  if (!found) return null;
  const link = found[0].replace(/\s+/g, '');
  return canonicalPairingLink(link);
}

/** Canonicalizes URL parameter order and repeated Android IP fields for code matching across platforms. */
export function canonicalPairingLink(link: string): string {
  try {
    const uri = new URL(link);
    if (uri.protocol !== 'atlas:' || uri.hostname !== 'sync') return link;
    const id = uri.searchParams.get('id');
    const port = uri.searchParams.get('port');
    const key = uri.searchParams.get('key');
    if (!id || !port || !key || key.length !== KEY_LENGTH) return trimInvitationTail(link);
    const addresses = uri.searchParams.getAll('ip').filter(Boolean);
    const name = uri.searchParams.get('name')?.trim();
    const nameField = name ? `&name=${encodeURIComponent(name)}` : '';
    return `atlas://sync?id=${encodeURIComponent(id)}&ip=${addresses.map(encodeURIComponent).join('&ip=')}&port=${encodeURIComponent(port)}&key=${encodeURIComponent(key)}${nameField}`;
  } catch {
    return trimInvitationTail(link);
  }
}

/**
 * The code a device shows for an invitation, from the canonical link. Android builds its link with the parameters in another
 * order than Windows, so a code taken from the raw link differs from the one the other device shows for the same invitation.
 */
export const pairingCodeFor = (link: string): string => formatCode(codeForLink(canonicalPairingLink(link)));

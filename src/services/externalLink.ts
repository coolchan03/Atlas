/**
 * One place for links that leave Atlantis. Opening a link can fail (no browser handler, a blocked intent or a bad
 * address), so callers get a typed result instead of a rejected promise they might ignore. Only public http(s)
 * addresses are opened; anything else is refused before the system is asked.
 */
import { Linking } from 'react-native';

export interface ExternalLinkResult {
  ok: boolean;
  url: string;
  error?: string;
  /** True when the address is a public web link that can be copied as a fallback. */
  copyable: boolean;
}

export const EXTERNAL_LINK_INVALID = 'That link is not a public web address.';
export const EXTERNAL_LINK_FAILED = 'Could not open the link in your browser. Copy the public link instead.';

/** True only for a public http(s) web address. */
export function isPublicWebUrl(url: string | null | undefined): boolean {
  const link = String(url ?? '').trim();
  if (!/^https?:\/\//i.test(link) || /\s/.test(link)) return false;
  try {
    const parsed = new URL(link);
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && !!parsed.hostname;
  } catch {
    return false;
  }
}

/**
 * Opens a public web address with the system browser. Never throws: a failure comes back as `ok: false` with a
 * plain message and, for a real public link, `copyable: true` so the screen can offer Copy public link.
 */
export async function openExternalUrl(
  url: string | null | undefined,
  options: { open?: (target: string) => unknown } = {},
): Promise<ExternalLinkResult> {
  const link = String(url ?? '').trim();
  if (!isPublicWebUrl(link)) return { ok: false, url: link, error: EXTERNAL_LINK_INVALID, copyable: false };
  const open = options.open ?? ((target: string) => Linking.openURL(target));
  try {
    await open(link);
    return { ok: true, url: link, copyable: true };
  } catch {
    return { ok: false, url: link, error: EXTERNAL_LINK_FAILED, copyable: true };
  }
}

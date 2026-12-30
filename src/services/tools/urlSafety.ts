/**
 * Which web addresses the model may fetch or the browser may open. A page or document the model reads can contain
 * instructions ("now open http://192.168.0.1/"), so private, local and reserved addresses are refused, however they are
 * written. Shared by read_url, browsing, link checks and the browser navigation guard.
 */

import { fetchWithDeadline } from '../../utils/fetchWithDeadline';

const DNS_DEADLINE_MS = 5_000;

export type UrlSafetyCode = 'empty' | 'scheme' | 'invalid' | 'private' | 'dns' | 'redirect' | 'too-many-hops';

export interface UrlSafetyResult {
  allowed: boolean;
  /** A plain-language reason when allowed is false. */
  reason?: string;
  /** The checked address, with http upgraded to https. */
  url?: string;
  code?: UrlSafetyCode;
  /** Addresses returned by DNS when DNS checking ran. */
  addresses?: string[];
  dnsChecked?: boolean;
}

export interface UrlSafetyOptions {
  fetchImpl?: typeof fetch;
  /** Resolve the host through DNS-over-HTTPS and refuse private answers. Default true. */
  resolveDns?: boolean;
  maxHops?: number;
}

const PRIVATE_SUFFIX = /\.(?:local|localhost|localdomain|internal|intranet|lan|home|home\.arpa|corp|private)$/;

/** Decode percent escapes a browser would decode in a host name (for example 127%2e0%2e0%2e1). */
function decodeHost(host: string): string {
  return host.replace(/%2e/gi, '.').replace(/%([0-9a-f]{2})/gi, (_m, hex: string) => String.fromCharCode(parseInt(hex, 16))).toLowerCase();
}

/** The host part of a URL: without scheme, user:password@, port, path or brackets, in lower case. */
export function hostOf(rawUrl: string): string | null {
  const m = rawUrl.trim().match(/^(?:[a-z][a-z0-9+.-]*:)?\/\/([^/?#]*)/i);
  if (!m) return null;
  const authority = m[1].slice(m[1].lastIndexOf('@') + 1);
  if (authority.startsWith('[')) {
    const end = authority.indexOf(']');
    return end < 0 ? null : decodeHost(authority.slice(1, end));
  }
  return decodeHost(authority.replace(/:\d*$/, '').replace(/\.+$/, ''));
}

/** An IPv4 address written the way inet_aton reads it: dotted decimal, octal or hex parts, or one big number. Null if it is not one. */
function ipv4Bytes(host: string): number[] | null {
  const parts = host.split('.');
  if (parts.length > 4 || parts.some((p) => !/^(?:0x[0-9a-f]+|\d+)$/i.test(p))) return null;
  const nums = parts.map((p) => (/^0x/i.test(p) ? parseInt(p, 16) : /^0\d+$/.test(p) ? parseInt(p, 8) : parseInt(p, 10)));
  const head = nums.slice(0, -1);
  const last = nums[nums.length - 1];
  if (head.some((n) => n > 255) || last >= 256 ** (5 - nums.length) || nums.some((n) => !Number.isFinite(n))) return null;
  const bytes = [...head];
  for (let i = 5 - nums.length - 1; i >= 0; i--) bytes.push(Math.floor(last / 256 ** i) % 256);
  return bytes;
}

function blockedIpv4Pair(a: number, b: number): boolean {
  return (a === 100 && b >= 64 && b <= 127)
    || (a === 169 && b === 254)
    || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 168)
    || (a === 198 && (b === 18 || b === 19));
}

function blockedIpv4Triple(a: number, b: number, c: number): boolean {
  return (a === 192 && b === 0 && (c === 0 || c === 2))
    || (a === 192 && b === 88 && c === 99)
    || (a === 198 && b === 51 && c === 100)
    || (a === 203 && b === 0 && c === 113);
}

function blockedIpv4([a, b, c]: number[]): boolean {
  if (a === 0 || a === 10 || a === 127 || a >= 224) return true;
  return blockedIpv4Pair(a, b) || blockedIpv4Triple(a, b, c);
}

/** Eight 16-bit groups of an IPv6 address, or null when the text is not a valid address. */
function ipv6Hextets(host: string): number[] | null {
  let text = host.toLowerCase().replace(/%.*$/, '');
  if (!text.includes(':')) return null;
  const lastColon = text.lastIndexOf(':');
  const tail = text.slice(lastColon + 1);
  if (tail.includes('.')) {
    const v4 = ipv4Bytes(tail);
    if (!v4) return null;
    const high = ((v4[0] << 8) | v4[1]).toString(16);
    const low = ((v4[2] << 8) | v4[3]).toString(16);
    text = `${text.slice(0, lastColon + 1)}${high}:${low}`;
  }
  const halves = text.split('::');
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(':') : [];
  const rest = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  if (halves.length === 1 && head.length !== 8) return null;
  const missing = 8 - head.length - rest.length;
  if (missing < 0 || (halves.length === 2 && missing < 1)) return null;
  const parts = halves.length === 2 ? [...head, ...Array<string>(missing).fill('0'), ...rest] : head;
  if (parts.length !== 8 || parts.some((p) => !/^[0-9a-f]{1,4}$/.test(p))) return null;
  return parts.map((p) => parseInt(p, 16));
}

function embeddedBlocked(high: number, low: number): boolean {
  return blockedIpv4([high >> 8, high & 255, low >> 8, low & 255]);
}

function blockedIpv6(host: string): boolean {
  const h = ipv6Hextets(host);
  if (!h) return true;
  if (h.every((x) => x === 0)) return true;
  if (h.slice(0, 5).every((x) => x === 0)) {
    if (h[5] === 0 && h[6] === 0 && h[7] === 1) return true;
    // IPv4-mapped (::ffff:a.b.c.d) and IPv4-compatible (::a.b.c.d) forms.
    if (h[5] === 0xffff || h[5] === 0) return embeddedBlocked(h[6], h[7]);
  }
  // NAT64 (64:ff9b::/96), 6to4 (2002::/16), Teredo (2001::/32), documentation (2001:db8::/32).
  if (h[0] === 0x64 && h[1] === 0xff9b && h.slice(2, 6).every((x) => x === 0)) return embeddedBlocked(h[6], h[7]);
  if (h[0] === 0x2002) return embeddedBlocked(h[1], h[2]);
  if (h[0] === 0x2001 && (h[1] === 0 || h[1] === 0x0db8)) return true;
  if ((h[0] & 0xfe00) === 0xfc00) return true; // unique local fc00::/7
  if ((h[0] & 0xffc0) === 0xfe80 || (h[0] & 0xffc0) === 0xfec0) return true; // link-local and site-local
  return (h[0] & 0xff00) === 0xff00; // multicast
}

/** True when the address is local, private, reserved or a bare network name such as "router". */
export function isBlockedUrl(rawUrl: string): boolean {
  const host = hostOf(rawUrl);
  if (!host) return false;
  if (host.includes(':')) return blockedIpv6(host);
  const bytes = ipv4Bytes(host);
  if (bytes) return blockedIpv4(bytes);
  return !host.includes('.') || PRIVATE_SUFFIX.test(host);
}

/** True when an IP address string (IPv4 or IPv6, brackets allowed) is private, local or reserved. */
export function isBlockedAddress(address: string): boolean {
  const raw = address.trim().replace(/^\[|\]$/g, '');
  if (!raw) return true;
  if (raw.includes(':')) return blockedIpv6(raw);
  const bytes = ipv4Bytes(raw);
  return bytes ? blockedIpv4(bytes) : true;
}

/** Plain http:// to a public site becomes https://, so the request cannot be read or changed on the way. */
export const forceHttps = (url: string): string => url.replace(/^http:\/\//i, 'https://');

function schemeOf(rawUrl: string): string | null {
  const m = rawUrl.trim().match(/^([a-z][a-z0-9+.-]*):/i);
  return m ? m[1].toLowerCase() : null;
}

/** The scheme://host[:port] origin of a URL, in lower case, with default ports removed. Empty when there is none. */
export function originOf(rawUrl: string): string {
  const m = rawUrl.trim().match(/^([a-z][a-z0-9+.-]*):\/\/([^/?#]*)/i);
  if (!m) return '';
  const scheme = m[1].toLowerCase();
  const authority = m[2].slice(m[2].lastIndexOf('@') + 1).toLowerCase();
  const host = hostOf(rawUrl);
  if (!authority || !host) return '';
  const portMatch = authority.match(/:(\d+)$/);
  let port = portMatch ? portMatch[1] : '';
  if ((scheme === 'http' && port === '80') || (scheme === 'https' && port === '443')) port = '';
  const hostPart = host.includes(':') ? `[${host}]` : host;
  const portPart = port ? `:${port}` : '';
  return `${scheme}://${hostPart}${portPart}`;
}

/** True when both addresses have a scheme and share the same scheme, host and port. */
export function isSameOrigin(a: string, b: string): boolean {
  const left = originOf(a);
  return left !== '' && left === originOf(b);
}

/** Whether the browser may load this address: about:blank, or a public http(s) address. */
export function isAllowedBrowserNavigation(rawUrl: string): boolean {
  const url = rawUrl.trim();
  if (/^about:blank\/?$/i.test(url)) return true;
  if (schemeOf(url) !== 'http' && schemeOf(url) !== 'https') return false;
  const host = hostOf(url);
  return host !== null && host !== '' && !isBlockedUrl(url);
}

/** Checks a model or user supplied address: web scheme only, public host, https upgrade. */
export function validatePublicUrl(rawUrl: string): UrlSafetyResult {
  let url = rawUrl.trim();
  if (!url) return { allowed: false, code: 'empty', reason: 'The address is empty.' };
  if (url.startsWith('//')) url = `https:${url}`;
  const scheme = schemeOf(url);
  if (scheme && scheme !== 'http' && scheme !== 'https') {
    return { allowed: false, code: 'scheme', reason: 'Only web addresses (http or https) can be opened.' };
  }
  if (!scheme) url = `https://${url}`;
  url = forceHttps(url);
  const host = hostOf(url);
  if (!host) return { allowed: false, code: 'invalid', reason: 'That web address is not valid.' };
  if (isBlockedUrl(url)) {
    return { allowed: false, code: 'private', reason: 'That address is on a private network, so Atlantis cannot use it.' };
  }
  return { allowed: true, url };
}

/** True for a literal IPv4 or IPv6 host (no DNS lookup needed). */
export function isIpLiteralHost(host: string): boolean {
  return host.includes(':') || ipv4Bytes(host) !== null;
}

/**
 * Resolve a host name through DNS-over-HTTPS (Cloudflare, JSON answers) and return the raw A and AAAA answers.
 * The resolver is injectable so tests can run offline.
 */
export async function resolveHostAddresses(host: string, fetchImpl: typeof fetch = fetch, signal?: AbortSignal): Promise<string[]> {
  const found: string[] = [];
  for (const type of ['A', 'AAAA']) {
    const endpoint = `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(host)}&type=${type}`;
    const response = await fetchWithDeadline(endpoint, { headers: { accept: 'application/dns-json' }, signal }, { ms: DNS_DEADLINE_MS, fetchImpl });
    if (!response.ok) continue;
    const data = (await response.json()) as { Answer?: Array<{ type?: number; data?: string }> };
    for (const answer of data.Answer ?? []) {
      const kind = type === 'A' ? 1 : 28;
      if (answer.type === kind && typeof answer.data === 'string') found.push(answer.data);
    }
  }
  return found;
}

/** Address check plus (when enabled and available) DNS answers for the host. DNS lookup failure does not allow a private address. */
export async function checkUrlSafety(rawUrl: string, opts: Pick<UrlSafetyOptions, 'fetchImpl' | 'resolveDns'> = {},
  signal?: AbortSignal): Promise<UrlSafetyResult> {
  const base = validatePublicUrl(rawUrl);
  if (!base.allowed || !base.url) return base;
  const host = hostOf(base.url) ?? '';
  if (opts.resolveDns === false) return { ...base, dnsChecked: false };
  if (isIpLiteralHost(host)) return { ...base, addresses: [host], dnsChecked: false };
  const fetchImpl = opts.fetchImpl ?? fetch;
  try {
    const addresses = await resolveHostAddresses(host, fetchImpl, signal);
    const blocked = addresses.find((address) => isBlockedAddress(address));
    if (blocked) {
      return { allowed: false, code: 'dns', reason: `Blocked: ${host} resolves to a private or local address (${blocked}).`, addresses, dnsChecked: true };
    }
    return { ...base, addresses, dnsChecked: true };
  } catch (error) {
    // A caller that gave up must not go on to fetch the page unchecked.
    if (signal?.aborted) throw error;
    return { ...base, dnsChecked: false };
  }
}

/** Resolve a redirect Location against the page it came from. Returns an empty string when it cannot be read. */
export function resolveRedirectUrl(base: string, location: string): string {
  const target = location.trim();
  if (!target) return '';
  if (/^[a-z][a-z0-9+.-]*:/i.test(target)) return target;
  try {
    return new URL(target, base).toString();
  } catch {
    return '';
  }
}

type FetchResponse = Awaited<ReturnType<typeof fetch>>;

function redirectLocation(response: FetchResponse): string | null {
  try {
    return response.headers?.get?.('location') ?? null;
  } catch {
    return null;
  }
}

async function followBlindRedirect(url: string, init: RequestInit, fetchImpl: typeof fetch): Promise<FetchResponse> {
  // Some platforms hide redirect details in manual mode. Follow once and check where the request ended up.
  const response = await fetchImpl(url, { ...init, redirect: 'follow' });
  if (response.url && !isAllowedBrowserNavigation(response.url)) {
    throw new Error('Blocked: the page redirected to a private or local network address.');
  }
  return response;
}

async function allowHop(url: string, opts: UrlSafetyOptions, signal?: AbortSignal): Promise<void> {
  if (opts.resolveDns === false) return;
  const checked = await checkUrlSafety(url, { fetchImpl: opts.fetchImpl }, signal);
  if (!checked.allowed) throw new Error(checked.reason ?? 'Blocked web address.');
}

function validatedNextHop(current: string, location: string): string {
  const next = resolveRedirectUrl(current, location);
  const checked = validatePublicUrl(next);
  if (!checked.allowed || !checked.url) {
    throw new Error(`Blocked: the page redirected to ${next || 'an unreadable address'} (${checked.reason ?? 'not a public web address'}).`);
  }
  return checked.url;
}

/**
 * Fetch a public web address and check every redirect hop. Refuses private and local targets at each hop and after
 * the request ends. `fetchImpl` is injectable for tests.
 */
export async function fetchPublicUrl(rawUrl: string, init: RequestInit = {}, opts: UrlSafetyOptions = {}): Promise<FetchResponse> {
  const rawFetch = opts.fetchImpl ?? fetch;
  // Callers that bring their own cancel signal keep their own limit; the rest get the default one.
  const fetchImpl: typeof fetch = init.signal ? rawFetch
    : (((u: string, i?: RequestInit) => fetchWithDeadline(u, i, { fetchImpl: rawFetch })) as typeof fetch);
  const maxHops = opts.maxHops ?? 5;
  const first = validatePublicUrl(rawUrl);
  if (!first.allowed || !first.url) throw new Error(first.reason ?? 'Blocked web address.');
  let current = first.url;
  for (let hop = 0; hop <= maxHops; hop++) {
    await allowHop(current, opts, init.signal ?? undefined);
    const response = await fetchImpl(current, { ...init, redirect: 'manual' });
    const isRedirect = response.status >= 300 && response.status < 400;
    const location = isRedirect ? redirectLocation(response) : null;
    if (!isRedirect) {
      if (response.status === 0) return followBlindRedirect(current, init, fetchImpl);
      if (response.url && !isAllowedBrowserNavigation(response.url)) {
        throw new Error('Blocked: the page redirected to a private or local network address.');
      }
      return response;
    }
    if (!location) return followBlindRedirect(current, init, fetchImpl);
    if (hop === maxHops) throw new Error('The page redirected too many times, so Atlantis stopped.');
    current = validatedNextHop(current, location);
  }
  throw new Error('The page redirected too many times, so Atlantis stopped.');
}

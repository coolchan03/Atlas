/**
 * Reverse engineering helpers, all done in code so a small model does not guess:
 * - har_endpoints: the API a web app calls, read from a HAR file saved from the browser's network tab (method, path with ids
 *   folded into {id}, query keys, body keys, status codes, response shape);
 * - decode: what an opaque string is (JWT, base64, hex, URL-encoded, Unix time) and its decoded form; a JWT is read, never verified;
 * - json_types: TypeScript types for a JSON sample;
 * - file_info: what a file is from its first bytes, and the readable strings in it (like the `strings` program).
 * Nothing is sent anywhere. Only the person's own files and text are read.
 */
import type { ToolDefinition } from '../services/tools/types';

type Har = { log?: { entries?: HarEntry[] } };
type HarEntry = { request?: { method?: string; url?: string; postData?: { text?: string; mimeType?: string } }; response?: { status?: number; content?: { text?: string; mimeType?: string; encoding?: string } } };

const ID_SEGMENT = /^(\d+|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-f]{16,}|(?=[\w-]*\d)[A-Za-z0-9_-]{20,})$/i; // a long token counts as an id only with a digit in it, so long words stay
const STATIC = /\.(js|mjs|css|png|jpe?g|gif|svg|webp|ico|woff2?|ttf|map|mp4|webm)(\?|$)/i;

/** A path with ids, long hashes and uuids folded into {id}, so calls to the same endpoint group together. */
export function pathPattern(pathname: string): string {
  return pathname.split('/').map((seg) => (seg && ID_SEGMENT.test(seg) ? '{id}' : seg)).join('/') || '/';
}

/** The shape of a JSON value as a short string: {a: string, b: number[]}. Deep values are cut at `depth`. */
export function shapeOf(value: unknown, depth = 3): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return value.length ? `${shapeOf(value[0], depth)}[]` : 'unknown[]';
  if (typeof value === 'object') {
    if (depth <= 0) return 'object';
    const keys = Object.keys(value as object).slice(0, 12);
    const more = Object.keys(value as object).length > keys.length ? ', ...' : '';
    return `{${keys.map((k) => `${k}: ${shapeOf((value as Record<string, unknown>)[k], depth - 1)}`).join(', ')}${more}}`;
  }
  return typeof value;
}

const tryJson = (text: string | undefined): unknown => { try { return text ? JSON.parse(text) : undefined; } catch { return undefined; } };

export type Endpoint = { method: string; host: string; path: string; calls: number; statuses: number[]; query: string[]; body: string | null; response: string | null };

/** The API calls in a HAR file, grouped by method, host and path pattern. Pictures, scripts and styles are left out. */
export function harEndpoints(har: Har): Endpoint[] {
  const groups = new Map<string, Endpoint>();
  for (const e of har.log?.entries ?? []) {
    const raw = e.request?.url;
    if (!raw || STATIC.test(raw)) continue;
    let url: URL;
    try { url = new URL(raw); } catch { continue; }
    const method = (e.request?.method || 'GET').toUpperCase();
    const key = `${method} ${url.host}${pathPattern(url.pathname)}`;
    const g = groups.get(key) ?? { method, host: url.host, path: pathPattern(url.pathname), calls: 0, statuses: [], query: [], body: null, response: null };
    g.calls += 1;
    const st = e.response?.status;
    if (typeof st === 'number' && !g.statuses.includes(st)) g.statuses.push(st);
    url.searchParams.forEach((_v, k) => { if (!g.query.includes(k)) g.query.push(k); });
    const body = tryJson(e.request?.postData?.text);
    if (!g.body && body !== undefined) g.body = shapeOf(body);
    const content = e.response?.content;
    const text = content?.encoding === 'base64' ? undefined : content?.text;
    const resp = tryJson(text);
    if (!g.response && resp !== undefined) g.response = shapeOf(resp);
    groups.set(key, g);
  }
  return [...groups.values()].sort((a, b) => b.calls - a.calls);
}

export function formatEndpoints(list: Endpoint[]): string {
  if (!list.length) return 'No API calls were found in that HAR file (pictures, scripts and styles are left out).';
  return list.slice(0, 60).map((g) => {
    const parts = [`${g.method} https://${g.host}${g.path}  (${g.calls} call${g.calls > 1 ? 's' : ''}, status ${g.statuses.join('/') || '?'})`];
    if (g.query.length) parts.push(`  query: ${g.query.join(', ')}`);
    if (g.body) parts.push(`  body: ${g.body}`);
    if (g.response) parts.push(`  response: ${g.response}`);
    return parts.join('\n');
  }).join('\n') + (list.length > 60 ? `\n${list.length - 60} more endpoints left out.` : '');
}

const B64 = /^[A-Za-z0-9+/_-]+={0,2}$/;
function b64Decode(s: string): string | null {
  try {
    const norm = s.replace(/-/g, '+').replace(/_/g, '/');
    const padded = norm + '='.repeat((4 - (norm.length % 4)) % 4);
    const bin = typeof atob === 'function' ? atob(padded) : Buffer.from(padded, 'base64').toString('binary');
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch { return null; }
}
const printable = (s: string) => !/[\u0000-\u0008\u000e-\u001f]/.test(s);

function readJwt(s: string): string | null {
  const jwt = s.split('.');
  if (jwt.length !== 3 || !jwt.every((p) => B64.test(p))) return null;
  const head = b64Decode(jwt[0]);
  const body = b64Decode(jwt[1]);
  const claims = body ? tryJson(body) as Record<string, unknown> | undefined : undefined;
  if (!head || !body || !tryJson(head) || !claims) return null;
  const exp = typeof claims.exp === 'number' ? ` Expires ${new Date(claims.exp * 1000).toISOString()}.` : '';
  return `JWT (read, not verified). Header: ${head}\nPayload: ${body}.${exp}`;
}

function readHex(s: string): string[] {
  const hex = s.replace(/^0x/i, '');
  if (!/^[0-9a-f]+$/i.test(hex) || hex.length % 2 !== 0 || s.length < 4) return [];
  const out: string[] = [];
  const text = hex.match(/../g)!.map((h) => String.fromCharCode(parseInt(h, 16))).join('');
  if (printable(text)) out.push(`Hex text: ${text}`);
  if (hex.length <= 16) out.push(`Hex number: ${parseInt(hex, 16)}`);
  return out;
}

function readUrlEncoded(s: string): string | null {
  if (!/%[0-9a-f]{2}/i.test(s)) return null;
  try { return `URL-decoded: ${decodeURIComponent(s)}`; } catch { return null; }
}

/** What an opaque string is, decoded. Several readings are listed when more than one fits. */
export function decodeString(input: string): string {
  const s = input.trim();
  const out: string[] = [];
  const jwt = readJwt(s);
  if (jwt) out.push(jwt);
  if (/^\d{10}(\d{3})?$/.test(s)) out.push(`Unix time: ${new Date(Number(s) * (s.length === 10 ? 1000 : 1)).toISOString()}`);
  out.push(...readHex(s));
  if (!out.length && s.length >= 8 && B64.test(s)) {
    const text = b64Decode(s);
    if (text && printable(text)) out.push(`Base64 text: ${text.slice(0, 4000)}`);
  }
  const url = readUrlEncoded(s);
  if (url) out.push(url);
  return out.length ? out.join('\n') : 'Not a JWT, base64, hex, URL-encoded text or Unix time that decodes to readable text.';
}

/** TypeScript interfaces for a JSON sample. Nested objects get their own interface, named from their key. */
export function jsonToTypes(sample: unknown, root = 'Root'): string {
  const decls: string[] = [];
  const name = (k: string) => k.replace(/(^|[^a-zA-Z0-9])([a-zA-Z0-9])/g, (_m, _p, c: string) => c.toUpperCase()).replace(/^\d/, '_$&') || 'Item';
  const typeOf = (v: unknown, key: string): string => {
    if (v === null) return 'null';
    if (Array.isArray(v)) return v.length ? `${typeOf(v[0], key.replace(/s$/, ''))}[]` : 'unknown[]';
    if (typeof v === 'object') return declare(v as Record<string, unknown>, name(key));
    return typeof v;
  };
  const declare = (obj: Record<string, unknown>, n: string): string => {
    const lines = Object.entries(obj).map(([k, v]) => `  ${/^[A-Za-z_$][\w$]*$/.test(k) ? k : JSON.stringify(k)}: ${typeOf(v, k)};`);
    decls.push(`interface ${n} {\n${lines.join('\n')}\n}`);
    return n;
  };
  const top = typeOf(sample, root);
  if (!decls.length) return `type ${root} = ${top};`;
  if (top !== root) decls.push(`type ${root} = ${top};`);
  return decls.join('\n\n');
}

const MAGIC: Array<[string, string]> = [
  ['89504e47', 'PNG image'], ['ffd8ff', 'JPEG image'], ['47494638', 'GIF image'], ['25504446', 'PDF document'],
  ['504b0304', 'ZIP archive (also docx, xlsx, apk, jar)'], ['7f454c46', 'ELF program (Linux, Android native library)'],
  ['4d5a', 'Windows program or DLL (PE)'], ['cafebabe', 'Java class or Mach-O fat binary'], ['6465780a', 'Android DEX bytecode'],
  ['1f8b', 'gzip data'], ['53514c69746520666f726d6174', 'SQLite database'], ['52494646', 'RIFF (WAV, AVI, WebP)'],
  ['00000018667479', 'MP4 video'], ['00000020667479', 'MP4 video'], ['47475546', 'GGUF model file'], ['0061736d', 'WebAssembly module'],
];

/** The file type from its first bytes, and the runs of 6 or more readable characters (at most 200). */
export function fileInfo(bytes: Uint8Array): string {
  const hex = Array.from(bytes.slice(0, 16), (b) => b.toString(16).padStart(2, '0')).join('');
  const kind = MAGIC.find(([m]) => hex.startsWith(m))?.[1] ?? 'unknown type';
  const strings: string[] = [];
  let cur = '';
  for (const b of bytes) {
    if (b >= 0x20 && b < 0x7f) cur += String.fromCharCode(b);
    else { if (cur.length >= 6) strings.push(cur); cur = ''; }
    if (strings.length >= 200) break;
  }
  if (cur.length >= 6 && strings.length < 200) strings.push(cur);
  return `Type: ${kind} (first bytes ${hex}).\nReadable strings (${strings.length}${strings.length >= 200 ? ', cut' : ''}):\n${strings.join('\n') || '(none)'}`;
}

export const REVERSE_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'reverse_engineer', name: 'reverse_engineer', displayName: 'Reverse engineering helpers', icon: 'search',
    description: 'Work out how something is built, in code, without guessing. action: har_endpoints (path = a .har file saved from a browser network tab: lists the API endpoints, query keys, body and response shapes), decode (text = a token or opaque string: JWT, base64, hex, URL-encoded, Unix time), json_types (text = JSON sample: TypeScript types), file_info (path = any file: its type from its first bytes and the readable strings in it). Only the person\'s own files and text.',
    parameters: {
      action: { type: 'string', description: 'har_endpoints, decode, json_types or file_info', required: true, enum: ['har_endpoints', 'decode', 'json_types', 'file_info'] },
      path: { type: 'string', description: 'File path for har_endpoints and file_info' },
      text: { type: 'string', description: 'Text for decode and json_types' },
    },
  },
];

const MAX_HAR = 30 * 1024 * 1024;

export async function runReverseTool(args: Record<string, unknown>): Promise<string> {
  const action = String(args.action ?? '');
  const text = typeof args.text === 'string' ? args.text : '';
  if (action === 'decode') return text.trim() ? decodeString(text) : 'Give the text to decode.';
  if (action === 'json_types') {
    const v = tryJson(text);
    return v === undefined ? 'That is not valid JSON.' : jsonToTypes(v);
  }
  const path = typeof args.path === 'string' ? args.path.trim() : '';
  if (!path) return 'Give the file path.';
  const RNFS = (require('react-native-fs') as { default?: any }).default ?? require('react-native-fs');
  const { resolvePath } = require('../atlasTools/deviceTools') as typeof import('../atlasTools/deviceTools');
  const real = await resolvePath(path);
  if (!(await RNFS.exists(real))) return `File not found: ${path}`;
  if (action === 'har_endpoints') {
    const st = await RNFS.stat(real);
    if (Number(st.size) > MAX_HAR) return 'That HAR file is over 30 MB. Save a smaller one (filter the network tab to Fetch/XHR first).';
    const har = tryJson(await RNFS.readFile(real, 'utf8')) as Har | undefined;
    if (!har?.log) return 'That is not a HAR file. In the browser: network tab, right click, Save all as HAR.';
    return formatEndpoints(harEndpoints(har));
  }
  if (action === 'file_info') {
    const b64: string = await RNFS.read(real, 64 * 1024, 0, 'base64');
    const bin = typeof atob === 'function' ? atob(b64) : Buffer.from(b64, 'base64').toString('binary');
    return fileInfo(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
  }
  return 'The action must be har_endpoints, decode, json_types or file_info.';
}

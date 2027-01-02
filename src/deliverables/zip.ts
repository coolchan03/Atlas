/* eslint-disable complexity, no-bitwise -- ZIP binary format needs bit masks, shifts and CRC32; the parser checks every bound before slicing. */
/**
 * Small, safe ZIP reader/writer for Office files and site exports. It keeps untouched entries' compressed bytes
 * exactly as they were and replaces only patched parts. It rejects unsafe paths, encryption, ZIP64, unsupported
 * compression and oversized archives before unpacking anything.
 */

export interface ZipLimits {
  maxCompressedBytes: number;
  maxEntries: number;
  maxEntryUncompressed: number;
  maxTotalUncompressed: number;
}

export const DEFAULT_ZIP_LIMITS: ZipLimits = {
  maxCompressedBytes: 60 * 1024 * 1024,
  maxEntries: 4096,
  maxEntryUncompressed: 20 * 1024 * 1024,
  maxTotalUncompressed: 80 * 1024 * 1024,
};

export class ZipError extends Error {
  code: 'malformed' | 'unsafe-path' | 'unsupported' | 'oversize' | 'damaged';
  constructor(code: ZipError['code'], message: string) {
    super(message);
    this.name = 'ZipError';
    this.code = code;
  }
}

export interface ZipEntry {
  name: string;
  method: 0 | 8;
  flags: number;
  crc32: number;
  compressedSize: number;
  uncompressedSize: number;
  /** Compressed bytes as stored in the archive. */
  raw: Uint8Array;
}

const SIG_LOCAL = 0x04034b50;
const SIG_CENTRAL = 0x02014b50;
const SIG_EOCD = 0x06054b50;

const LIMITS_FOR = (partial?: Partial<ZipLimits>): ZipLimits => ({ ...DEFAULT_ZIP_LIMITS, ...(partial ?? {}) });

export function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i += 1) {
    crc ^= data[i];
    for (let b = 0; b < 8; b += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function utf8Encode(text: string): Uint8Array {
  const out: number[] = [];
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    if (code <= 0x7f) out.push(code);
    else if (code <= 0x7ff) out.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    else if (code <= 0xffff) out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    else out.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 0x3f), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
  }
  return Uint8Array.from(out);
}

export function utf8Decode(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length;) {
    const first = bytes[i];
    let code = 0xfffd;
    let take = 1;
    if (first < 0x80) { code = first; take = 1; }
    else if ((first & 0xe0) === 0xc0 && i + 1 < bytes.length) { code = ((first & 0x1f) << 6) | (bytes[i + 1] & 0x3f); take = 2; }
    else if ((first & 0xf0) === 0xe0 && i + 2 < bytes.length) { code = ((first & 0x0f) << 12) | ((bytes[i + 1] & 0x3f) << 6) | (bytes[i + 2] & 0x3f); take = 3; }
    else if ((first & 0xf8) === 0xf0 && i + 3 < bytes.length) { code = ((first & 0x07) << 18) | ((bytes[i + 1] & 0x3f) << 12) | ((bytes[i + 2] & 0x3f) << 6) | (bytes[i + 3] & 0x3f); take = 4; }
    out += code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff) ? '\ufffd' : String.fromCodePoint(code);
    i += take;
  }
  return out;
}

function u16(bytes: Uint8Array, at: number): number {
  return (bytes[at] | (bytes[at + 1] << 8)) & 0xffff;
}

function u32(bytes: Uint8Array, at: number): number {
  return (bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16) | (bytes[at + 3] << 24)) >>> 0;
}

function safeEntryName(name: string): string {
  if (!name || name.includes('\0')) throw new ZipError('unsafe-path', 'The ZIP has an empty or invalid file name.');
  if (name.includes('\\') || name.startsWith('/') || /^[A-Za-z]:/.test(name)) throw new ZipError('unsafe-path', 'The ZIP has an unsafe file name.');
  const directory = name.endsWith('/');
  const core = directory ? name.slice(0, -1) : name;
  if (!core) throw new ZipError('unsafe-path', 'The ZIP has an empty or invalid folder name.');
  const parts = core.split('/');
  if (parts.some((part) => part === '..')) throw new ZipError('unsafe-path', 'The ZIP has an unsafe path (parent folder).');
  if (parts.some((part) => part === '' || part === '.')) throw new ZipError('unsafe-path', 'The ZIP has an unsafe or unclear path.');
  return name;
}

function findEocd(bytes: Uint8Array): number {
  const start = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= start; i -= 1) {
    if (u32(bytes, i) !== SIG_EOCD) continue;
    const comment = u16(bytes, i + 20);
    if (i + 22 + comment === bytes.length) return i;
  }
  throw new ZipError('malformed', 'This is not a readable ZIP file. Nothing was changed.');
}

/** Lists archive entries with their raw compressed bytes; does not inflate anything. */
export function parseZip(input: Uint8Array, limitOverrides?: Partial<ZipLimits>): ZipEntry[] {
  const limits = LIMITS_FOR(limitOverrides);
  if (!(input instanceof Uint8Array)) throw new ZipError('malformed', 'The ZIP data is missing.');
  if (input.length > limits.maxCompressedBytes) throw new ZipError('oversize', 'The ZIP is too large to edit safely.');
  if (input.length < 22) throw new ZipError('malformed', 'This is not a readable ZIP file. Nothing was changed.');
  const eocd = findEocd(input);
  const disk = u16(input, eocd + 4);
  const cdDisk = u16(input, eocd + 6);
  const entriesDisk = u16(input, eocd + 8);
  const entriesTotal = u16(input, eocd + 10);
  const cdSize = u32(input, eocd + 12);
  const cdOffset = u32(input, eocd + 16);
  if (disk !== 0 || cdDisk !== 0 || entriesDisk !== entriesTotal) throw new ZipError('unsupported', 'Multi-part ZIP files are not supported.');
  if (entriesTotal === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) throw new ZipError('unsupported', 'ZIP64 archives are not supported for editing.');
  if (entriesTotal > limits.maxEntries) throw new ZipError('oversize', 'The ZIP has too many files to edit safely.');
  if (cdOffset + cdSize > input.length) throw new ZipError('malformed', 'The ZIP central folder is cut short.');
  const entries: ZipEntry[] = [];
  const seen = new Set<string>();
  let totalUncompressed = 0;
  let pos = cdOffset;
  for (let i = 0; i < entriesTotal; i += 1) {
    if (pos + 46 > input.length || u32(input, pos) !== SIG_CENTRAL) throw new ZipError('malformed', 'The ZIP central folder is damaged.');
    const flags = u16(input, pos + 8);
    const method = u16(input, pos + 10);
    const crc = u32(input, pos + 16);
    const compressedSize = u32(input, pos + 20);
    const uncompressedSize = u32(input, pos + 24);
    const nameLen = u16(input, pos + 28);
    const extraLen = u16(input, pos + 30);
    const commentLen = u16(input, pos + 32);
    const localOffset = u32(input, pos + 42);
    if (pos + 46 + nameLen + extraLen + commentLen > input.length) throw new ZipError('malformed', 'A ZIP file record is cut short.');
    if (flags & 0x0001) throw new ZipError('unsupported', 'Password-protected ZIP files are not supported.');
    if (method !== 0 && method !== 8) throw new ZipError('unsupported', 'The ZIP uses a compression method this editor cannot read.');
    const name = safeEntryName(utf8Decode(input.subarray(pos + 46, pos + 46 + nameLen)));
    if (seen.has(name)) throw new ZipError('malformed', 'The ZIP has two files with the same name.');
    seen.add(name);
    if (compressedSize > limits.maxCompressedBytes) throw new ZipError('oversize', 'A file inside the ZIP is too large to edit safely.');
    if (uncompressedSize > limits.maxEntryUncompressed) throw new ZipError('oversize', 'A file inside the ZIP unpacks to more than the safe limit.');
    totalUncompressed += uncompressedSize;
    if (totalUncompressed > limits.maxTotalUncompressed) throw new ZipError('oversize', 'The unpacked ZIP is larger than the safe limit.');
    if (localOffset + 30 > input.length || u32(input, localOffset) !== SIG_LOCAL) throw new ZipError('malformed', 'A file entry in the ZIP is damaged.');
    const localFlags = u16(input, localOffset + 6);
    if (localFlags & 0x0001) throw new ZipError('unsupported', 'Password-protected ZIP files are not supported.');
    const localNameLen = u16(input, localOffset + 26);
    const localExtraLen = u16(input, localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    if (dataStart + compressedSize > cdOffset) throw new ZipError('malformed', 'A file in the ZIP runs past the archive data.');
    if (method === 0 && compressedSize !== uncompressedSize) throw new ZipError('malformed', 'A stored file in the ZIP has the wrong size.');
    entries.push({ name, method, flags, crc32: crc, compressedSize, uncompressedSize, raw: input.slice(dataStart, dataStart + compressedSize) });
    pos += 46 + nameLen + extraLen + commentLen;
  }
  if (pos > cdOffset + cdSize) throw new ZipError('malformed', 'The ZIP central folder does not match its header.');
  return entries;
}

function inflate(entry: ZipEntry, limits: ZipLimits): Uint8Array {
  if (entry.method === 0) return entry.raw.slice();
  let pako: { Inflate?: new (options: { raw: boolean }) => { onData?: (chunk: Uint8Array) => void; err?: number; msg?: string; push: (data: Uint8Array, final?: boolean) => boolean } };
  try { pako = require('pako'); } catch { throw new ZipError('unsupported', 'ZIP decompression is not available in this build.'); }
  const Inflate = pako.Inflate;
  if (!Inflate) throw new ZipError('unsupported', 'ZIP decompression is not available in this build.');
  const inflator = new Inflate({ raw: true });
  const chunks: Uint8Array[] = [];
  let total = 0;
  inflator.onData = (chunk: Uint8Array) => {
    total += chunk.length;
    if (total > limits.maxEntryUncompressed) throw new ZipError('oversize', 'A file inside the ZIP unpacks to more than the safe limit.');
    chunks.push(chunk);
  };
  const ok = inflator.push(entry.raw, true);
  if (!ok || inflator.err) throw new ZipError('damaged', `A file inside the ZIP could not be unpacked: ${inflator.msg || 'damaged data'}.`);
  if (total !== entry.uncompressedSize) throw new ZipError('damaged', 'A file inside the ZIP has the wrong unpacked size.');
  return joinBytes(chunks, total);
}

function joinBytes(chunks: Uint8Array[], total?: number): Uint8Array {
  const length = total ?? chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const out = new Uint8Array(length);
  let at = 0;
  for (const chunk of chunks) { out.set(chunk, at); at += chunk.length; }
  return out;
}

export function readZipEntry(input: Uint8Array, entry: ZipEntry, limitOverrides?: Partial<ZipLimits>): Uint8Array {
  const limits = LIMITS_FOR(limitOverrides);
  const data = inflate(entry, limits);
  if (data.length !== entry.uncompressedSize) throw new ZipError('damaged', 'A file inside the ZIP has the wrong unpacked size.');
  if (crc32(data) !== entry.crc32) throw new ZipError('damaged', 'A file inside the ZIP failed its checksum. Nothing was changed.');
  return data;
}

export function readZipText(input: Uint8Array, name: string, limitOverrides?: Partial<ZipLimits>): string {
  const entries = parseZip(input, limitOverrides);
  const entry = entries.find((item) => item.name === name);
  if (!entry) throw new ZipError('malformed', `The ZIP has no part named ${name}.`);
  return utf8Decode(readZipEntry(input, entry, limitOverrides));
}

/** Reads every text part in the archive. Other entries are left compressed and unread. */
export function readZipTexts(input: Uint8Array, names: string[], limitOverrides?: Partial<ZipLimits>): Record<string, string> {
  const entries = parseZip(input, limitOverrides);
  const out: Record<string, string> = {};
  for (const name of names) {
    const entry = entries.find((item) => item.name === name);
    if (entry) out[name] = utf8Decode(readZipEntry(input, entry, limitOverrides));
  }
  return out;
}

function writeU16(out: Uint8Array, at: number, value: number): void {
  out[at] = value & 0xff;
  out[at + 1] = (value >>> 8) & 0xff;
}

function writeU32(out: Uint8Array, at: number, value: number): void {
  out[at] = value & 0xff;
  out[at + 1] = (value >>> 8) & 0xff;
  out[at + 2] = (value >>> 16) & 0xff;
  out[at + 3] = (value >>> 24) & 0xff;
}

interface BuiltEntry { name: Uint8Array; method: 0 | 8; flags: number; crc: number; compressed: Uint8Array; uncompressedSize: number; }

function writeArchive(items: BuiltEntry[]): Uint8Array {
  if (items.length > 0xffff) throw new ZipError('oversize', 'The ZIP has too many files to write.');
  const localParts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const item of items) {
    const local = new Uint8Array(30 + item.name.length + item.compressed.length);
    writeU32(local, 0, SIG_LOCAL);
    writeU16(local, 4, 20);
    writeU16(local, 6, item.flags);
    writeU16(local, 8, item.method);
    writeU16(local, 10, 0);
    writeU16(local, 12, 0);
    writeU32(local, 14, item.crc);
    writeU32(local, 18, item.compressed.length);
    writeU32(local, 22, item.uncompressedSize);
    writeU16(local, 26, item.name.length);
    writeU16(local, 28, 0);
    local.set(item.name, 30);
    local.set(item.compressed, 30 + item.name.length);
    localParts.push(local);
    const cd = new Uint8Array(46 + item.name.length);
    writeU32(cd, 0, SIG_CENTRAL);
    writeU16(cd, 4, 20);
    writeU16(cd, 6, 20);
    writeU16(cd, 8, item.flags);
    writeU16(cd, 10, item.method);
    writeU16(cd, 12, 0);
    writeU16(cd, 14, 0);
    writeU32(cd, 16, item.crc);
    writeU32(cd, 20, item.compressed.length);
    writeU32(cd, 24, item.uncompressedSize);
    writeU16(cd, 28, item.name.length);
    writeU16(cd, 30, 0);
    writeU16(cd, 32, 0);
    writeU16(cd, 34, 0);
    writeU16(cd, 36, 0);
    writeU32(cd, 38, 0);
    writeU32(cd, 42, offset);
    cd.set(item.name, 46);
    central.push(cd);
    offset += local.length;
  }
  const centralSize = central.reduce((sum, part) => sum + part.length, 0);
  const eocd = new Uint8Array(22);
  writeU32(eocd, 0, SIG_EOCD);
  writeU16(eocd, 4, 0);
  writeU16(eocd, 6, 0);
  writeU16(eocd, 8, items.length);
  writeU16(eocd, 10, items.length);
  writeU32(eocd, 12, centralSize);
  writeU32(eocd, 16, offset);
  writeU16(eocd, 20, 0);
  const out = new Uint8Array(offset + centralSize + 22);
  let at = 0;
  for (const part of [...localParts, ...central, eocd]) { out.set(part, at); at += part.length; }
  return out;
}

function storedEntry(name: string, data: Uint8Array): BuiltEntry {
  return { name: utf8Encode(safeEntryName(name)), method: 0, flags: 0x0800, crc: crc32(data), compressed: data, uncompressedSize: data.length };
}

function deflatedEntry(name: string, data: Uint8Array): BuiltEntry {
  let pako: { deflateRaw?: (input: Uint8Array) => Uint8Array };
  try { pako = require('pako'); } catch { throw new ZipError('unsupported', 'ZIP compression is not available in this build.'); }
  if (!pako.deflateRaw) throw new ZipError('unsupported', 'ZIP compression is not available in this build.');
  const compressed = pako.deflateRaw(data);
  return { name: utf8Encode(safeEntryName(name)), method: 8, flags: 0x0800, crc: crc32(data), compressed, uncompressedSize: data.length };
}

/** Builds a safe archive. By default entries are stored; `compress: true` deflates them with the installed pako. */
export function buildZip(files: Record<string, string | Uint8Array>, options: { compress?: boolean } = {}): Uint8Array {
  const names = Object.keys(files).map((name) => safeEntryName(name));
  if (new Set(names).size !== names.length) throw new ZipError('unsafe-path', 'The ZIP has duplicate file names.');
  const items = Object.entries(files).map(([name, content]) => {
    const data = typeof content === 'string' ? utf8Encode(content) : content;
    return options.compress ? deflatedEntry(name, data) : storedEntry(name, data);
  });
  return writeArchive(items);
}

/**
 * Returns a new archive where only the named entries are replaced. All other entries keep their compressed
 * bytes, order and metadata. A patch for a missing part is rejected instead of silently adding a new part.
 */
export function patchZip(input: Uint8Array, patches: Record<string, string | Uint8Array>, limitOverrides?: Partial<ZipLimits>): { bytes: Uint8Array; changed: string[] } {
  const limits = LIMITS_FOR(limitOverrides);
  const entries = parseZip(input, limits);
  const names = Object.keys(patches);
  if (!names.length) throw new ZipError('malformed', 'No changes were given.');
  const byName = new Map(entries.map((entry) => [entry.name, entry]));
  for (const name of names) {
    safeEntryName(name);
    if (!byName.has(name)) throw new ZipError('malformed', `The file has no part named ${name}.`);
  }
  const items: BuiltEntry[] = entries.map((entry) => {
    if (!(entry.name in patches)) {
      return { name: utf8Encode(entry.name), method: entry.method, flags: entry.flags & ~0x0008, crc: entry.crc32, compressed: entry.raw, uncompressedSize: entry.uncompressedSize };
    }
    const content = patches[entry.name];
    const data = typeof content === 'string' ? utf8Encode(content) : content;
    if (data.length > limits.maxEntryUncompressed) throw new ZipError('oversize', 'The edited part is larger than the safe limit.');
    return storedEntry(entry.name, data);
  });
  const total = items.reduce((sum, item) => sum + item.uncompressedSize, 0);
  if (total > limits.maxTotalUncompressed) throw new ZipError('oversize', 'The edited ZIP would be larger than the safe limit.');
  return { bytes: writeArchive(items), changed: names };
}

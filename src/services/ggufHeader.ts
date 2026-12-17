/**
 * Reads the few architecture numbers a GGUF file keeps in its header (trained context length, layers, attention heads, head
 * sizes) without loading the model, so the memory check and the automatic context size can use the model's real shape.
 *
 * Why: before this, the conversation memory (KV cache) was guessed as a fixed share of the file size per 1K tokens
 * (llmSafetyChecks.ts). That guess is off by a factor either way: ~3-6x too high for grouped-query models (Llama 3, Qwen,
 * Mistral), which shrank the context for no reason, and ~2.5x too low for models without it (Phi-3 mini), which let a load
 * run out of memory. The header has the exact figures.
 *
 * The parser is pure and never throws. Only the header's first bytes are read; the model architecture keys come before the
 * tokenizer lists in files written by llama.cpp's converter, so a short read is enough. If anything is missing the callers keep
 * the old estimate.
 */
import RNFS from 'react-native-fs';
import { fromBase64 } from '../atlasVoice/wavTrim';

export interface GgufArch {
  arch: string;
  contextLength?: number;
  blockCount?: number;
  embeddingLength?: number;
  headCount?: number | number[];
  headCountKv?: number | number[];
  keyLength?: number;
  valueLength?: number;
  /** Set for multi-head latent attention (DeepSeek 2/3 style): its cache has another shape, so no estimate is made from heads. */
  kvLoraRank?: number;
}

/** How many bytes of the header are read. The architecture keys sit well inside this in every converter-written file. */
export const GGUF_HEADER_READ_BYTES = 256 * 1024;

const T = { U8: 0, I8: 1, U16: 2, I16: 3, U32: 4, I32: 5, F32: 6, BOOL: 7, STRING: 8, ARRAY: 9, U64: 10, I64: 11, F64: 12 } as const;
const FIXED_SIZE: Record<number, number> = { 0: 1, 1: 1, 2: 2, 3: 2, 4: 4, 5: 4, 6: 4, 7: 1, 10: 8, 11: 8, 12: 8 };
const TWO_32 = 2 ** 32;

type ReadValue = { ok: boolean; value?: number | number[] | string };
const found = (v: number | string | null): ReadValue => (v === null ? { ok: false } : { ok: true, value: v });

class Reader {
  pos = 0;
  constructor(private readonly view: DataView) {}
  has(n: number): boolean { return this.pos + n <= this.view.byteLength; }
  u32(): number { const v = this.view.getUint32(this.pos, true); this.pos += 4; return v; }
  u64(): number { const lo = this.view.getUint32(this.pos, true); const hi = this.view.getUint32(this.pos + 4, true); this.pos += 8; return hi * TWO_32 + lo; }
  str(): string | null {
    if (!this.has(8)) return null;
    const len = this.u64();
    if (len > 65536 || !this.has(len)) return null;
    let s = '';
    for (let i = 0; i < len; i++) s += String.fromCharCode(this.view.getUint8(this.pos + i));
    this.pos += len;
    return s;
  }
  /** One scalar as a number; null for a type that is not a number. */
  num(type: number): number | null {
    const size = FIXED_SIZE[type];
    if (size === undefined || !this.has(size)) return null;
    const at = this.pos;
    this.pos += size;
    switch (type) {
      case T.U8: case T.BOOL: return this.view.getUint8(at);
      case T.I8: return this.view.getInt8(at);
      case T.U16: return this.view.getUint16(at, true);
      case T.I16: return this.view.getInt16(at, true);
      case T.U32: return this.view.getUint32(at, true);
      case T.I32: return this.view.getInt32(at, true);
      case T.F32: return this.view.getFloat32(at, true);
      case T.F64: return this.view.getFloat64(at, true);
      default: return this.view.getUint32(at + 4, true) * TWO_32 + this.view.getUint32(at, true); // u64 / i64 (non-negative here)
    }
  }
  /** Skips (or reads, for small numeric arrays) one value. Returns false when the buffer ends first. */
  value(type: number): ReadValue {
    if (type === T.STRING) return found(this.str());
    return type === T.ARRAY ? this.array() : found(this.num(type));
  }
  private array(): ReadValue {
    if (!this.has(12)) return { ok: false };
    const itemType = this.u32();
    const count = this.u64();
    const size = FIXED_SIZE[itemType];
    if (size !== undefined) {
      if (!this.has(size * count)) return { ok: false };
      if (count > 1024) { this.pos += size * count; return { ok: true }; }
      const items: number[] = [];
      for (let i = 0; i < count; i++) items.push(this.num(itemType) ?? 0);
      return { ok: true, value: items };
    }
    for (let i = 0; i < count; i++) if (!(itemType === T.STRING ? this.skipStr() : this.value(itemType).ok)) return { ok: false };
    return { ok: true };
  }
  /** Steps over a string without building it (the tokenizer's lists hold tens of thousands). */
  private skipStr(): boolean {
    if (!this.has(8)) return false;
    const len = this.u64();
    if (!this.has(len)) return false;
    this.pos += len;
    return true;
  }
}

const FIELDS: Record<string, keyof GgufArch> = {
  context_length: 'contextLength', block_count: 'blockCount', embedding_length: 'embeddingLength',
  'attention.head_count': 'headCount', 'attention.head_count_kv': 'headCountKv',
  'attention.key_length': 'keyLength', 'attention.value_length': 'valueLength', 'attention.kv_lora_rank': 'kvLoraRank',
};

function positive(v: unknown): number | number[] | undefined {
  if (typeof v === 'number') return Number.isFinite(v) && v >= 0 ? v : undefined;
  return Array.isArray(v) && v.every((x) => typeof x === 'number' && x >= 0) ? v as number[] : undefined;
}

const WANTED_KEY = /^general\.architecture$|\.(context_length|block_count|embedding_length|attention\.)/;

/** The key/value pairs worth keeping, read until the buffer (only the start of the file) runs out. */
function readKeys(r: Reader, kvCount: number): Record<string, number | number[] | string> {
  const raw: Record<string, number | number[] | string> = {};
  for (let i = 0; i < kvCount; i++) {
    const key = r.str();
    if (key === null || !r.has(4)) break;
    const read = r.value(r.u32());
    if (!read.ok) break;
    if (read.value !== undefined && WANTED_KEY.test(key)) raw[key] = read.value;
  }
  return raw;
}

/** The architecture numbers in a GGUF header (v2 or v3), or null when the bytes are not one or the architecture is never named. */
export function parseGgufArch(bytes: Uint8Array): GgufArch | null {
  try {
    if (bytes.length < 24 || String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) !== 'GGUF') return null;
    const r = new Reader(new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength));
    r.pos = 4;
    if (r.u32() < 2) return null; // v1 used 32-bit counts; nothing current writes it
    r.u64(); // tensor count
    const raw = readKeys(r, r.u64());
    const arch = raw['general.architecture'];
    if (typeof arch !== 'string' || !arch) return null;
    const out: GgufArch = { arch };
    for (const [suffix, field] of Object.entries(FIELDS)) {
      const v = positive(raw[`${arch}.${suffix}`]);
      if (v !== undefined) (out as unknown as Record<string, unknown>)[field] = v;
    }
    return out;
  } catch {
    return null;
  }
}

const at = (v: number | number[] | undefined, layer: number): number | undefined => (Array.isArray(v) ? v[layer] : v);

/** Bytes one cache element takes for each KV cache type llama.cpp offers (block formats: block bytes / 32 elements). */
export function cacheBytesPerElement(cacheType: string | undefined): number {
  switch ((cacheType || 'f16').toLowerCase()) {
    case 'f32': return 4;
    case 'q8_0': return 34 / 32;
    case 'q4_0': case 'iq4_nl': return 18 / 32;
    case 'q4_1': return 20 / 32;
    case 'q5_0': return 22 / 32;
    case 'q5_1': return 24 / 32;
    default: return 2; // f16, bf16
  }
}

/**
 * Bytes of KV cache each token of context takes: per layer, key and value vectors for every KV head. Layers with no KV heads
 * (the recurrent layers of hybrid models) take none. An upper bound for sliding-window models, which keep a shorter cache on
 * some layers. Null when the header lacks what is needed or the attention is latent (MLA).
 */
export function kvBytesPerToken(info: GgufArch, cacheType: string | undefined): number | null {
  const layers = info.blockCount;
  if (!layers || info.kvLoraRank) return null;
  let elements = 0;
  for (let l = 0; l < layers; l++) {
    const heads = at(info.headCount, l);
    const kvHeads = at(info.headCountKv, l) ?? heads;
    if (kvHeads === undefined) return null;
    if (kvHeads === 0) continue;
    const perHead = heads && info.embeddingLength ? info.embeddingLength / heads : undefined;
    const k = info.keyLength ?? perHead;
    const v = info.valueLength ?? perHead;
    if (!k || !v) return null;
    elements += kvHeads * (k + v);
  }
  return elements > 0 ? Math.round(elements * cacheBytesPerElement(cacheType)) : null;
}

const cache = new Map<string, GgufArch | null>();
const CACHE_LIMIT = 16;

/** The header of a model file, read once per file and remembered (a handful of entries). Null when unreadable. */
export async function readGgufArch(path: string): Promise<GgufArch | null> {
  if (cache.has(path)) return cache.get(path) ?? null;
  let info: GgufArch | null = null;
  try {
    const b64: string = await RNFS.read(path, GGUF_HEADER_READ_BYTES, 0, 'base64');
    info = parseGgufArch(fromBase64(b64));
  } catch { info = null; } // iOS read bridge bug, missing file: keep the estimate
  if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value as string);
  cache.set(path, info);
  return info;
}

/** The remembered header of a file already read, without reading it. */
export const knownGgufArch = (path: string): GgufArch | null => cache.get(path) ?? null;

/** The KV cache bytes per token of a file whose header was already read (by a load), for a cache type; null when not known. */
export function knownKvBytesPerToken(path: string | undefined, cacheType: string | undefined): number | null {
  const info = path ? knownGgufArch(path) : null;
  return info ? kvBytesPerToken(info, cacheType) : null;
}

/** Test helper. */
export const _resetGgufCache = (): void => { cache.clear(); };

/**
 * The GGUF header reader: the trained context and the real KV cache size per token, read from the model file without loading it.
 * Headers are built here byte for byte in the GGUF v3 layout, so the parser is checked against the format, not against itself.
 */
import RNFS from 'react-native-fs';
import {
  parseGgufArch, kvBytesPerToken, cacheBytesPerElement, readGgufArch, knownGgufArch, knownKvBytesPerToken, _resetGgufCache, GGUF_HEADER_READ_BYTES,
} from '../../../src/services/ggufHeader';

const mockedRNFS = RNFS as jest.Mocked<typeof RNFS>;

type Val = { t: 'u32' | 'i32' | 'f32' | 'u64' | 'bool'; v: number } | { t: 'str'; v: string } | { t: 'arr-u32' | 'arr-i32'; v: number[] } | { t: 'arr-str'; v: string[] };
const u32 = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
const u64 = (n: number) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };
const str = (s: string) => Buffer.concat([u64(Buffer.byteLength(s)), Buffer.from(s, 'utf8')]);
function value(v: Val): Buffer {
  switch (v.t) {
    case 'u32': return Buffer.concat([u32(4), u32(v.v)]);
    case 'i32': { const b = Buffer.alloc(4); b.writeInt32LE(v.v); return Buffer.concat([u32(5), b]); }
    case 'f32': { const b = Buffer.alloc(4); b.writeFloatLE(v.v); return Buffer.concat([u32(6), b]); }
    case 'bool': return Buffer.concat([u32(7), Buffer.from([v.v])]);
    case 'u64': return Buffer.concat([u32(10), u64(v.v)]);
    case 'str': return Buffer.concat([u32(8), str(v.v)]);
    case 'arr-u32': return Buffer.concat([u32(9), u32(4), u64(v.v.length), ...v.v.map(u32)]);
    case 'arr-i32': return Buffer.concat([u32(9), u32(5), u64(v.v.length), ...v.v.map((n) => { const b = Buffer.alloc(4); b.writeInt32LE(n); return b; })]);
    case 'arr-str': return Buffer.concat([u32(9), u32(8), u64(v.v.length), ...v.v.map(str)]);
  }
}
function gguf(kv: Array<[string, Val]>, version = 3): Buffer {
  return Buffer.concat([Buffer.from('GGUF'), u32(version), u64(291), u64(kv.length), ...kv.flatMap(([k, v]) => [str(k), value(v)])]);
}
const bytes = (b: Buffer) => new Uint8Array(b.buffer, b.byteOffset, b.byteLength);

/** Llama 3 8B: 32 layers, 32 heads, 8 KV heads (grouped-query attention), 4096 wide, trained for 8192 tokens. */
const LLAMA3_8B: Array<[string, Val]> = [
  ['general.architecture', { t: 'str', v: 'llama' }],
  ['general.name', { t: 'str', v: 'Meta Llama 3 8B Instruct' }],
  ['llama.block_count', { t: 'u32', v: 32 }],
  ['llama.context_length', { t: 'u32', v: 8192 }],
  ['llama.embedding_length', { t: 'u32', v: 4096 }],
  ['llama.feed_forward_length', { t: 'u32', v: 14336 }],
  ['llama.attention.head_count', { t: 'u32', v: 32 }],
  ['llama.attention.head_count_kv', { t: 'u32', v: 8 }],
  ['llama.rope.freq_base', { t: 'f32', v: 500000 }],
  ['tokenizer.ggml.model', { t: 'str', v: 'gpt2' }],
  ['tokenizer.ggml.tokens', { t: 'arr-str', v: ['<s>', '</s>', 'hello', 'world'] }],
  ['tokenizer.ggml.token_type', { t: 'arr-i32', v: [3, 3, 1, 1] }],
];
/** Phi-3 mini 4K: 32 layers, 32 heads and no separate KV head count (every head keeps its own cache), 3072 wide. */
const PHI3_MINI: Array<[string, Val]> = [
  ['general.architecture', { t: 'str', v: 'phi3' }],
  ['phi3.context_length', { t: 'u32', v: 4096 }],
  ['phi3.embedding_length', { t: 'u32', v: 3072 }],
  ['phi3.block_count', { t: 'u32', v: 32 }],
  ['phi3.attention.head_count', { t: 'u32', v: 32 }],
];

beforeEach(() => { _resetGgufCache(); jest.clearAllMocks(); });

describe('parseGgufArch', () => {
  it('reads the architecture numbers, skipping the other keys and the tokenizer lists', () => {
    expect(parseGgufArch(bytes(gguf(LLAMA3_8B)))).toEqual({
      arch: 'llama', contextLength: 8192, blockCount: 32, embeddingLength: 4096, headCount: 32, headCountKv: 8,
    });
  });

  it('still reads them when the read stops part way through the tokenizer list (only the start of the file is read)', () => {
    const whole = gguf(LLAMA3_8B);
    const cut = whole.subarray(0, whole.length - 30);
    expect(parseGgufArch(bytes(cut))?.headCountKv).toBe(8);
  });

  it('keeps per-layer head counts (hybrid models list them layer by layer)', () => {
    const info = parseGgufArch(bytes(gguf([
      ['general.architecture', { t: 'str', v: 'hybrid' }],
      ['hybrid.block_count', { t: 'u32', v: 4 }],
      ['hybrid.attention.head_count', { t: 'u32', v: 8 }],
      ['hybrid.attention.head_count_kv', { t: 'arr-u32', v: [0, 2, 0, 2] }],
      ['hybrid.attention.key_length', { t: 'u32', v: 128 }],
      ['hybrid.attention.value_length', { t: 'u32', v: 128 }],
    ])));
    expect(info?.headCountKv).toEqual([0, 2, 0, 2]);
  });

  it('is null for anything that is not a GGUF v2+ header, and never throws', () => {
    expect(parseGgufArch(bytes(Buffer.from('GGUF')))).toBeNull(); // what the test RNFS mock returns
    expect(parseGgufArch(bytes(Buffer.from('PK\u0003\u0004 not a model at all, just a zip file')))).toBeNull();
    expect(parseGgufArch(bytes(gguf(LLAMA3_8B, 1)))).toBeNull();
    expect(parseGgufArch(bytes(gguf([['general.name', { t: 'str', v: 'no architecture' }]])))).toBeNull();
    expect(parseGgufArch(new Uint8Array(0))).toBeNull();
  });
});

describe('kvBytesPerToken', () => {
  it('matches the real cache of a grouped-query model: Llama 3 8B keeps 128 KB per token in f16', () => {
    const info = parseGgufArch(bytes(gguf(LLAMA3_8B)))!;
    // 32 layers x 8 KV heads x (128 key + 128 value) x 2 bytes
    expect(kvBytesPerToken(info, 'f16')).toBe(131072);
    expect(kvBytesPerToken(info, 'q8_0')).toBe(Math.round(32 * 8 * 256 * (34 / 32)));
    expect(kvBytesPerToken(info, 'q4_0')).toBe(Math.round(32 * 8 * 256 * (18 / 32)));
  });

  it('uses every head when the file names no KV head count: Phi-3 mini keeps 384 KB per token', () => {
    expect(kvBytesPerToken(parseGgufArch(bytes(gguf(PHI3_MINI)))!, 'f16')).toBe(32 * 32 * 192 * 2);
  });

  it('counts no cache for layers without attention, and uses explicit key and value sizes', () => {
    expect(kvBytesPerToken({ arch: 'h', blockCount: 4, headCount: 8, headCountKv: [0, 2, 0, 2], keyLength: 128, valueLength: 64 }, 'f16'))
      .toBe(2 * 2 * (128 + 64) * 2);
  });

  it('gives no figure where the shape is not plain attention or the header lacks it', () => {
    expect(kvBytesPerToken({ arch: 'deepseek2', blockCount: 27, headCount: 16, headCountKv: 16, embeddingLength: 2048, kvLoraRank: 512 }, 'f16')).toBeNull();
    expect(kvBytesPerToken({ arch: 'mamba', blockCount: 64, embeddingLength: 2560 }, 'f16')).toBeNull();
    expect(kvBytesPerToken({ arch: 'llama', headCount: 32, embeddingLength: 4096 }, 'f16')).toBeNull();
  });

  it('knows the size of each cache type', () => {
    expect(cacheBytesPerElement('f16')).toBe(2);
    expect(cacheBytesPerElement(undefined)).toBe(2);
    expect(cacheBytesPerElement('f32')).toBe(4);
    expect(cacheBytesPerElement('Q8_0')).toBeCloseTo(1.0625);
    expect(cacheBytesPerElement('q4_0')).toBeCloseTo(0.5625);
    expect(cacheBytesPerElement('q5_1')).toBeCloseTo(0.75);
  });
});

describe('readGgufArch', () => {
  it('reads only the start of the file, once, and remembers it', async () => {
    mockedRNFS.read.mockResolvedValue(gguf(LLAMA3_8B).toString('base64'));
    const first = await readGgufArch('/models/Llama-3-8B-Q4_K_M.gguf');
    const again = await readGgufArch('/models/Llama-3-8B-Q4_K_M.gguf');
    expect(first?.contextLength).toBe(8192);
    expect(again).toBe(first);
    expect(mockedRNFS.read).toHaveBeenCalledTimes(1);
    expect(mockedRNFS.read).toHaveBeenCalledWith('/models/Llama-3-8B-Q4_K_M.gguf', GGUF_HEADER_READ_BYTES, 0, 'base64');
    expect(knownGgufArch('/models/Llama-3-8B-Q4_K_M.gguf')?.headCountKv).toBe(8);
    // Estimates shown before a load use the remembered header without reading the file again.
    expect(knownKvBytesPerToken('/models/Llama-3-8B-Q4_K_M.gguf', 'q4_0')).toBe(36864); // 4.5 bits a value
    expect(knownKvBytesPerToken('/models/never-read.gguf', 'f16')).toBeNull();
    expect(knownKvBytesPerToken(undefined, 'f16')).toBeNull();
    expect(mockedRNFS.read).toHaveBeenCalledTimes(1);
  });

  it('is null (and the old estimate stays) when the file cannot be read', async () => {
    mockedRNFS.read.mockRejectedValueOnce(new Error('NSInteger bridge error'));
    expect(await readGgufArch('/models/a.gguf')).toBeNull();
    mockedRNFS.read.mockResolvedValueOnce('GGUF');
    expect(await readGgufArch('/models/b.gguf')).toBeNull();
  });
});

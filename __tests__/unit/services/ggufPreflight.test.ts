import { parseGgufPrefix, assertGgufRole } from '../../../src/services/modelManager/ggufPreflight';

const u32 = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
const u64 = (n: number) => Buffer.concat([u32(n), u32(0)]);
const str = (s: string) => Buffer.concat([u64(s.length), Buffer.from(s)]);
const header = (arch: string, version = 3) => Buffer.concat([Buffer.from('GGUF'), u32(version), u64(1), u64(1), str('general.architecture'), u32(8), str(arch)]);
it('recognizes metadata and prevents mixing a projector and model weights', () => {
  const clip = parseGgufPrefix(header('clip'), 1000);
  expect(clip.architecture).toBe('clip');
  expect(() => assertGgufRole(clip, 'base')).toThrow('projector');
  expect(() => assertGgufRole(clip, 'draft')).toThrow('projector');
  expect(() => assertGgufRole(clip, 'vision')).not.toThrow();
  expect(() => assertGgufRole(parseGgufPrefix(header('qwen35'), 1000), 'vision')).toThrow('weights');
});
it('rejects wrong magic and impossible or truncated headers without loading weights', () => {
  expect(() => parseGgufPrefix(Buffer.alloc(32), 1000)).toThrow('GGUF');
  expect(() => parseGgufPrefix(header('clip', 1), 1000)).toThrow('version');
  expect(() => parseGgufPrefix(header('clip').subarray(0, 27), 27)).toThrow();
});
it('reports an incomplete metadata prefix without claiming corrupt tensor data', () => {
  const partial = parseGgufPrefix(header('clip').subarray(0, 30), 1000);
  expect(partial.metadataComplete).toBe(false);
});

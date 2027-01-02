/** Safe ZIP helper used by Office patching and site export. */
import {
  DEFAULT_ZIP_LIMITS, ZipError, buildZip, crc32, parseZip, patchZip, readZipEntry, readZipText, utf8Decode, utf8Encode,
} from '../../../src/deliverables/zip';

function rawStoredZip(name: string, text: string): Uint8Array {
  const nameBytes = utf8Encode(name);
  const data = utf8Encode(text);
  const local = new Uint8Array(30 + nameBytes.length + data.length);
  const dv = new DataView(local.buffer);
  dv.setUint32(0, 0x04034b50, true); dv.setUint16(4, 20, true); dv.setUint16(8, 0, true);
  dv.setUint32(14, crc32(data), true); dv.setUint32(18, data.length, true); dv.setUint32(22, data.length, true);
  dv.setUint16(26, nameBytes.length, true); local.set(nameBytes, 30); local.set(data, 30 + nameBytes.length);
  const cd = new Uint8Array(46 + nameBytes.length);
  const cv = new DataView(cd.buffer);
  cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(10, 0, true);
  cv.setUint32(16, crc32(data), true); cv.setUint32(20, data.length, true); cv.setUint32(24, data.length, true);
  cv.setUint16(28, nameBytes.length, true); cv.setUint32(42, 0, true); cd.set(nameBytes, 46);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, 1, true); ev.setUint16(10, 1, true);
  ev.setUint32(12, cd.length, true); ev.setUint32(16, local.length, true);
  const out = new Uint8Array(local.length + cd.length + eocd.length);
  out.set(local, 0); out.set(cd, local.length); out.set(eocd, local.length + cd.length);
  return out;
}

it('encodes and decodes UTF-8 including characters outside the basic plane', () => {
  const text = 'Café — Привет 東京 🚀';
  expect(utf8Decode(utf8Encode(text))).toBe(text);
  expect(crc32(utf8Encode('123456789'))).toBe(0xcbf43926);
});

it('builds stored and compressed archives and reads them back', () => {
  for (const compress of [false, true]) {
    const bytes = buildZip({ 'a.txt': 'hello', 'dir/b.xml': '<x>Привет</x>', 'dir/raw.bin': Uint8Array.from([0, 1, 2, 255]) }, { compress });
    const entries = parseZip(bytes);
    expect(entries.map((e) => e.name)).toEqual(['a.txt', 'dir/b.xml', 'dir/raw.bin']);
    expect(entries[1].method).toBe(compress ? 8 : 0);
    expect(readZipText(bytes, 'a.txt')).toBe('hello');
    expect(readZipText(bytes, 'dir/b.xml')).toBe('<x>Привет</x>');
    expect(readZipEntry(bytes, entries[2])).toEqual(Uint8Array.from([0, 1, 2, 255]));
  }
});

it('patches only named entries and keeps untouched compressed bytes identical', () => {
  const input = buildZip({ 'keep.xml': '<style>old</style>', 'change.xml': '<doc>before</doc>', 'media.bin': Uint8Array.from([9, 8, 7]) }, { compress: true });
  const before = parseZip(input);
  const result = patchZip(input, { 'change.xml': '<doc>after</doc>' });
  const after = parseZip(result.bytes);
  expect(result.changed).toEqual(['change.xml']);
  expect(after.find((e) => e.name === 'change.xml')?.method).toBe(0);
  expect(readZipText(result.bytes, 'change.xml')).toBe('<doc>after</doc>');
  expect(after.find((e) => e.name === 'keep.xml')?.raw).toEqual(before.find((e) => e.name === 'keep.xml')?.raw);
  expect(after.find((e) => e.name === 'media.bin')?.raw).toEqual(before.find((e) => e.name === 'media.bin')?.raw);
  expect(after.find((e) => e.name === 'keep.xml')?.method).toBe(8);
});

it('rejects unsafe paths, malformed archives, missing parts and oversized limits', () => {
  expect(() => parseZip(rawStoredZip('../evil.xml', 'x'))).toThrow(/unsafe path|unsafe/i);
  expect(() => parseZip(rawStoredZip('/abs.xml', 'x'))).toThrow(/unsafe/i);
  expect(() => parseZip(rawStoredZip('win\\bad.xml', 'x'))).toThrow(/unsafe/i);
  expect(() => buildZip({ '../evil.txt': 'x' })).toThrow(ZipError);
  expect(() => parseZip(utf8Encode('not a zip'))).toThrow(/not a readable ZIP/i);
  const valid = buildZip({ 'a.txt': 'hello' });
  expect(() => patchZip(valid, { 'missing.txt': 'x' })).toThrow(/no part named missing/);
  expect(() => patchZip(valid, {})).toThrow(/No changes/);
  expect(() => parseZip(valid, { maxCompressedBytes: 5 })).toThrow(/too large/i);
  expect(() => parseZip(valid, { maxEntries: 0 })).toThrow(/too many/i);
  expect(() => parseZip(valid, { maxEntryUncompressed: 2 })).toThrow(/safe limit/i);
  expect(DEFAULT_ZIP_LIMITS.maxEntries).toBeGreaterThan(1000);
});

it('detects a changed checksum when reading an entry', () => {
  const input = buildZip({ 'a.txt': 'hello' });
  const entries = parseZip(input);
  const data = entries[0].raw.slice();
  data[0] = (data[0] + 1) % 256;
  expect(() => readZipEntry(input, { ...entries[0], raw: data })).toThrow(/checksum/i);
});

/** Text files saved by Windows, Excel and older programs decode to the right characters. */
import { base64ToBytes, decodeTextBytes, decodeUtf8Strict, decodeWindows1252 } from '../../../src/utils/textDecode';

const bytes = (b: Buffer | number[]) => new Uint8Array(Buffer.from(b as any));

describe('decodeTextBytes', () => {
  it('reads UTF-8, with or without a byte order mark', () => {
    expect(decodeTextBytes(bytes(Buffer.from('café,naïve\n')))).toEqual({ text: 'café,naïve\n', encoding: 'utf-8' });
    expect(decodeTextBytes(bytes(Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('héllo')]))).text).toBe('héllo');
    expect(decodeTextBytes(bytes(Buffer.from('😀x'))).text).toBe('😀x');
  });

  it('reads UTF-16 little and big endian, with a mark or without one', () => {
    expect(decodeTextBytes(bytes(Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('Name,Ünit\r\n', 'utf16le')])))).toEqual({ text: 'Name,Ünit\r\n', encoding: 'utf-16le' });
    expect(decodeTextBytes(bytes(Buffer.from('Name,Value\n', 'utf16le')))).toEqual({ text: 'Name,Value\n', encoding: 'utf-16le' });
    const be = Buffer.from('Hi €', 'utf16le').swap16();
    expect(decodeTextBytes(bytes(Buffer.concat([Buffer.from([0xfe, 0xff]), be]))).text).toBe('Hi €');
  });

  it('falls back to Windows-1252 only when the bytes are not UTF-8', () => {
    const r = decodeTextBytes(bytes([0x43, 0x61, 0x66, 0xe9, 0x20, 0x93, 0x71, 0x94, 0x20, 0x80, 0x35]));
    expect(r).toEqual({ text: 'Café “q” €5', encoding: 'windows-1252' });
    expect(decodeWindows1252(bytes([0x81, 0x41]))).toBe('\u0081A');
  });

  it('drops a character cut at the end of a partial read, but not of a whole file', () => {
    const cut = bytes(Buffer.from('ab€').subarray(0, 4));
    expect(decodeTextBytes(cut, true)).toEqual({ text: 'ab', encoding: 'utf-8' });
    expect(decodeTextBytes(cut, false).encoding).toBe('windows-1252');
  });

  it('rejects overlong and surrogate UTF-8', () => {
    expect(decodeUtf8Strict(bytes([0xc0, 0x80]))).toBeNull();
    expect(decodeUtf8Strict(bytes([0xed, 0xa0, 0x80]))).toBeNull();
  });

  it('decodes a large file without overflowing the stack', () => {
    expect(decodeTextBytes(bytes(Buffer.from(`${'x'.repeat(3_000_000)}é`))).text.length).toBe(3_000_001);
  });

  it('turns base64 into bytes', () => {
    expect(Array.from(base64ToBytes(Buffer.from([0, 255, 10]).toString('base64')))).toEqual([0, 255, 10]);
  });
});

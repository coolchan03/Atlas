import { buildPdf, readJpeg, toLatin } from '../../src/scan/pdf';

/** A minimal JPEG header: SOI, optional EXIF orientation, SOF0 with the size and components, then a stub of data and EOI. */
function jpeg(w: number, h: number, o: { components?: number; orientation?: number; progressive?: boolean } = {}): Uint8Array {
  const exif = o.orientation ? [0xff, 0xe1, 0x00, 0x22, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x49, 0x49, 0x2a, 0, 8, 0, 0, 0, 1, 0, 0x12, 0x01, 3, 0, 1, 0, 0, 0, o.orientation, 0, 0, 0, 0, 0, 0, 0] : [];
  return Uint8Array.from([0xff, 0xd8, ...exif, 0xff, o.progressive ? 0xc2 : 0xc0, 0, 17, 8, h >> 8, h & 255, w >> 8, w & 255, o.components ?? 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1, 0xff, 0xda, 0, 2, 1, 2, 3, 0xff, 0xd9]);
}
const text = (b: Uint8Array): string => Buffer.from(b).toString('latin1');

describe('scan to PDF', () => {
  it('reads size, colour type and the camera rotation flag, and refuses what is not a usable JPEG', () => {
    expect(readJpeg(jpeg(640, 480))).toEqual({ width: 640, height: 480, components: 3, orientation: 1 });
    expect(readJpeg(jpeg(100, 200, { components: 1 }))).toMatchObject({ components: 1 });
    expect(readJpeg(jpeg(640, 480, { orientation: 6 }))).toMatchObject({ width: 640, height: 480, orientation: 6 });
    expect('error' in readJpeg(jpeg(10, 10, { components: 4 }))).toBe(true);
    expect('error' in readJpeg(Uint8Array.from([1, 2, 3, 4, 5]))).toBe(true);
    expect('error' in readJpeg(Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]))).toBe(true);
  });
  it('keeps Latin text (with quotes and dashes made plain) and counts the letters a PDF font cannot show', () => {
    const r = toLatin('Café “quoted” — 日本');
    expect(Buffer.from(r.bytes).toString('latin1')).toBe('Café "quoted" - ');
    expect(r.skipped).toBe(2);
  });
  it('builds a PDF whose offsets are right, with the photo as it was and the text as invisible text, fitted to the page', () => {
    const photo = jpeg(1600, 1200);
    const r = buildPdf([{ jpeg: photo, text: 'Invoice (March) \\ total\nPay by Friday' }, { jpeg: jpeg(800, 1200, { orientation: 6 }), text: '' }]);
    if ('error' in r) throw new Error(r.error);
    const s = text(r.pdf);
    expect(s.startsWith('%PDF-1.4')).toBe(true);
    expect(s.trimEnd().endsWith('%%EOF')).toBe(true);
    // Every xref entry points at "N 0 obj".
    const at = s.lastIndexOf('\nxref\n') + 1;
    const xref = s.slice(at);
    const offsets = [...xref.matchAll(/(\d{10}) 00000 n/g)].map((m) => Number(m[1]));
    expect(offsets).toHaveLength(9);
    offsets.forEach((off, i) => expect(s.slice(off, off + 12)).toMatch(new RegExp(`^${i + 1} 0 obj`)));
    expect(Number(/startxref\n(\d+)/.exec(s)![1])).toBe(at);
    // The picture is put in unchanged; the text is invisible (render mode 3), with brackets and backslash escaped.
    expect(s.includes(text(photo))).toBe(true);
    expect(s).toMatch(/\/Filter \/DCTDecode/);
    expect(s).toMatch(/3 Tr/);
    expect(s).toContain('(Invoice \\(March\\) \\\\ total)');
    expect(s).toContain('(Pay by Friday)');
    expect(s).toMatch(/\/MediaBox \[0 0 595 446\.25\]/); // 1600 x 1200 fitted inside A4 width
    expect(r.rotated).toEqual([2]);
    expect(r.skippedCharacters).toBe(0);
  });
  it('says which page cannot be used, and refuses an empty list', () => {
    expect(buildPdf([])).toEqual({ error: 'Add at least one page.' });
    expect(buildPdf([{ jpeg: jpeg(10, 10), text: '' }, { jpeg: Uint8Array.from([0, 1, 2, 3]), text: '' }])).toEqual({ error: 'Page 2: This is not a JPEG picture.' });
  });
});

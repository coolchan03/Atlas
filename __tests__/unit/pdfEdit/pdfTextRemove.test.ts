/**
 * Taking words out of a PDF page's own drawing instructions: the letters are gone from the file, a gap of the same width keeps
 * the words after them in place, and pages whose text cannot be read are refused without a change.
 */
import { PDFDocument, PDFName, StandardFonts } from 'pdf-lib';
import { countWords, pageLetters, removeWords } from '../../../src/pdfEdit/pdfTextRemove';
import { readPageContent, tokenize } from '../../../src/pdfEdit/pdfContent';
import { parseToUnicode } from '../../../src/pdfEdit/pdfFonts';

/** A page drawn by hand-written instructions, with a simple font F1 (widths 500 each) and an Identity font F2. */
async function handMade(content: string): Promise<PDFDocument> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([400, 400]);
  const { context } = doc;
  const f1 = context.obj({ Type: 'Font', Subtype: 'Type1', BaseFont: 'Custom', FirstChar: 32, Widths: Array(95).fill(500) });
  const cmap = context.flateStream(new TextEncoder().encode('1 begincodespacerange <0000> <FFFF> endcodespacerange\n2 beginbfchar <0001> <0048> <0002> <0069> endbfchar\n1 beginbfrange <0003> <0004> [<0021> <003F>] endbfrange'));
  const desc = context.obj({ Type: 'Font', Subtype: 'CIDFontType2', BaseFont: 'Embedded', DW: 1000, W: [1, [600, 300]] });
  const f2 = context.obj({ Type: 'Font', Subtype: 'Type0', BaseFont: 'Embedded', Encoding: 'Identity-H', DescendantFonts: [context.register(desc)], ToUnicode: context.register(cmap) });
  page.node.set(PDFName.of('Resources'), context.obj({ Font: { F1: context.register(f1), F2: context.register(f2) } }));
  page.node.set(PDFName.of('Contents'), context.register(context.flateStream(new TextEncoder().encode(content))));
  return doc;
}
const text = (doc: PDFDocument): string => pageLetters(doc, 0).map((l) => l.text).join('');
const xOf = (doc: PDFDocument, letter: string): number | undefined => pageLetters(doc, 0).find((l) => l.text === letter)?.x;

describe('taking words out of a PDF', () => {
  it('reads strings, arrays, names and numbers, and skips inline pictures', () => {
    const toks = tokenize('BT /F1 12 Tf (a\\(b\\)\\101) Tj [<4142> -200 (C)] TJ ET BI /W 1 ID \x00\xffEI junk EI Q');
    expect(toks.map((t) => (t.t === 'op' ? t.v : t.t))).toEqual(['BT', 'name', 'num', 'Tf', 'str', 'Tj', 'arr', 'TJ', 'ET', 'BI', 'Q']);
    expect(toks[4].t === 'str' && String.fromCharCode(...toks[4].bytes)).toBe('a(b)A');
  });

  it('reads letter maps with single codes and ranges', () => {
    const map = parseToUnicode('2 beginbfchar <01> <0041> <02> <D83DDE00> endbfchar 1 beginbfrange <10> <12> <0061> endbfrange');
    expect([map.get(1), map.get(2), map.get(0x10), map.get(0x12)]).toEqual(['A', '😀', 'a', 'c']);
  });

  it('removes a word from the middle of a line and keeps the next words where they were', async () => {
    const doc = await handMade('BT /F1 10 Tf 20 300 Td (The quick brown fox) Tj ET');
    const before = xOf(doc, 'b');
    expect(before).toBe(20 + 10 * 5);
    const at = removeWords(doc, 0, 'quick');
    expect(at).toMatchObject({ x: 40, y: 300, size: 10, width: 25 });
    expect(text(doc)).toBe('The  brown fox');
    expect(xOf(doc, 'b')).toBe(before);
    expect(readPageContent(doc, doc.getPage(0))).not.toMatch(/quick|717569636b/);
  });

  it('follows TJ gaps, next-line quotes and words split across instructions', async () => {
    const doc = await handMade("BT /F1 10 Tf 12 TL 20 300 Td [(Pay) -500 (to:)] TJ (Acme) ' ( Corp) Tj (Total) ' ET");
    expect(text(doc)).toBe('Payto:Acme CorpTotal');
    removeWords(doc, 0, 'Acme Corp');
    expect(text(doc)).toBe('Payto:Total');
    expect(pageLetters(doc, 0).find((l) => l.text === 'T')).toMatchObject({ x: 20, y: 276 });
    expect(countWords(doc, 0, 'Acme')).toBe(0);
  });

  it('reads two-byte fonts through their letter map', async () => {
    const doc = await handMade('BT /F2 20 Tf 10 100 Td <0001000200030004> Tj ET');
    expect(text(doc)).toBe('Hi!?');
    removeWords(doc, 0, 'i!');
    expect(text(doc)).toBe('H?');
    expect(xOf(doc, '?')).toBe(10 + 20 * (0.6 + 0.3 + 1));
  });

  it('works with the standard fonts pdf-lib writes', async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage([300, 300]);
    page.drawText('Secret code 1234', { x: 30, y: 200, size: 14, font: await doc.embedFont(StandardFonts.Helvetica) });
    await doc.flush();
    removeWords(doc, 0, '1234');
    expect(text(doc)).toBe('Secret code ');
    const saved = await PDFDocument.load(await doc.save());
    expect(countWords(saved, 0, '1234')).toBe(0);
  });

  it('refuses, changing nothing, when the words repeat or the text cannot be read', async () => {
    const twice = await handMade('BT /F1 10 Tf 20 300 Td (ab ab) Tj ET');
    expect(() => removeWords(twice, 0, 'ab')).toThrow('in 2 places');
    expect(text(twice)).toBe('ab ab');
    const unknownFont = await handMade('BT /F9 10 Tf 20 300 Td (secret) Tj ET');
    expect(() => removeWords(unknownFont, 0, 'secret')).toThrow('cannot read');
    const inForm = await handMade('BT /F1 10 Tf 20 300 Td (visible) Tj ET /Fm1 Do');
    expect(() => removeWords(inForm, 0, 'hidden')).toThrow('embedded part');
  });
});

import {
  extractReceiptFromImage, formatReceiptExtraction, getReceiptReader, LOW_CONFIDENCE_THRESHOLD,
  receiptCurrency, setReceiptReader, type ReceiptReader,
} from '../../../../src/services/tools/receiptOcr';
import { WORK_TOOL_SPECS } from '../../../../src/services/tools/workToolSpecs';

const RECEIPT_TEXT = 'ACME Hardware\nDate: 2026-12-20\nWidgets 40.00\nTax 4.00\nTotal 44.00';
const IMAGE = { base64: 'aGVsbG8=', mimeType: 'image/jpeg' };

const fakeReader = (over: Partial<ReceiptReader> & { text?: string } = {}): ReceiptReader => ({
  id: 'fake-ocr',
  name: 'Fake OCR',
  available: () => true,
  read: async () => ({ text: over.text ?? RECEIPT_TEXT, confidence: 0.95 }),
  ...over,
});

afterEach(() => setReceiptReader(null));

describe('receipt image reading needs a real OCR or vision reader', () => {
  it('explains clearly that the text parser cannot read a photo when no reader exists', async () => {
    setReceiptReader(null);
    expect(getReceiptReader()).toBeNull();
    await expect(extractReceiptFromImage(IMAGE)).rejects.toThrow(/No receipt image reader/);
    await expect(extractReceiptFromImage(IMAGE)).rejects.toThrow(/cannot read a photo/);
  });

  it('refuses an unavailable reader with its name and a concrete next step', async () => {
    const unavailable = fakeReader({ name: 'Vision model', available: () => false });
    await expect(extractReceiptFromImage(IMAGE, { reader: unavailable })).rejects.toThrow(/Vision model.*not available/);
    await expect(extractReceiptFromImage(IMAGE, { reader: unavailable })).rejects.toThrow(/paste the printed receipt text/);
  });

  it('refuses a missing image, invalid base64 and an empty read', async () => {
    await expect(extractReceiptFromImage({})).rejects.toThrow(/No receipt image was given/);
    await expect(extractReceiptFromImage({ base64: 'not base64!!!' })).rejects.toThrow(/not valid base64/);
    await expect(extractReceiptFromImage(IMAGE, { reader: fakeReader({ text: '   ' }) })).rejects.toThrow(/returned no text/);
    await expect(extractReceiptFromImage('bad' as never, { reader: fakeReader() })).rejects.toThrow(/No receipt image/);
  });

  it('extracts fields with traceable evidence through the injected reader', async () => {
    const result = await extractReceiptFromImage(IMAGE, { reader: fakeReader() });
    expect(result.status).toBe('read');
    expect(result.vendor).toMatch(/ACME Hardware/i);
    expect(result.date).toBe('2026-12-20');
    expect(result.totalCents).toBe(4400);
    expect(result.taxCents).toBe(400);
    expect(result.currency).toBe('USD');
    expect(result.confidence).toBe(0.95);
    expect(result.lowConfidence).toBe(false);
    expect(result.evidence).toMatchObject({ readerId: 'fake-ocr', readerName: 'Fake OCR', rawText: RECEIPT_TEXT });
    expect(result.warnings).toEqual([]);
    const summary = formatReceiptExtraction(result);
    expect(summary).toContain('Status: read');
    expect(summary).toContain('USD 44.00');
    expect(summary).toContain('Fake OCR');
    expect(summary).toContain('Check these fields against the receipt image');
  });

  it('flags low confidence, low-confidence lines and missing fields for human review', async () => {
    const lowReader: ReceiptReader = {
      id: 'low', name: 'Low OCR', available: () => true,
      read: async () => ({
        text: 'Corner Shop\nDate: 2026-12-01\nTotal 12.50\nTax not printed',
        confidence: LOW_CONFIDENCE_THRESHOLD - 0.2,
        lines: [{ text: 'Corner Shop', confidence: 0.9 }, { text: 'Total 12.50', confidence: 0.4 }],
      }),
    };
    const result = await extractReceiptFromImage(IMAGE, { reader: lowReader });
    expect(result.status).toBe('needs-review');
    expect(result.lowConfidence).toBe(true);
    expect(result.totalCents).toBe(1250);
    expect(result.evidence.lowConfidenceLines).toEqual(['Total 12.50']);
    expect(result.warnings.join(' ')).toMatch(/not confident/);
    expect(result.warnings.join(' ')).toMatch(/Low-confidence text: Total 12\.50/);
    expect(formatReceiptExtraction(result)).toContain('Status: NEEDS REVIEW');
  });

  it('flags missing fields found by the parser and never invents a total', async () => {
    const result = await extractReceiptFromImage(IMAGE, { reader: fakeReader({ text: 'Corner Shop\nDate: 2026-12-01' }) });
    expect(result.totalCents).toBeUndefined();
    expect(result.status).toBe('needs-review');
    expect(result.missing).toContain('total');
    expect(result.warnings.join(' ')).toMatch(/Not found in the image text/);
  });

  it('reads currency marks from the receipt text', () => {
    expect(receiptCurrency('Total £12.00')).toBe('GBP');
    expect(receiptCurrency('Total €12,00')).toBe('EUR');
    expect(receiptCurrency('Total CAD 12.00')).toBe('CAD');
    expect(receiptCurrency('Total 12.00')).toBe('USD');
  });

  it('describes read_receipt as a text-only tool and does not market it as image reading', () => {
    const spec = WORK_TOOL_SPECS.find((tool) => tool.id === 'read_receipt');
    expect(spec?.description).toMatch(/reads text only and cannot read images/);
    expect(spec?.description).not.toMatch(/write out the printed text you can read from the image/);
  });
});

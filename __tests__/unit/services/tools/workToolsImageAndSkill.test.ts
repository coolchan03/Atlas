import { executeToolCall } from '../../../../src/services/tools/handlers';
import { setReceiptReader, type ReceiptReader } from '../../../../src/services/tools/receiptOcr';
import { receiptImageInput, runReviewSkillDeepTool } from '../../../../src/services/tools/workTools';
import { WORK_TOOL_SPECS } from '../../../../src/services/tools/workToolSpecs';

const RECEIPT_TEXT = 'Corner Cafe\n12/03/2026\nLatte 4.50\nTax 0.40\nTotal 4.90';
const readerWith = (over: Partial<ReceiptReader> = {}): ReceiptReader => ({
  id: 'fake-ocr', name: 'Fake OCR', available: () => true,
  read: async () => ({ text: RECEIPT_TEXT, confidence: 0.92 }),
  ...over,
});

afterEach(() => setReceiptReader(null));

describe('read_receipt image wiring (C07)', () => {
  it('reads a receipt photo through an installed reader and reports evidence, currency and confidence', async () => {
    setReceiptReader(readerWith());
    const r = await executeToolCall({ name: 'read_receipt', arguments: { image: '/photos/receipt.jpg', file_name: 'receipt.jpg' } });
    expect(r.error).toBeUndefined();
    expect(r.content).toContain('Status: read');
    expect(r.content).toContain('Vendor: Corner Cafe');
    expect(r.content).toContain('USD 4.90');
    expect(r.content).toContain('92% (Fake OCR)');
    expect(r.content).not.toContain('reads text only and cannot read images by itself: this happened');
  });

  it('flags low confidence for human review and never invents a total when the reader is sure of nothing', async () => {
    setReceiptReader(readerWith({ id: 'low', name: 'Low OCR', read: async () => ({ text: 'Corner Cafe\n12/03/2026', confidence: 0.4 }) }));
    const r = await executeToolCall({ name: 'read_receipt', arguments: { image_base64: 'aGVsbG8=' } });
    expect(r.error).toBeUndefined();
    expect(r.content).toContain('Status: NEEDS REVIEW');
    expect(r.content).toContain('Total: not found');
    expect(r.content).toMatch(/not confident/);
  });

  it('fails plainly when no image reader is available and keeps the text-only path working', async () => {
    setReceiptReader(null);
    const image = await executeToolCall({ name: 'read_receipt', arguments: { image: '/photos/receipt.jpg' } });
    expect(`${image.error ?? ''} ${image.content ?? ''}`).toMatch(/paste the printed receipt text/);
    const text = await executeToolCall({ name: 'read_receipt', arguments: { text: RECEIPT_TEXT } });
    expect(text.error).toBeUndefined();
    expect(text.content).toContain('Total: 4.90');
  });

  it('builds the image input from a path, a data link or base64 data', () => {
    expect(receiptImageInput({ image: '/a/b.png', mime_type: 'image/png' })).toMatchObject({ uri: '/a/b.png', mimeType: 'image/png' });
    expect(receiptImageInput({ image: 'data:image/jpeg;base64,QUJD' })).toMatchObject({ mimeType: 'image/jpeg', base64: 'QUJD' });
    expect(receiptImageInput({ image_base64: 'data:image/png;base64,REVG' })).toMatchObject({ base64: 'REVG' });
  });

  it('keeps the tool description truthful while allowing the reader path', () => {
    const spec = WORK_TOOL_SPECS.find((tool) => tool.id === 'read_receipt');
    expect(spec?.description).toMatch(/reads text only and cannot read images by itself/);
    expect(spec?.description).toMatch(/OCR or vision reader/);
    expect(spec?.description).toMatch(/never guess a total/i);
    expect(Object.keys(spec?.parameters ?? {})).toEqual(expect.arrayContaining(['text', 'image', 'image_base64']));
  });
});

const VALID_SKILL = '---\nname: meeting-notes\ndescription: Use when the user pastes meeting notes and wants decisions and action items summarised.\n---\n# Steps\n1. List decisions.\n2. List action items.\n';

describe('review_skill deep validation (C02)', () => {
  it('runs dependency, permission and smoke checks and reports the status through the tool dispatcher', async () => {
    const r = await executeToolCall({ name: 'review_skill', arguments: { text: VALID_SKILL } });
    expect(r.error).toBeUndefined();
    expect(r.content).toContain('PASS name');
    expect(r.content).toContain('PASS trigger');
    expect(r.content).toContain('PASS permissions');
    expect(r.content).toContain('STATUS: functional');
    expect(r.content).toContain('DEPENDENCIES');
    expect(r.content).toContain('SKILL.md (meeting-notes)');
  });

  it('blocks a skill whose script has no runner instead of calling it functional', async () => {
    const withScript = VALID_SKILL.replace('2. List action items.', '2. Run scripts/parse.py on the notes.');
    const review = await runReviewSkillDeepTool(withScript);
    expect(review).toContain('STATUS: blocked');
    expect(review).toContain('[missing]');
    expect(review).toMatch(/scripts\/parse\.py/);
  });

  it('requires skill text', async () => {
    await expect(runReviewSkillDeepTool('  ')).rejects.toThrow('The skill text is needed.');
  });
});

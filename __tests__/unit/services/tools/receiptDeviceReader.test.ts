/**
 * N10: the built-in receipt photo reader uses the device OCR (ML Kit on Android, Windows OCR) or the
 * loaded local vision model. It reads saved paths and base64 data, and reports unavailable plainly.
 */
let mockTextReader: { readText: jest.Mock } | undefined;
const mockReadPictureText = jest.fn();
const mockGenerateResponse = jest.fn();
const mockVision = { loaded: false, supports: false };

jest.mock('../../../../src/services/textReader', () => ({
  textReader: () => mockTextReader,
  readPictureText: (...args: unknown[]) => mockReadPictureText(...args),
  toUri: (p: string) => (/^[a-z]+:\/\//i.test(p) ? p : `file://${p}`),
}));

jest.mock('../../../../src/services/llm', () => ({
  llmService: {
    isModelLoaded: () => mockVision.loaded,
    supportsVision: () => mockVision.supports,
    generateResponse: (...args: unknown[]) => mockGenerateResponse(...args),
  },
}));

import RNFS from 'react-native-fs';
import { extractReceiptFromImage } from '../../../../src/services/tools/receiptOcr';
import { createDeviceReceiptReader, receiptReaderAvailability } from '../../../../src/services/tools/receiptDeviceReader';

const pieces = [
  { text: 'Corner Shop', left: 0.1, top: 0.1, width: 0.3, height: 0.05 },
  { text: 'Date: 2026-12-01', left: 0.1, top: 0.2, width: 0.4, height: 0.05 },
  { text: 'Total 12.50', left: 0.1, top: 0.3, width: 0.3, height: 0.05 },
];

beforeEach(() => {
  jest.clearAllMocks();
  mockTextReader = { readText: jest.fn() };
  mockReadPictureText.mockResolvedValue(pieces);
  mockVision.loaded = false;
  mockVision.supports = false;
  mockGenerateResponse.mockResolvedValue('Corner Shop\nDate: 2026-12-01\nTotal 12.50');
  (RNFS.writeFile as jest.Mock).mockResolvedValue(undefined);
  (RNFS.unlink as jest.Mock).mockResolvedValue(undefined);
  (RNFS.mkdir as jest.Mock).mockResolvedValue(undefined);
});

describe('built-in receipt reader (N10)', () => {
  it('reports availability for device OCR and the local vision model', () => {
    expect(receiptReaderAvailability()).toMatchObject({ available: true, deviceOcr: true, localVision: false, readerId: 'device-ocr' });
    mockTextReader = undefined;
    expect(receiptReaderAvailability()).toMatchObject({ available: false, deviceOcr: false, localVision: false, readerId: 'none' });
    mockVision.loaded = true;
    mockVision.supports = true;
    expect(receiptReaderAvailability()).toMatchObject({ available: true, deviceOcr: false, localVision: true, readerId: 'local-vision' });
  });

  it('reads a saved photo with device OCR and turns its pieces into receipt fields', async () => {
    const reader = createDeviceReceiptReader();
    expect(reader.available()).toBe(true);
    expect(reader.id).toBe('device-ocr');
    expect(reader.name).toBe('Device text reader (OCR)');
    const result = await extractReceiptFromImage({ uri: 'file:///photos/receipt.png', mimeType: 'image/png' }, { reader });
    expect(mockReadPictureText).toHaveBeenCalledWith('/photos/receipt.png');
    expect(result.vendor).toMatch(/Corner Shop/i);
    expect(result.date).toBe('2026-12-01');
    expect(result.totalCents).toBe(1250);
    expect(result.evidence.readerId).toBe('device-ocr');
    // Device OCR gives no confidence number, so the result is held for review instead of being trusted blindly.
    expect(result.status).toBe('needs-review');
    expect(result.lowConfidence).toBe(true);
  });

  it('writes base64 image data to a temporary cache file, reads it, then removes it', async () => {
    const reader = createDeviceReceiptReader();
    const text = await reader.read({ base64: 'aGVsbG8=', mimeType: 'image/png' });
    expect(text.text).toContain('Corner Shop');
    expect(RNFS.writeFile).toHaveBeenCalledWith(expect.stringMatching(/^\/mock\/caches\/receipt-ocr-.*\.png$/), 'aGVsbG8=', 'base64');
    const writtenPath = (RNFS.writeFile as jest.Mock).mock.calls[0][0];
    expect(mockReadPictureText).toHaveBeenCalledWith(writtenPath);
    expect(RNFS.unlink).toHaveBeenCalledWith(writtenPath);
  });

  it('uses the loaded local vision model when the device has no OCR reader', async () => {
    mockTextReader = undefined;
    mockVision.loaded = true;
    mockVision.supports = true;
    const reader = createDeviceReceiptReader();
    expect(reader.id).toBe('local-vision');
    expect(reader.name).toBe('Local vision model');
    const result = await extractReceiptFromImage({ base64: 'aGVsbG8=', mimeType: 'image/jpeg' }, { reader });
    expect(mockGenerateResponse).toHaveBeenCalledTimes(1);
    const [messages, options] = mockGenerateResponse.mock.calls[0];
    expect(options).toMatchObject({ requireVision: true, disableThinking: true });
    expect(messages[0].attachments[0]).toMatchObject({ type: 'image', uri: expect.stringMatching(/^file:\/\/\/mock\/caches\/receipt-ocr-.*\.jpg$/) });
    expect(result.totalCents).toBe(1250);
    expect(result.status).toBe('needs-review');
    expect(result.lowConfidence).toBe(true);
    expect(result.evidence.readerName).toBe('Local vision model');
  });

  it('falls back from an empty device OCR read to the local vision model', async () => {
    mockReadPictureText.mockResolvedValueOnce([]);
    mockVision.loaded = true;
    mockVision.supports = true;
    const reader = createDeviceReceiptReader();
    const out = await reader.read({ uri: '/photos/receipt.jpg' });
    expect(out.text).toContain('Corner Shop');
    expect(mockGenerateResponse).toHaveBeenCalledTimes(1);
  });

  it('reports clearly that no reader is available instead of inventing fields', async () => {
    mockTextReader = undefined;
    const reader = createDeviceReceiptReader();
    expect(reader.available()).toBe(false);
    await expect(extractReceiptFromImage({ uri: '/photos/receipt.jpg' }, { reader })).rejects.toThrow(/No receipt reader.*not available/);
    await expect(extractReceiptFromImage({ uri: '/photos/receipt.jpg' }, { reader })).rejects.toThrow(/paste the printed receipt text/);
  });
});

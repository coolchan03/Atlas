/**
 * The built-in receipt photo readers (audit C07/N10). The first choice is the device text reader that already
 * exists for pictures (ML Kit on Android, Windows OCR on Windows). When that reader is absent or finds no text,
 * a loaded local vision model can transcribe the photo. Both paths run on the device; nothing is sent to a
 * server and no text is ever guessed. When neither reader exists, availability says so plainly.
 */
import type { ReceiptImageInput, ReceiptReader, ReceiptReaderOutput } from './receiptOcr';

interface OcrPiece { text: string; left: number; top: number; width: number; height: number }

const VISION_PROMPT = 'Transcribe all the text on this receipt photo exactly as written, in reading order, one line per row. Keep the vendor name, date, items, tax and total on their own lines. Do not summarise, explain or add anything. If the image has no readable text, reply with nothing.';

function hasDeviceOcr(): boolean {
  try {
    const { textReader } = require('../textReader') as typeof import('../textReader');
    return !!textReader();
  } catch { return false; }
}

function hasLocalVision(): boolean {
  try {
    const { llmService } = require('../llm') as typeof import('../llm');
    return !!(llmService.isModelLoaded() && llmService.supportsVision());
  } catch { return false; }
}

/** What can read a receipt photo on this device right now. Honest for labels and error messages. */
export function receiptReaderAvailability(): { available: boolean; deviceOcr: boolean; localVision: boolean; readerId: string; readerName: string } {
  const deviceOcr = hasDeviceOcr();
  const localVision = hasLocalVision();
  const readerId = deviceOcr ? 'device-ocr' : localVision ? 'local-vision' : 'none';
  const readerName = deviceOcr ? 'Device text reader (OCR)' : localVision ? 'Local vision model' : 'No receipt reader';
  return { available: deviceOcr || localVision, deviceOcr, localVision, readerId, readerName };
}

function extensionOf(input: ReceiptImageInput): string {
  const mime = (input.mimeType ?? '').toLowerCase();
  if (mime.includes('png')) return 'png';
  if (mime.includes('webp')) return 'webp';
  if (mime.includes('heic')) return 'heic';
  return 'jpg';
}

function fileSystem(): any {
  const mod = require('react-native-fs');
  return mod?.default ?? mod;
}

/** A real file path for the image. Base64 image data is written to a temporary cache file and removed later. */
async function fileForInput(input: ReceiptImageInput): Promise<{ path: string; temp: boolean }> {
  const uri = (input.uri ?? '').trim();
  if (uri) return { path: uri.replace(/^file:\/\//, ''), temp: false };
  if (!input.base64) throw new Error('The receipt image reader needs an image file path or base64 image data.');
  const fs = fileSystem();
  if (!fs?.CachesDirectoryPath || typeof fs.writeFile !== 'function') {
    throw new Error('This build cannot save the receipt image data to a temporary file for the device reader. Pass the saved photo path in image instead.');
  }
  const path = `${fs.CachesDirectoryPath}/receipt-ocr-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${extensionOf(input)}`;
  if (typeof fs.mkdir === 'function') await fs.mkdir(fs.CachesDirectoryPath).catch(() => undefined);
  await fs.writeFile(path, String(input.base64).replace(/\s+/g, ''), 'base64');
  return { path, temp: true };
}

async function removeTemp(file: { path: string; temp: boolean }): Promise<void> {
  if (!file.temp) return;
  try { await fileSystem().unlink(file.path); } catch { /* temporary cache file only */ }
}

/** Reads the image with the device OCR (ML Kit / Windows OCR) and rebuilds lines from its text pieces. */
async function readWithDeviceOcr(input: ReceiptImageInput): Promise<ReceiptReaderOutput> {
  const { readPictureText } = require('../textReader') as typeof import('../textReader');
  const { piecesToLines } = require('../../accounting/bankStatements/ocrLayout') as typeof import('../../accounting/bankStatements/ocrLayout');
  const file = await fileForInput(input);
  try {
    const pieces: OcrPiece[] | undefined = await readPictureText(file.path);
    if (!pieces) throw new Error('The device text reader is not available on this build.');
    const lines = piecesToLines(pieces);
    if (!lines.length) throw new Error('The device text reader found no text on this receipt image. Try a sharper photo or ask the person to paste the printed receipt text.');
    return { text: lines.join('\n') };
  } finally { await removeTemp(file); }
}

/** Reads the image with the loaded on-device vision model. Text from a model is treated as low confidence and reviewed. */
async function readWithLocalVision(input: ReceiptImageInput): Promise<ReceiptReaderOutput> {
  const { llmService } = require('../llm') as typeof import('../llm');
  if (!(llmService.isModelLoaded() && llmService.supportsVision())) throw new Error('No local vision model is loaded.');
  const file = await fileForInput(input);
  try {
    const uri = `file://${file.path}`;
    const image = { id: 'receipt-image', type: 'image' as const, uri, ...(input.mimeType ? { mimeType: input.mimeType } : {}) };
    const out: string = await llmService.generateResponse([
      { id: 'receipt-ocr', role: 'user', content: VISION_PROMPT, timestamp: Date.now(), attachments: [image] },
    ], { disableThinking: true, requireVision: true });
    const text = String(out ?? '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
    if (!text) throw new Error('The local vision model found no text on this receipt image. Try a sharper photo or ask the person to paste the printed receipt text.');
    return { text, confidence: 0.65 };
  } finally { await removeTemp(file); }
}

/**
 * The default receipt reader. It uses the device OCR when present, then the loaded local vision model.
 * Available is false when neither exists, so the caller reports the feature as unavailable instead of guessing.
 */
export function createDeviceReceiptReader(): ReceiptReader {
  return {
    get id() { return receiptReaderAvailability().readerId; },
    get name() { return receiptReaderAvailability().readerName; },
    available: () => receiptReaderAvailability().available,
    read: async (input) => {
      const status = receiptReaderAvailability();
      if (!status.available) throw new Error('No receipt image reader is available on this device. Ask the person to paste the printed receipt text instead.');
      if (status.deviceOcr) {
        try {
          return await readWithDeviceOcr(input);
        } catch (error) {
          if (!status.localVision) throw error;
        }
      }
      return readWithLocalVision(input);
    },
  };
}

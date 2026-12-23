/**
 * The on-device OCR adapter for receipt photos (audit C07). It uses the device text reader that already exists
 * for bank statement pictures (ML Kit on Android, Windows OCR on Windows) and rebuilds readable lines from the
 * OCR pieces. It reports unavailable plainly on devices without a text reader; it never guesses text.
 */
import type { ReceiptReader } from './receiptOcr';

export function createDeviceReceiptReader(): ReceiptReader {
  return {
    id: 'device-ocr',
    name: 'Device text reader (OCR)',
    available: () => {
      try {
        const { textReader } = require('../textReader') as typeof import('../textReader');
        return !!textReader();
      } catch {
        return false;
      }
    },
    read: async (input) => {
      const localPath = (input.uri ?? '').replace(/^file:\/\//, '');
      if (!localPath) {
        throw new Error('The device text reader needs a saved image file path. Pass the receipt photo path in image; do not paste base64 unless a vision reader is installed.');
      }
      const { readPictureText } = require('../textReader') as typeof import('../textReader');
      const pieces = await readPictureText(localPath);
      if (!pieces || pieces.length === 0) throw new Error('The device text reader found no text on this receipt image. Try a sharper photo or ask the person to paste the printed receipt text.');
      const { piecesToLines } = require('../../accounting/bankStatements/ocrLayout') as typeof import('../../accounting/bankStatements/ocrLayout');
      return { text: piecesToLines(pieces).join('\n') };
    },
  };
}

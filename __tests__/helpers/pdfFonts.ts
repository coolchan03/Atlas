import fs from 'node:fs';
import path from 'node:path';
import type { PdfFontOverrides } from '../../src/services/pdf/pdfFonts';

const FONT_DIR = path.resolve(__dirname, '..', '..', 'android', 'app', 'src', 'main', 'assets', 'fonts');

/** Real bundled PT Serif bytes for tests that typeset or export PDFs. */
export const testPdfFonts: PdfFontOverrides = {
  regular: new Uint8Array(fs.readFileSync(path.join(FONT_DIR, 'AtlasBook.ttf'))),
  bold: new Uint8Array(fs.readFileSync(path.join(FONT_DIR, 'AtlasBookBold.ttf'))),
  italic: new Uint8Array(fs.readFileSync(path.join(FONT_DIR, 'AtlasBookItalic.ttf'))),
};

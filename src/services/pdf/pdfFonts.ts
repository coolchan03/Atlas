/**
 * Bundled, licensed PDF font faces (PT Serif, SIL Open Font License 1.1).
 * The faces are read from the same assets the app ships, so exported PDFs embed real font streams.
 */
import fontkitModule from '@pdf-lib/fontkit';
import type { Font as FontkitFont } from '@pdf-lib/fontkit';

// fontkit's UMD build exposes named exports, while its ESM build exports one default object.
type FontkitCreate = { create: (buffer: Uint8Array, postscriptName?: string) => FontkitFont };
const fontkit = ((fontkitModule as unknown as { default?: FontkitCreate }).default ?? fontkitModule) as unknown as FontkitCreate;

export type PdfFontFace = 'regular' | 'bold' | 'italic';
export interface PdfFontSet { regular: Uint8Array; bold: Uint8Array; italic: Uint8Array }
export type PdfFontOverrides = Partial<Record<PdfFontFace, Uint8Array>>;
export type PdfAssetReader = (assetPath: string) => Promise<string>;

export const PDF_FONT_ASSETS: Readonly<Record<PdfFontFace, string>> = {
  regular: 'fonts/AtlasBook.ttf',
  bold: 'fonts/AtlasBookBold.ttf',
  italic: 'fonts/AtlasBookItalic.ttf',
};

export const PDF_FONT_FAMILY = 'PT Serif';

export class PdfExportError extends Error {
  code: 'fonts-unavailable' | 'fonts-invalid' | 'unsupported-glyph';
  affectedText?: string;
  constructor(code: PdfExportError['code'], message: string, affectedText?: string) {
    super(message);
    this.name = 'PdfExportError';
    this.code = code;
    if (affectedText !== undefined) this.affectedText = affectedText;
  }
}

function decodeBase64(base64: string): Uint8Array {
  const clean = base64.replace(/\s+/g, '');
  if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(clean, 'base64'));
  const binary = atob(clean);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

async function readBundledAsset(assetPath: string): Promise<string> {
  // Lazy require keeps pure Node tests and web builds from loading the native module early.
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const mod = require('react-native-fs');
  const RNFS = mod?.default ?? mod;
  if (typeof RNFS?.readFileAssets !== 'function') {
    throw new PdfExportError('fonts-unavailable', 'The bundled PDF fonts are not available in this build. Export the book again in the app after reinstalling, or install the Android, Windows or web build.');
  }
  try {
    return await RNFS.readFileAssets(assetPath, 'base64');
  } catch (error) {
    throw new PdfExportError('fonts-unavailable', `The bundled PDF font ${assetPath} could not be read: ${(error as Error)?.message || String(error)}`);
  }
}

let cached: Promise<PdfFontSet> | null = null;

/** Reads all three PDF faces. Tests may pass their own asset reader or font bytes. */
export async function loadPdfFontSet(overrides?: PdfFontOverrides, readAsset?: PdfAssetReader): Promise<PdfFontSet> {
  if (!overrides && !readAsset && cached) return cached;
  const loader = async (): Promise<PdfFontSet> => {
    const reader = readAsset ?? readBundledAsset;
    const out = {} as PdfFontSet;
    for (const face of ['regular', 'bold', 'italic'] as PdfFontFace[]) {
      const supplied = overrides?.[face];
      if (supplied) { out[face] = supplied; continue; }
      let base64 = '';
      try {
        base64 = await reader(PDF_FONT_ASSETS[face]);
      } catch (error) {
        if (error instanceof PdfExportError) throw error;
        throw new PdfExportError('fonts-unavailable', `The bundled PDF font ${PDF_FONT_ASSETS[face]} could not be read: ${(error as Error)?.message || String(error)}`);
      }
      if (!base64 || !base64.trim()) {
        throw new PdfExportError('fonts-unavailable', `The bundled PDF font ${PDF_FONT_ASSETS[face]} is empty. Export the book again in the app.`);
      }
      out[face] = decodeBase64(base64);
    }
    for (const face of ['regular', 'bold', 'italic'] as PdfFontFace[]) {
      try {
        const parsed = fontkit.create(out[face]);
        if (!parsed || !parsed.numGlyphs) throw new Error('no glyphs');
      } catch (error) {
        throw new PdfExportError('fonts-invalid', `The bundled PDF font ${PDF_FONT_ASSETS[face]} is damaged or not a readable font: ${(error as Error)?.message || String(error)}`);
      }
    }
    return out;
  };
  const pending = loader();
  if (!overrides && !readAsset) {
    cached = pending;
    pending.catch(() => { cached = null; });
  }
  return pending;
}

/** Clears the process-wide font cache (tests and asset updates). */
export function clearPdfFontCache(): void { cached = null; }

const kitFonts = new WeakMap<Uint8Array, FontkitFont>();

export function fontkitFor(bytes: Uint8Array): FontkitFont {
  const existing = kitFonts.get(bytes);
  if (existing) return existing;
  const parsed = fontkit.create(bytes);
  kitFonts.set(bytes, parsed);
  return parsed;
}

/** Returns the characters the bundled face cannot draw, with a short affected snippet. */
export function findUnsupportedCharacters(text: string, bytes: Uint8Array): { characters: string[]; snippet: string } {
  const font = fontkitFor(bytes);
  const missing = new Set<string>();
  for (const char of Array.from(String(text ?? ''))) {
    const code = char.codePointAt(0) ?? 0;
    if (code === 10 || code === 13 || code === 9) continue;
    if (!font.hasGlyphForCodePoint(code)) missing.add(char);
  }
  const snippet = Array.from(String(text ?? '')).filter((char) => missing.has(char)).slice(0, 40).join('');
  return { characters: [...missing], snippet };
}

/**
 * Checks text against a font face before drawing. Unsupported text fails with the affected
 * characters and snippet, so the export never silently draws empty boxes.
 */
export function assertTextSupported(text: string, bytes: Uint8Array, face: PdfFontFace = 'regular'): void {
  const missing = findUnsupportedCharacters(text, bytes);
  if (!missing.characters.length) return;
  const shown = missing.characters.slice(0, 12).join(' ');
  throw new PdfExportError(
    'unsupported-glyph',
    `The bundled PDF font ${PDF_FONT_FAMILY} (${face}) cannot show these characters: ${shown}. Affected text: "${missing.snippet}". The manuscript is unchanged. Change the text or use a supported script, then export again.`,
    missing.snippet,
  );
}

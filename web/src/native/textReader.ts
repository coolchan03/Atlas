// AtlasTextReader for the Windows build: reads the words in a picture with the text reader built into Windows
// (desktop/lib/ocr.cjs), and answers in the same shape as the phone's AtlasImageCrop.readText (ML Kit), so the
// app reads text from pictures the same way on both. Absent outside the Windows app.
import { registerNativeModule } from './registry';

type Piece = { text: string; left: number; top: number; width: number; height: number };
type Read = { width: number; height: number; lines: Piece[] };
type Host = { ocr?: { available?: boolean; read: (uris: string[], opts?: { language?: string }) => Promise<any> } };

const host = () => (globalThis as any).atlasHost as Host | undefined;

function unwrap<T>(value: any): T {
  if (value && value.__err) throw new Error(value.__err.message || 'The picture could not be read.');
  return value as T;
}

if (host()?.ocr?.available) {
  registerNativeModule('AtlasTextReader', {
    async readText(uri: string): Promise<Read> {
      const [first] = unwrap<Array<Read & { error?: string }>>(await host()!.ocr!.read([uri]));
      if (!first || first.error) throw new Error(first?.error || 'The picture could not be read.');
      return { width: first.width, height: first.height, lines: first.lines || [] };
    },
  });
}

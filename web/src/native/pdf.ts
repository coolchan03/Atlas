// PDFExtractorModule for the web / Windows builds, on pdf.js: text, page count, per-page text, page -> PNG.
import { registerNativeModule } from './registry';
import { fs, norm, dirName } from '../host/fs';

let lib: Promise<any> | null = null;
async function pdfjs() {
  return (lib ??= (async () => {
    const mod: any = await import('pdfjs-dist/build/pdf.mjs');
    const worker: any = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
    mod.GlobalWorkerOptions.workerSrc = worker.default;
    return mod;
  })());
}
const docs = new Map<string, Promise<any>>();
async function open(path: string) {
  const p = norm(path);
  let d = docs.get(p);
  if (!d) {
    d = (async () => {
      const lib = await pdfjs();
      const data = await fs().readFile(p);
      return lib.getDocument({ data: data.slice(), isEvalSupported: false, useSystemFonts: true }).promise;
    })();
    d.catch(() => docs.delete(p));
    docs.set(p, d);
    if (docs.size > 4) { const first = docs.keys().next().value as string; void docs.get(first)?.then((x: any) => x.destroy()).catch(() => undefined); docs.delete(first); }
  }
  return d;
}
async function pageText(doc: any, i: number): Promise<string> {
  const page = await doc.getPage(i + 1);
  const tc = await page.getTextContent();
  let out = '';
  let lastY: number | null = null;
  let lastEnd: number | null = null;
  for (const it of tc.items as Array<{ str: string; transform: number[]; width?: number; hasEOL?: boolean }>) {
    const y = it.transform?.[5];
    const x = it.transform?.[4];
    const size = Math.abs(it.transform?.[0] || it.transform?.[3] || 10) || 10;
    if (lastY !== null && y !== undefined && Math.abs(y - lastY) > 2 && out && !out.endsWith('\n')) { out += '\n'; lastEnd = null; }
    // Items on one line are separate runs of text: keep a gap between them, and a wide one between table columns,
    // so a statement row reads "12/03   Card purchase   45.10" and not "12/03Card purchase45.10".
    if (lastEnd !== null && x !== undefined && it.str && out && !/\s$/.test(out)) {
      const gap = x - lastEnd;
      if (gap > size * 1.5) out += '   ';
      else if (gap > size * 0.15) out += ' ';
    }
    out += it.str;
    if (it.hasEOL) { out += '\n'; lastEnd = null; }
    else if (x !== undefined && typeof it.width === 'number') lastEnd = x + it.width;
    lastY = y ?? lastY;
  }
  page.cleanup();
  return out.replace(/[ \t]+\n/g, '\n').trim();
}

registerNativeModule('PDFExtractorModule', {
  async extractText(path: string, maxChars: number) {
    const doc = await open(path);
    let out = '';
    for (let i = 0; i < doc.numPages && out.length < maxChars; i++) out += (await pageText(doc, i)) + '\n\n';
    return out.slice(0, maxChars).trim();
  },
  async pageCount(path: string) { return (await open(path)).numPages as number; },
  /** Where `text` is on one page (0-based), as boxes in PDF points from the bottom left, with the font size. Same shape as Android. */
  async findText(path: string, index: number, text: string) {
    const doc = await open(path);
    if (!text || index < 0 || index >= doc.numPages) return [];
    const page = await doc.getPage(index + 1);
    const tc = await page.getTextContent();
    // Each character's place, spread evenly over its item; items are joined as one string so a match may cross items.
    const chars: Array<{ x0: number; x1: number; y: number; size: number }> = [];
    let all = '';
    for (const it of tc.items as Array<{ str: string; transform: number[]; width?: number }>) {
      const size = Math.abs(it.transform?.[0] || it.transform?.[3] || 10) || 10;
      const x = it.transform?.[4] ?? 0;
      const y = it.transform?.[5] ?? 0;
      const step = it.str.length ? (it.width ?? size * 0.5 * it.str.length) / it.str.length : 0;
      for (let i = 0; i < it.str.length; i++) chars.push({ x0: x + step * i, x1: x + step * (i + 1), y, size });
      all += it.str;
    }
    page.cleanup();
    const out: Array<{ left: number; right: number; bottom: number; top: number; fontSize: number }> = [];
    for (let at = all.indexOf(text); at >= 0; at = all.indexOf(text, at + text.length)) {
      const span = chars.slice(at, at + text.length);
      const size = Math.max(...span.map((c) => c.size));
      out.push({
        left: Math.min(...span.map((c) => c.x0)), right: Math.max(...span.map((c) => c.x1)),
        bottom: Math.min(...span.map((c) => c.y)) - size * 0.25, top: Math.max(...span.map((c) => c.y)) + size * 0.85, fontSize: size,
      });
    }
    return out;
  },
  async extractPages(path: string, start: number, count: number) {
    const doc = await open(path);
    const out: string[] = [];
    for (let i = start; i < Math.min(doc.numPages, start + count); i++) out.push(await pageText(doc, i));
    return out;
  },
  async renderPage(path: string, index: number, maxWidth: number) {
    const doc = await open(path);
    const page = await doc.getPage(index + 1);
    const base = page.getViewport({ scale: 1 });
    const scale = Math.min(3, maxWidth / base.width);
    const vp = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(vp.width);
    canvas.height = Math.ceil(vp.height);
    await page.render({ canvasContext: canvas.getContext('2d')!, viewport: vp }).promise;
    const blob: Blob = await new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('render failed'))), 'image/png'));
    const out = `/atlas/cache/pdf-pages/${Date.now()}-${index}.png`;
    await fs().mkdir(dirName(out));
    await fs().writeFile(out, blob);
    page.cleanup();
    return out;
  },
});

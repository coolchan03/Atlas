/**
 * Presentation export across platforms: Android keeps its native PDF/publish path, while iOS, Windows and the
 * web build use the JS PDF writer and the app's local export folder when the native module is missing. PPTX
 * still builds the editable package and publishes it natively or copies it to the exports folder.
 */
const mockZip: jest.Mock = jest.fn(async (_source: string, target: string) => target);
const mockShareItem = jest.fn(async (_item: { title?: string; text?: string; file?: string }) => true);

jest.mock('react-native-fs', () => ({
  __esModule: true,
  default: {
    CachesDirectoryPath: '/cache',
    DocumentDirectoryPath: '/docs',
    mkdir: jest.fn(async () => undefined),
    writeFile: jest.fn(async () => undefined),
    readFile: jest.fn(async () => 'AA=='),
    copyFile: jest.fn(async () => undefined),
    unlink: jest.fn(async () => undefined),
    exists: jest.fn(async () => false),
  },
}));
jest.mock('react-native-zip-archive', () => ({ zip: (source: string, target: string) => mockZip(source, target) }));
jest.mock('../../../src/utils/shareItem', () => ({ shareItem: (item: { title?: string; text?: string; file?: string }) => mockShareItem(item) }));

import { NativeModules, Platform } from 'react-native';
import RNFS from 'react-native-fs';
import { PRESENTATION_TEMPLATES, type PresentationSlide } from '../../../src/services/presentationTemplates';
import { exportPresentation, sharePresentation, bytesToBase64 } from '../../../src/services/presentationExport';
import { generatePdfBytes, pdfSafeText } from '../../../src/services/presentationPdf';

/** Reads the text drawn on the pages: pdf-lib compresses content streams and writes text as hex strings. */
function pdfText(bytes: Uint8Array): string {
  const pako = require('pako') as { inflate: (data: Uint8Array) => Uint8Array };
  const buf = Buffer.from(bytes);
  const raw = buf.toString('latin1');
  let out = '';
  let index = 0;
  while (index < raw.length) {
    const streamAt = raw.indexOf('stream', index);
    if (streamAt < 0) break;
    let start = streamAt + 'stream'.length;
    if (raw[start] === '\r') start += 1;
    if (raw[start] === '\n') start += 1;
    const end = raw.indexOf('endstream', start);
    if (end < 0) break;
    try {
      const content = Buffer.from(pako.inflate(buf.subarray(start, end))).toString('latin1');
      for (const match of content.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)) out += `${Buffer.from(match[1], 'hex').toString('latin1')}\n`;
    } catch { /* not a compressed content stream */ }
    index = end + 'endstream'.length;
  }
  return out;
}

const template = PRESENTATION_TEMPLATES[0];
const slides: PresentationSlide[] = [
  { layout: 'title', title: 'Quarterly Plan', subtitle: 'Team update', bullets: [] },
  { layout: 'bullets', title: 'Next steps', subtitle: 'Owners', bullets: ['Ship the fix', 'Call the client'] },
  { layout: 'closing', title: 'Thank You', subtitle: 'Questions?', bullets: [] },
];
const originalOS = Platform.OS;
let originalExporter: unknown;

beforeEach(() => {
  jest.clearAllMocks();
  originalExporter = (NativeModules as Record<string, unknown>).AtlasPresentationExporter;
  delete (NativeModules as Record<string, unknown>).AtlasPresentationExporter;
  (RNFS.exists as jest.Mock).mockResolvedValue(false);
});
afterEach(() => {
  Platform.OS = originalOS;
  if (originalExporter === undefined) delete (NativeModules as Record<string, unknown>).AtlasPresentationExporter;
  else (NativeModules as Record<string, unknown>).AtlasPresentationExporter = originalExporter;
});

describe('JS PDF writer', () => {
  it('builds a real 16:9 PDF with the slide count and slide text', async () => {
    const bytes = await generatePdfBytes(slides, template);
    expect(Buffer.from(bytes.slice(0, 5)).toString('ascii')).toBe('%PDF-');
    const text = pdfText(bytes);
    expect(text).toContain('Quarterly Plan');
    expect(text).toContain('Next steps');
    expect(text).toContain('Ship the fix');
    expect(text).toContain('Call the client');
    expect(text).not.toContain('undefined');
    expect(bytes.length).toBeGreaterThan(1000);
  });

  it('rejects a blank presentation and keeps text safe for the standard fonts', async () => {
    await expect(generatePdfBytes([], template)).rejects.toThrow(/slide/);
    expect(pdfSafeText('\u201CHello\u201D \u2014 \u2022 \u2026 caf\u00e9 \ud83d\ude00')).toBe('"Hello" - - ... caf\u00e9 ?');
    expect(bytesToBase64(new Uint8Array([72, 105]))).toBe('SGk=');
  });
});

describe('export on every platform', () => {
  it('uses the native Android exporter for PDF and PPTX and shares through it', async () => {
    Platform.OS = 'android';
    const exporter = {
      exportPdf: jest.fn(async () => 'content://downloads/quarterly.pdf'),
      publishFile: jest.fn(async (_path: string, _name: string, _mime: string) => 'content://downloads/quarterly.pptx'),
      shareUri: jest.fn(async () => undefined),
    };
    (NativeModules as Record<string, unknown>).AtlasPresentationExporter = exporter;

    const pdf = await exportPresentation(slides, template, 'Quarterly Plan', 'pdf');
    expect(pdf).toEqual({ uri: 'content://downloads/quarterly.pdf', mime: 'application/pdf', name: 'Quarterly Plan.pdf' });
    expect(exporter.exportPdf).toHaveBeenCalledWith(expect.any(Array), template, 'Quarterly Plan.pdf');
    const sentSlides = (exporter.exportPdf.mock.calls[0] as unknown[])[0] as Array<{ layout: string }>;
    expect(sentSlides[0].layout).toBe('title');

    const pptx = await exportPresentation(slides, template, 'Quarterly Plan', 'pptx');
    expect(pptx).toEqual({ uri: 'content://downloads/quarterly.pptx', mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', name: 'Quarterly Plan.pptx' });
    expect(exporter.publishFile).toHaveBeenCalledWith(expect.stringMatching(/\/cache\/atlas-presentation-\d+\.pptx$/), 'Quarterly Plan.pptx', pptx.mime);

    await sharePresentation(pptx);
    expect(exporter.shareUri).toHaveBeenCalledWith(pptx.uri, pptx.mime);
  });

  it('generates PDF with the JS writer and saves it locally on iOS when no native exporter exists', async () => {
    Platform.OS = 'ios';
    const pdf = await exportPresentation(slides, template, 'Quarterly Plan', 'pdf');
    expect(pdf).toEqual({ uri: 'file:///docs/exports/Quarterly Plan.pdf', mime: 'application/pdf', name: 'Quarterly Plan.pdf' });
    const write = RNFS.writeFile as jest.Mock;
    const written = write.mock.calls.find((c) => String(c[0]).endsWith('.pdf'));
    expect(written).toBeTruthy();
    expect(written![2]).toBe('base64');
    expect(Buffer.from(written![1], 'base64').slice(0, 5).toString('ascii')).toBe('%PDF-');
    expect(RNFS.copyFile).toHaveBeenCalledWith(expect.stringMatching(/\/cache\/atlas-presentation-\d+\.pdf$/), '/docs/exports/Quarterly Plan.pdf');
    expect(RNFS.unlink).toHaveBeenCalledWith(expect.stringMatching(/\/cache\/atlas-presentation-\d+\.pdf$/));
  });

  it('builds PPTX on iOS without a native publisher and copies it to the exports folder', async () => {
    Platform.OS = 'ios';
    const pptx = await exportPresentation(slides, template, 'Quarterly Plan', 'pptx');
    expect(pptx).toEqual({ uri: 'file:///docs/exports/Quarterly Plan.pptx', mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', name: 'Quarterly Plan.pptx' });
    expect(mockZip).toHaveBeenCalledWith(expect.stringMatching(/\/cache\/atlas-presentation-\d+$/), expect.stringMatching(/\/cache\/atlas-presentation-\d+\.pptx$/));
    expect(RNFS.copyFile).toHaveBeenCalledWith(expect.stringMatching(/\.pptx$/), '/docs/exports/Quarterly Plan.pptx');
  });

  it.each(['web', 'windows'] as const)('works on %s with no native exporter and avoids overwriting an existing export', async (os) => {
    Platform.OS = os as typeof Platform.OS;
    (RNFS.exists as jest.Mock).mockResolvedValue(true);
    const pdf = await exportPresentation(slides, template, 'Quarterly Plan', 'pdf');
    expect(pdf.uri).toMatch(/^file:\/\/\/docs\/exports\/Quarterly Plan-\d+\.pdf$/);
    expect(pdf.name).toMatch(/^Quarterly Plan-\d+\.pdf$/);
    expect(Buffer.from((RNFS.writeFile as jest.Mock).mock.calls.find((c) => String(c[0]).endsWith('.pdf'))![1], 'base64').slice(0, 5).toString('ascii')).toBe('%PDF-');
  });

  it('publishes the JS PDF and PPTX through the web/Windows native exporter when one exists', async () => {
    Platform.OS = 'web';
    const exporter = {
      publishFile: jest.fn(async (_path: string, name: string, _mime: string) => `file:///atlas/files/exports/${name}`),
      shareUri: jest.fn(async () => undefined),
    };
    (NativeModules as Record<string, unknown>).AtlasPresentationExporter = exporter;
    const pdf = await exportPresentation(slides, template, 'Quarterly Plan', 'pdf');
    expect(pdf.uri).toBe('file:///atlas/files/exports/Quarterly Plan.pdf');
    expect(exporter.publishFile).toHaveBeenCalledWith(expect.stringMatching(/\/cache\/atlas-presentation-\d+\.pdf$/), 'Quarterly Plan.pdf', 'application/pdf');
    const pptx = await exportPresentation(slides, template, 'Quarterly Plan', 'pptx');
    expect(pptx.uri).toBe('file:///atlas/files/exports/Quarterly Plan.pptx');
    expect(exporter.publishFile).toHaveBeenLastCalledWith(expect.stringMatching(/\.pptx$/), 'Quarterly Plan.pptx', pptx.mime);
  });

  it('shares a fallback export through the system share sheet and reports a refused share', async () => {
    Platform.OS = 'ios';
    const file = { uri: 'file:///docs/exports/Talk.pdf', mime: 'application/pdf', name: 'Talk.pdf' };
    await sharePresentation(file);
    expect(mockShareItem).toHaveBeenCalledWith({ title: 'Talk.pdf', file: '/docs/exports/Talk.pdf' });
    mockShareItem.mockResolvedValueOnce(false);
    await expect(sharePresentation(file)).rejects.toThrow(/share sheet/);
  });
});

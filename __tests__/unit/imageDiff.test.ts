/** Audit F28: the web screenshot regression check detects changed pixels, size changes and missing screenshots. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

const { decodePng, comparePngBuffers } = require('../../scripts/lib/imageDiff.cjs');
const { compareDirectories, main: diffMain } = require('../../scripts/visual-diff.cjs');

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function crc32(buffer: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const label = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([label, data])), 0);
  return Buffer.concat([length, label, data, crc]);
}

function makePng(width: number, height: number, fill: (x: number, y: number) => [number, number, number, number]): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  const raw = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y += 1) {
    const row = y * (1 + width * 4);
    raw[row] = 0;
    for (let x = 0; x < width; x += 1) {
      const [r, g, b, a] = fill(x, y);
      const at = row + 1 + x * 4;
      raw[at] = r; raw[at + 1] = g; raw[at + 2] = b; raw[at + 3] = a;
    }
  }
  return Buffer.concat([SIGNATURE, chunk('IHDR', header), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const solid = (r: number, g: number, b: number, a = 255) => () => [r, g, b, a] as [number, number, number, number];

describe('image diff helpers', () => {
  it('decodes an RGBA PNG and treats identical images as the same', () => {
    const png = makePng(4, 3, solid(12, 34, 56, 200));
    const decoded = decodePng(png);
    expect(decoded).toMatchObject({ width: 4, height: 3 });
    expect(decoded.data.length).toBe(4 * 3 * 4);
    expect(comparePngBuffers(png, png).ok).toBe(true);
  });

  it('fails when changed pixels exceed the ratio limit and when image sizes differ', () => {
    const base = makePng(10, 10, solid(10, 10, 10));
    const oneRow = makePng(10, 10, (x, y) => (y === 0 ? [200, 200, 200, 255] : [10, 10, 10, 255]));
    const within = comparePngBuffers(base, oneRow, { thresholdRatio: 0.2 });
    expect(within).toMatchObject({ ok: true, differingPixels: 10, totalPixels: 100 });
    const over = comparePngBuffers(base, oneRow, { thresholdRatio: 0.05 });
    expect(over.ok).toBe(false);
    expect(over.diffRatio).toBeCloseTo(0.1);
    const resized = comparePngBuffers(base, makePng(12, 10, solid(10, 10, 10)));
    expect(resized).toMatchObject({ ok: false, sameSize: false });
  });

  it('rejects files that are not supported PNGs', () => {
    expect(() => decodePng(Buffer.from('not a png'))).toThrow(/Not a PNG/);
  });

  it('compares folders, reports missing and new screenshots, and labels the check as web regression only', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-visual-diff-'));
    try {
      const baseDir = path.join(root, 'base');
      const curDir = path.join(root, 'current');
      fs.mkdirSync(baseDir); fs.mkdirSync(curDir);
      const screen = makePng(8, 8, solid(30, 40, 50));
      fs.writeFileSync(path.join(baseDir, 'home-phone.png'), screen);
      fs.writeFileSync(path.join(curDir, 'home-phone.png'), screen);
      expect(compareDirectories(baseDir, curDir).ok).toBe(true);

      fs.writeFileSync(path.join(curDir, 'new-size.png'), makePng(8, 8, solid(1, 2, 3)));
      const extra = compareDirectories(baseDir, curDir);
      expect(extra.extra).toEqual(['new-size.png']);
      expect(extra.ok).toBe(true);

      fs.unlinkSync(path.join(curDir, 'home-phone.png'));
      const missing = compareDirectories(baseDir, curDir);
      expect(missing.ok).toBe(false);
      expect(missing.missing).toEqual(['home-phone.png']);

      fs.writeFileSync(path.join(curDir, 'home-phone.png'), makePng(8, 8, solid(220, 220, 220)));
      const changed = compareDirectories(baseDir, curDir, { threshold: 0.01 });
      expect(changed.ok).toBe(false);
      const io = { log: jest.fn(), error: jest.fn() };
      expect(diffMain(['--baseline', baseDir, '--current', curDir], io)).toBe(1);
      expect(io.log.mock.calls.flat().join(' ')).toContain('Web screenshot regression check only');
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
});

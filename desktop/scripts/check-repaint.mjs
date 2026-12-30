// Used by the engine probe to check that the image engine really repaints only the white part of a mask.
//   node scripts/check-repaint.mjs mask <out.png> <side>                writes a mask with a white square in the middle
//   node scripts/check-repaint.mjs compare <before.png> <after.png>     fails unless the middle changed far more than the rest
import { readFileSync, writeFileSync } from 'node:fs';
import { deflateSync, inflateSync, crc32 } from 'node:zlib';

const inside = (x, y, w, h) => x >= w / 4 && x < (3 * w) / 4 && y >= h / 4 && y < (3 * h) / 4;

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), 8 + data.length);
  return out;
}

function writeMask(path, side) {
  const rows = Buffer.alloc((side * 3 + 1) * side);
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
    if (inside(x, y, side, side)) rows.fill(255, y * (side * 3 + 1) + 1 + x * 3, y * (side * 3 + 1) + 4 + x * 3);
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(side, 0); head.writeUInt32BE(side, 4); head.set([8, 2, 0, 0, 0], 8);
  writeFileSync(path, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]));
}

/** An 8-bit RGB or RGBA, non-interlaced PNG, which is what the engine writes. */
function read(path) {
  const file = readFileSync(path);
  let at = 8, width = 0, height = 0, channels = 0;
  const data = [];
  while (at < file.length) {
    const size = file.readUInt32BE(at), type = file.toString('ascii', at + 4, at + 8), body = file.subarray(at + 8, at + 8 + size);
    if (type === 'IHDR') {
      width = body.readUInt32BE(0); height = body.readUInt32BE(4);
      if (body[8] !== 8 || ![2, 6].includes(body[9]) || body[12] !== 0) throw new Error(`Unexpected PNG kind in ${path}`);
      channels = body[9] === 6 ? 4 : 3;
    }
    if (type === 'IDAT') data.push(body);
    at += 12 + size;
  }
  const raw = inflateSync(Buffer.concat(data)), line = width * channels, pixels = Buffer.alloc(line * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (line + 1)];
    for (let i = 0; i < line; i++) {
      const a = i >= channels ? pixels[y * line + i - channels] : 0, b = y ? pixels[(y - 1) * line + i] : 0, c = y && i >= channels ? pixels[(y - 1) * line + i - channels] : 0;
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      const guess = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][filter];
      pixels[y * line + i] = (raw[y * (line + 1) + 1 + i] + guess) & 255;
    }
  }
  return { width, height, channels, pixels };
}

const [, , job, first, second] = process.argv;
if (job === 'mask') writeMask(first, Number(second));
else if (job === 'compare') {
  const before = read(first), after = read(second);
  if (before.width !== after.width || before.height !== after.height) throw new Error('The pictures differ in size');
  const sum = [0, 0], count = [0, 0];
  for (let y = 0; y < before.height; y++) for (let x = 0; x < before.width; x++) {
    const where = inside(x, y, before.width, before.height) ? 0 : 1;
    for (let c = 0; c < 3; c++) sum[where] += Math.abs(before.pixels[(y * before.width + x) * before.channels + c] - after.pixels[(y * after.width + x) * after.channels + c]);
    count[where] += 3;
  }
  const [middle, rest] = [sum[0] / count[0], sum[1] / count[1]];
  console.log(`average change: inside the mask ${middle.toFixed(1)}, outside ${rest.toFixed(1)}`);
  if (!(middle > 8 && middle > rest * 2)) throw new Error('The engine did not repaint mainly inside the white part of the mask');
} else throw new Error('Use "mask" or "compare"');

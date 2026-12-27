'use strict';
/**
 * Small PNG decoder and image comparison for the web screenshot regression check (audit F28). It supports 8-bit
 * non-interlaced RGB and RGBA PNGs, which is what Chromium and Playwright screenshots use. It has no native
 * dependency. It is a regression aid, not proof that installed Android or Windows screens look right.
 */
const zlib = require('node:zlib');

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  return pb <= pc ? b : c;
}

function filterAddend(filter, neighbors) {
  const { left, up, upLeft } = neighbors;
  if (filter === 1) return left;
  if (filter === 2) return up;
  if (filter === 3) return Math.floor((left + up) / 2);
  if (filter === 4) return paeth(left, up, upLeft);
  return 0;
}

function readPngChunk(header, buffer, chunk) {
  if (chunk.type === 'IHDR') {
    header.width = buffer.readUInt32BE(chunk.start);
    header.height = buffer.readUInt32BE(chunk.start + 4);
    header.bitDepth = buffer[chunk.start + 8];
    header.colorType = buffer[chunk.start + 9];
    header.interlace = buffer[chunk.start + 12];
  } else if (chunk.type === 'IDAT') {
    header.idat.push(buffer.subarray(chunk.start, chunk.end));
  }
}

function readPngHeader(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 33 || !buffer.subarray(0, 8).equals(SIGNATURE)) {
    throw new Error('Not a PNG file.');
  }
  const header = { width: 0, height: 0, bitDepth: 0, colorType: 0, interlace: 0, idat: [] };
  for (let offset = 8; offset + 8 <= buffer.length;) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    const start = offset + 8;
    const end = start + length;
    if (end + 4 > buffer.length) throw new Error('Truncated PNG chunk.');
    readPngChunk(header, buffer, { type, start, end });
    if (type === 'IEND') break;
    offset = end + 4;
  }
  if (!header.width || !header.height) throw new Error('PNG has no size.');
  if (header.bitDepth !== 8 || header.interlace !== 0 || (header.colorType !== 2 && header.colorType !== 6)) {
    throw new Error(`Unsupported PNG format (bitDepth=${header.bitDepth}, colorType=${header.colorType}, interlace=${header.interlace}). Use 8-bit non-interlaced RGB or RGBA.`);
  }
  return header;
}

function unfilterScanlines(raw, image) {
  const { width, height, channels } = image;
  const stride = width * channels;
  if (raw.length < height * (stride + 1)) throw new Error('PNG pixel data is shorter than expected.');
  const pixels = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)];
    if (filter > 4) throw new Error(`Unsupported PNG filter ${filter}.`);
    const rowStart = y * (stride + 1) + 1;
    const outStart = y * stride;
    for (let x = 0; x < stride; x += 1) {
      const left = x >= channels ? pixels[outStart + x - channels] : 0;
      const up = y > 0 ? pixels[outStart - stride + x] : 0;
      const upLeft = y > 0 && x >= channels ? pixels[outStart - stride + x - channels] : 0;
      pixels[outStart + x] = (raw[rowStart + x] + filterAddend(filter, { left, up, upLeft })) & 0xff;
    }
  }
  return pixels;
}

function toRgba(pixels, image) {
  const { width, height, channels } = image;
  if (channels === 4) return pixels;
  const rgba = Buffer.alloc(width * height * 4);
  for (let i = 0, j = 0; i < pixels.length; i += 3, j += 4) {
    rgba[j] = pixels[i]; rgba[j + 1] = pixels[i + 1]; rgba[j + 2] = pixels[i + 2]; rgba[j + 3] = 255;
  }
  return rgba;
}

/** Reads a PNG buffer into { width, height, data } where data is RGBA bytes. */
function decodePng(buffer) {
  const header = readPngHeader(buffer);
  const channels = header.colorType === 6 ? 4 : 3;
  const raw = zlib.inflateSync(Buffer.concat(header.idat));
  const image = { width: header.width, height: header.height, channels };
  const pixels = unfilterScanlines(raw, image);
  return { width: header.width, height: header.height, data: toRgba(pixels, image) };
}

/**
 * Compares two PNG buffers. A pixel counts as different when any channel differs by more than pixelDelta.
 * ok is true when both images have the same size and the share of differing pixels is at most thresholdRatio.
 */
function comparePngBuffers(baseline, current, options = {}) {
  const thresholdRatio = typeof options.thresholdRatio === 'number' ? options.thresholdRatio : 0.002;
  const pixelDelta = typeof options.pixelDelta === 'number' ? options.pixelDelta : 12;
  const a = decodePng(baseline);
  const b = decodePng(current);
  if (a.width !== b.width || a.height !== b.height) {
    return {
      ok: false, sameSize: false, width: a.width, height: a.height, currentWidth: b.width, currentHeight: b.height,
      totalPixels: a.width * a.height, differingPixels: a.width * a.height, diffRatio: 1, thresholdRatio, pixelDelta,
    };
  }
  const totalPixels = a.width * a.height;
  let differingPixels = 0;
  for (let i = 0; i < totalPixels * 4; i += 4) {
    if (Math.abs(a.data[i] - b.data[i]) > pixelDelta || Math.abs(a.data[i + 1] - b.data[i + 1]) > pixelDelta ||
        Math.abs(a.data[i + 2] - b.data[i + 2]) > pixelDelta || Math.abs(a.data[i + 3] - b.data[i + 3]) > pixelDelta) {
      differingPixels += 1;
    }
  }
  const diffRatio = totalPixels ? differingPixels / totalPixels : 0;
  return {
    ok: diffRatio <= thresholdRatio, sameSize: true, width: a.width, height: a.height,
    totalPixels, differingPixels, diffRatio, thresholdRatio, pixelDelta,
  };
}

module.exports = { decodePng, comparePngBuffers };

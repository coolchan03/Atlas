/** The colour-adjustment JavaScript included in the drawing page (clamp, grey, POINT filters, blur, adjust). */
export const EDITOR_FILTERS_SCRIPT = `
const clamp = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
const grey = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;
const POINT = {
  brighter: (r, g, b) => [r + 25, g + 25, b + 25],
  darker: (r, g, b) => [r - 25, g - 25, b - 25],
  contrast: (r, g, b) => [(r - 128) * 1.25 + 128, (g - 128) * 1.25 + 128, (b - 128) * 1.25 + 128],
  softer: (r, g, b) => [(r - 128) * 0.8 + 128, (g - 128) * 0.8 + 128, (b - 128) * 0.8 + 128],
  vivid: (r, g, b) => { const l = grey(r, g, b); return [l + (r - l) * 1.35, l + (g - l) * 1.35, l + (b - l) * 1.35]; },
  muted: (r, g, b) => { const l = grey(r, g, b); return [l + (r - l) * 0.65, l + (g - l) * 0.65, l + (b - l) * 0.65]; },
  grayscale: (r, g, b) => { const l = grey(r, g, b); return [l, l, l]; },
  sepia: (r, g, b) => [r * 0.393 + g * 0.769 + b * 0.189, r * 0.349 + g * 0.686 + b * 0.168, r * 0.272 + g * 0.534 + b * 0.131],
  warmer: (r, g, b) => [r + 18, g + 4, b - 14],
  cooler: (r, g, b) => [r - 14, g + 2, b + 18],
  invert: (r, g, b) => [255 - r, 255 - g, 255 - b],
};

function blurred(src, px) { const c = make(src.width, src.height); const x = ctx(c); x.filter = 'blur(' + px + 'px)'; x.drawImage(src, 0, 0); return x.getImageData(0, 0, c.width, c.height).data; }

function adjust(kind) {
  const layer = activeLayer(); if (!layer) return;
  keep();
  const W = layer.canvas.width, H = layer.canvas.height;
  const image = ctx(layer.canvas).getImageData(0, 0, W, H), d = image.data;
  const sel = bounds() ? maskData() : null;
  const soft = kind === 'blur' ? blurred(layer.canvas, Math.max(3, Math.round(W / 150))) : kind === 'sharpen' ? blurred(layer.canvas, 2) : null;
  for (let i = 0; i < d.length; i += 4) {
    const w = sel ? (sel[i + 3] > 20 ? 1 : 0) : 1;
    if (!w) continue;
    let next;
    if (kind === 'blur') next = [soft[i], soft[i + 1], soft[i + 2]];
    else if (kind === 'sharpen') next = [d[i] * 1.7 - soft[i] * 0.7, d[i + 1] * 1.7 - soft[i + 1] * 0.7, d[i + 2] * 1.7 - soft[i + 2] * 0.7];
    else next = POINT[kind](d[i], d[i + 1], d[i + 2]);
    d[i] = clamp(next[0]); d[i + 1] = clamp(next[1]); d[i + 2] = clamp(next[2]);
  }
  ctx(layer.canvas).putImageData(image, 0, 0); done();
}
`;

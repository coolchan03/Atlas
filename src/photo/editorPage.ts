/**
 * The drawing page behind the photo editor: the picture, the selection painted on it, and every pixel change. It loads
 * nothing from anywhere and talks to the app only by message. A change always stays inside the selection when there is
 * one, including a repaint by an image model, so the rest of the picture is never touched. Pure: builds the page text.
 */
export const EDITOR_MAX_SIDE = 2048;

export interface EditorState { type: 'state'; selected: boolean; canUndo: boolean; canRedo: boolean; width: number; height: number }
export type EditorMessage =
  | { type: 'ready' }
  | EditorState
  | { type: 'export'; dataUrl: string }
  | { type: 'repaint'; image: string; mask: string }
  | { type: 'error'; message: string };

export function parseEditorMessage(raw: string): EditorMessage | null {
  try {
    const data = JSON.parse(raw) as { type?: unknown };
    return typeof data?.type === 'string' ? (data as EditorMessage) : null;
  } catch { return null; }
}

const SCRIPT = `
const post = (o) => window.ReactNativeWebView.postMessage(JSON.stringify(o));
const make = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const view = document.getElementById('view');
const vx = view.getContext('2d');
let work = make(1, 1), mask = make(1, 1), tool = 'brush', size = 40, past = [], future = [], repaintBox = null, drag = null, scale = 1;
const ctx = (c) => c.getContext('2d', { willReadFrequently: true });

function maskData() { return ctx(mask).getImageData(0, 0, mask.width, mask.height).data; }
function bounds() {
  const d = maskData(); let x0 = mask.width, y0 = mask.height, x1 = -1, y1 = -1;
  for (let y = 0; y < mask.height; y++) for (let x = 0; x < mask.width; x++) {
    if (d[(y * mask.width + x) * 4 + 3] > 20) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}
function draw() {
  scale = Math.min(window.innerWidth / work.width, window.innerHeight / work.height, 1) || 1;
  view.width = Math.max(1, Math.round(work.width * scale)); view.height = Math.max(1, Math.round(work.height * scale));
  vx.drawImage(work, 0, 0, view.width, view.height);
  vx.globalAlpha = 0.45; vx.drawImage(mask, 0, 0, view.width, view.height); vx.globalAlpha = 1;
  if (drag && drag.box) { vx.strokeStyle = ACCENT; vx.lineWidth = 2; vx.strokeRect(drag.box.x * scale, drag.box.y * scale, drag.box.w * scale, drag.box.h * scale); }
}
function report() { post({ type: 'state', selected: !!bounds(), canUndo: past.length > 0, canRedo: future.length > 0, width: work.width, height: work.height }); }
const snapshot = () => ({ w: work.width, h: work.height, data: ctx(work).getImageData(0, 0, work.width, work.height) });
function restore(s) { work = make(s.w, s.h); ctx(work).putImageData(s.data, 0, 0); mask = make(s.w, s.h); }
function keep() { past.push(snapshot()); if (past.length > 12) past.shift(); future = []; }
function done() { draw(); report(); }

const clamp = (v) => v < 0 ? 0 : v > 255 ? 255 : v;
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
/** A blurred copy of the whole picture, for blur and sharpen. */
function blurred(px) { const c = make(work.width, work.height); const x = ctx(c); x.filter = 'blur(' + px + 'px)'; x.drawImage(work, 0, 0); return x.getImageData(0, 0, c.width, c.height).data; }

function adjust(kind) {
  keep();
  const image = ctx(work).getImageData(0, 0, work.width, work.height), d = image.data;
  const sel = bounds() ? maskData() : null;
  const soft = kind === 'blur' ? blurred(Math.max(3, Math.round(work.width / 150))) : kind === 'sharpen' ? blurred(2) : null;
  for (let i = 0; i < d.length; i += 4) {
    const w = sel ? (sel[i + 3] > 20 ? 1 : 0) : 1;
    if (!w) continue;
    let next;
    if (kind === 'blur') next = [soft[i], soft[i + 1], soft[i + 2]];
    else if (kind === 'sharpen') next = [d[i] * 1.7 - soft[i] * 0.7, d[i + 1] * 1.7 - soft[i + 1] * 0.7, d[i + 2] * 1.7 - soft[i + 2] * 0.7];
    else next = POINT[kind](d[i], d[i + 1], d[i + 2]);
    d[i] = clamp(next[0]); d[i + 1] = clamp(next[1]); d[i + 2] = clamp(next[2]);
  }
  ctx(work).putImageData(image, 0, 0); done();
}

/** Fills the selection from its surroundings, working inward. Good for small marks and objects on plain backgrounds. */
function remove() {
  const box = bounds(); if (!box) return post({ type: 'error', message: 'Select what to remove first.' });
  keep();
  const image = ctx(work).getImageData(0, 0, work.width, work.height), d = image.data, sel = maskData();
  const W = work.width, H = work.height, hole = new Uint8Array(W * H);
  let open = [];
  for (let y = box.y; y < box.y + box.h; y++) for (let x = box.x; x < box.x + box.w; x++) { const p = y * W + x; if (sel[p * 4 + 3] > 20) { hole[p] = 1; open.push(p); } }
  const all = open.slice();
  while (open.length) {
    const left = [], filled = [];
    for (const p of open) {
      const x = p % W, y = (p / W) | 0; let r = 0, g = 0, b = 0, n = 0;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const q = ny * W + nx; if (hole[q]) continue; r += d[q * 4]; g += d[q * 4 + 1]; b += d[q * 4 + 2]; n++;
      }
      if (n) filled.push([p, r / n, g / n, b / n]); else left.push(p);
    }
    if (!filled.length) break;
    for (const [p, r, g, b] of filled) { d[p * 4] = r; d[p * 4 + 1] = g; d[p * 4 + 2] = b; hole[p] = 0; }
    open = left;
  }
  for (let round = 0; round < 30; round++) for (const p of all) {
    const x = p % W, y = (p / W) | 0; if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) continue;
    for (let c = 0; c < 3; c++) d[p * 4 + c] = (d[(p - 1) * 4 + c] + d[(p + 1) * 4 + c] + d[(p - W) * 4 + c] + d[(p + W) * 4 + c]) / 4;
  }
  ctx(work).putImageData(image, 0, 0); mask = make(W, H); done();
}

function reshape(next) { keep(); work = next; mask = make(next.width, next.height); done(); }
function crop() {
  const b = bounds(); if (!b) return post({ type: 'error', message: 'Select the part to keep first.' });
  const c = make(b.w, b.h); ctx(c).drawImage(work, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h); reshape(c);
}
function rotate() { const c = make(work.height, work.width); const x = ctx(c); x.translate(c.width, 0); x.rotate(Math.PI / 2); x.drawImage(work, 0, 0); reshape(c); }
function flip() { const c = make(work.width, work.height); const x = ctx(c); x.translate(c.width, 0); x.scale(-1, 1); x.drawImage(work, 0, 0); reshape(c); }
function text(words) {
  keep();
  const b = bounds(), x = ctx(work), px = Math.max(16, Math.round(work.width / 14));
  x.font = px + 'px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineWidth = Math.max(2, px / 10); x.strokeStyle = 'black'; x.fillStyle = 'white';
  const cx = b ? b.x + b.w / 2 : work.width / 2, cy = b ? b.y + b.h / 2 : work.height - px;
  x.strokeText(words, cx, cy, work.width); x.fillText(words, cx, cy, work.width);
  mask = make(work.width, work.height); done();
}

/** Sends the square around the selection, and its mask, to be repainted at the model's own size. */
function repaint(SIDE) {
  const b = bounds(); if (!b) return post({ type: 'error', message: 'Select the part to change first.' });
  const side = Math.min(Math.max(b.w, b.h) * 1.3, Math.max(work.width, work.height));
  const w = Math.min(Math.round(side), work.width), h = Math.min(Math.round(side), work.height);
  const x = Math.round(Math.min(Math.max(b.x + b.w / 2 - w / 2, 0), work.width - w));
  const y = Math.round(Math.min(Math.max(b.y + b.h / 2 - h / 2, 0), work.height - h));
  repaintBox = { x, y, w, h };
  const part = make(SIDE, SIDE); ctx(part).drawImage(work, x, y, w, h, 0, 0, SIDE, SIDE);
  const m = make(SIDE, SIDE), mx = ctx(m); mx.fillStyle = 'black'; mx.fillRect(0, 0, SIDE, SIDE);
  const white = make(w, h), wx = ctx(white); wx.drawImage(mask, x, y, w, h, 0, 0, w, h); wx.globalCompositeOperation = 'source-in'; wx.fillStyle = 'white'; wx.fillRect(0, 0, w, h);
  mx.drawImage(white, 0, 0, SIDE, SIDE);
  post({ type: 'repaint', image: part.toDataURL('image/png'), mask: m.toDataURL('image/png') });
}
/** Puts the repainted square back, only where the selection was, with a soft edge. */
function applyRepaint(dataUrl) {
  if (!repaintBox) return;
  const img = new Image();
  img.onload = () => {
    const { x, y, w, h } = repaintBox;
    keep();
    const soft = make(w, h), sx = ctx(soft); sx.filter = 'blur(' + Math.max(1, Math.round(w / 200)) + 'px)'; sx.drawImage(mask, x, y, w, h, 0, 0, w, h);
    const part = make(w, h), px = ctx(part); px.drawImage(img, 0, 0, w, h);
    const painted = px.getImageData(0, 0, w, h), weight = sx.getImageData(0, 0, w, h).data, hard = ctx(mask).getImageData(x, y, w, h).data;
    const under = ctx(work).getImageData(x, y, w, h);
    for (let i = 0; i < under.data.length; i += 4) {
      if (hard[i + 3] <= 20) continue;
      const a = weight[i + 3] / 255;
      for (let c = 0; c < 3; c++) under.data[i + c] = under.data[i + c] * (1 - a) + painted.data[i + c] * a;
    }
    ctx(work).putImageData(under, x, y); mask = make(work.width, work.height); repaintBox = null; done();
  };
  img.onerror = () => post({ type: 'error', message: 'The new picture could not be read.' });
  img.src = dataUrl;
}

function at(e) { const r = view.getBoundingClientRect(); return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale }; }
function stroke(from, to) {
  const x = ctx(mask); x.strokeStyle = x.fillStyle = ACCENT; x.lineCap = 'round'; x.lineJoin = 'round'; x.lineWidth = size / scale;
  x.globalCompositeOperation = tool === 'erase' ? 'destination-out' : 'source-over';
  x.beginPath(); x.moveTo(from.x, from.y); x.lineTo(to.x + 0.01, to.y); x.stroke(); x.globalCompositeOperation = 'source-over';
}
view.addEventListener('pointerdown', (e) => { view.setPointerCapture(e.pointerId); const p = at(e); drag = { start: p, last: p, box: null }; if (tool !== 'box') stroke(p, p); draw(); });
view.addEventListener('pointermove', (e) => {
  if (!drag) return; const p = at(e);
  if (tool === 'box') drag.box = { x: Math.min(p.x, drag.start.x), y: Math.min(p.y, drag.start.y), w: Math.abs(p.x - drag.start.x), h: Math.abs(p.y - drag.start.y) };
  else stroke(drag.last, p);
  drag.last = p; draw();
});
view.addEventListener('pointerup', () => {
  if (drag && drag.box) { const x = ctx(mask); x.fillStyle = ACCENT; x.fillRect(drag.box.x, drag.box.y, drag.box.w, drag.box.h); }
  drag = null; done();
});

window.photo = {
  load(dataUrl) {
    const img = new Image();
    img.onload = () => {
      const fit = Math.min(1, MAX / Math.max(img.width, img.height));
      work = make(Math.max(1, Math.round(img.width * fit)), Math.max(1, Math.round(img.height * fit)));
      ctx(work).drawImage(img, 0, 0, work.width, work.height); mask = make(work.width, work.height); past = []; future = []; repaintBox = null; done();
    };
    img.onerror = () => post({ type: 'error', message: 'This picture could not be opened.' });
    img.src = dataUrl;
  },
  tool(name) { tool = name; },
  brush(px) { size = px; },
  selectAll() { const x = ctx(mask); x.fillStyle = ACCENT; x.fillRect(0, 0, mask.width, mask.height); done(); },
  clear() { mask = make(work.width, work.height); done(); },
  invert() { const c = make(work.width, work.height), x = ctx(c); x.fillStyle = ACCENT; x.fillRect(0, 0, c.width, c.height); x.globalCompositeOperation = 'destination-out'; x.drawImage(mask, 0, 0); x.globalCompositeOperation = 'source-over'; mask = c; done(); },
  adjust, remove, crop, rotate, flip, text, repaint, applyRepaint,
  undo() { if (!past.length) return; future.push(snapshot()); restore(past.pop()); done(); },
  redo() { if (!future.length) return; past.push(snapshot()); restore(future.pop()); done(); },
  export() { post({ type: 'export', dataUrl: work.toDataURL('image/png') }); },
};
window.addEventListener('resize', draw);
post({ type: 'ready' });
`;

export function editorPage(background: string, accent: string): string {
  return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; style-src 'unsafe-inline'; img-src data: blob:">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<style>html,body{margin:0;height:100%;overflow:hidden;background:${background}}body{display:flex;align-items:center;justify-content:center}canvas{touch-action:none}</style>
</head><body><canvas id="view"></canvas><script>const MAX = ${EDITOR_MAX_SIDE};const ACCENT = ${JSON.stringify(accent)};${SCRIPT}</script></body></html>`;
}

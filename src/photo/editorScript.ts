/**
 * The JavaScript inside the photo/drawing page. It owns the layer canvases, the selection mask, sticker
 * objects (added pictures and emojis), history, and the image operations. It loads nothing and talks to
 * the app only through messages. `MAX` and `ACCENT` are supplied by editorPage().
 */
import { EDITOR_FILTERS_SCRIPT } from './editorFiltersScript';
import { EDITOR_SHAPES_SCRIPT } from './editorShapesScript';

export const EDITOR_SCRIPT = `
const post = (o) => window.ReactNativeWebView.postMessage(JSON.stringify(o));
const make = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, w); c.height = Math.max(1, h); return c; };
const view = document.getElementById('view');
const vx = view.getContext('2d');
const ctx = (c) => c.getContext('2d', { willReadFrequently: true });
const TOOLS = { brush: 1, box: 1, erase: 1, draw: 1, paintfill: 1, eraser: 1, line: 1, rect: 1, ellipse: 1, triangle: 1 };
const SHAPE_TOOLS = { line: 1, rect: 1, ellipse: 1, triangle: 1 };
let layers = [], active = 0, stickers = [], selectedSticker = null, layerSeq = 0, stickerSeq = 0;
let mask = make(1, 1), tool = 'draw', paintSize = 12, selectSize = 40, size = 40, colour = '#111111', shapeFillOn = false;
let drag = null, repaintBox = null, scale = 1, past = [], future = [];
const MAX_HISTORY = 8, HISTORY_BYTES = 96 * 1024 * 1024;

const docCanvas = () => (layers.length ? layers[0].canvas : null);
const docW = () => { const d = docCanvas(); return d ? d.width : 0; };
const docH = () => { const d = docCanvas(); return d ? d.height : 0; };
const activeLayer = () => layers[active] || null;
const activeCtx = () => { const l = activeLayer(); return l ? ctx(l.canvas) : null; };
const cloneCanvas = (src) => { const c = make(src.width, src.height); ctx(c).drawImage(src, 0, 0); return c; };
const findSticker = (id) => { if (id === null || id === undefined) return null; for (let i = 0; i < stickers.length; i++) if (stickers[i].id === id) return stickers[i]; return null; };

function maskData() { return ctx(mask).getImageData(0, 0, mask.width, mask.height).data; }
function bounds() {
  const d = maskData(); let x0 = mask.width, y0 = mask.height, x1 = -1, y1 = -1;
  for (let y = 0; y < mask.height; y++) for (let x = 0; x < mask.width; x++) {
    if (d[(y * mask.width + x) * 4 + 3] > 20) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}
function ensureMask() { const W = docW() || 1, H = docH() || 1; if (mask.width !== W || mask.height !== H) mask = make(W, H); }

function flattened() {
  const out = make(docW() || 1, docH() || 1);
  const x = out.getContext('2d');
  for (let i = 0; i < layers.length; i++) if (layers[i].visible !== false) x.drawImage(layers[i].canvas, 0, 0);
  for (let i = 0; i < stickers.length; i++) drawSticker(x, stickers[i]);
  return out;
}

function draw() {
  const W = docW(), H = docH();
  if (!W || !H) { view.width = 1; view.height = 1; return; }
  scale = Math.min(window.innerWidth / W, window.innerHeight / H, 1) || 1;
  view.width = Math.max(1, Math.round(W * scale)); view.height = Math.max(1, Math.round(H * scale));
  const flat = flattened();
  vx.setTransform(1, 0, 0, 1, 0, 0);
  vx.clearRect(0, 0, view.width, view.height);
  vx.drawImage(flat, 0, 0, view.width, view.height);
  vx.globalAlpha = 0.45; vx.drawImage(mask, 0, 0, view.width, view.height); vx.globalAlpha = 1;
  if (drag && drag.box) { vx.strokeStyle = ACCENT; vx.lineWidth = 2; vx.strokeRect(drag.box.x * scale, drag.box.y * scale, drag.box.w * scale, drag.box.h * scale); }
  const sel = findSticker(selectedSticker);
  if (sel) {
    vx.strokeStyle = ACCENT; vx.lineWidth = 2;
    vx.strokeRect(sel.x * scale, sel.y * scale, sel.w * scale, sel.h * scale);
    const hs = 14;
    vx.fillStyle = ACCENT;
    vx.fillRect((sel.x + sel.w) * scale - hs / 2, (sel.y + sel.h) * scale - hs / 2, hs, hs);
  }
}
function report() {
  post({ type: 'state', selected: !!bounds(), canUndo: past.length > 0, canRedo: future.length > 0, width: docW(), height: docH(),
    layers: layers.map((l) => l.name), activeLayer: active, sticker: !!findSticker(selectedSticker) });
}
const done = () => { draw(); report(); };

function snapBytes(s) { return s.w * s.h * 4 * Math.max(1, s.layers.length); }
function snapshot() {
  return {
    w: docW(), h: docH(), active: active,
    layers: layers.map((l) => ({ name: l.name, visible: l.visible !== false, canvas: cloneCanvas(l.canvas) })),
    stickers: stickers.map((s) => Object.assign({}, s)),
  };
}
function restore(s) {
  layers = s.layers.map((l) => ({ name: l.name, visible: l.visible !== false, canvas: cloneCanvas(l.canvas) }));
  active = Math.max(0, Math.min(s.active || 0, layers.length - 1));
  stickers = s.stickers.map((x) => Object.assign({}, x));
  if (!findSticker(selectedSticker)) selectedSticker = null;
  mask = make(s.w || 1, s.h || 1);
  repaintBox = null; drag = null;
}
function keep() {
  past.push(snapshot());
  while (past.length > MAX_HISTORY) past.shift();
  let total = 0;
  for (let i = past.length - 1; i >= 0; i--) {
    total += snapBytes(past[i]);
    if (total > HISTORY_BYTES && i < past.length - 1) { past = past.slice(i + 1); break; }
  }
  future = [];
}

${EDITOR_FILTERS_SCRIPT}
${EDITOR_SHAPES_SCRIPT}
function hexToRgb(hex) {
  const v = String(hex);
  if (!/^#[0-9a-fA-F]{6}$/.test(v)) return [0, 0, 0];
  return [parseInt(v.slice(1, 3), 16), parseInt(v.slice(3, 5), 16), parseInt(v.slice(5, 7), 16)];
}

/** Fills the selection from its surroundings, working inward. Good for small marks and objects on plain backgrounds. */
function remove() {
  const layer = activeLayer(); if (!layer) return;
  const box = bounds(); if (!box) return post({ type: 'error', message: 'Select what to remove first.' });
  const W = docW(), H = docH();
  if (!W || !H) return;
  keep();
  const d = ctx(flattened()).getImageData(0, 0, W, H).data, sel = maskData();
  const hole = new Uint8Array(W * H); const open = [];
  for (let y = box.y; y < box.y + box.h; y++) for (let x = box.x; x < box.x + box.w; x++) {
    const p = y * W + x; if (sel[p * 4 + 3] > 20) { hole[p] = 1; open.push(p); }
  }
  const all = open.slice();
  let pending = open;
  while (pending.length) {
    const left = [], filled = [];
    for (const p of pending) {
      const x = p % W, y = (p / W) | 0; let r = 0, g = 0, b = 0, n = 0;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const q = ny * W + nx; if (hole[q]) continue; r += d[q * 4]; g += d[q * 4 + 1]; b += d[q * 4 + 2]; n++;
      }
      if (n) filled.push([p, r / n, g / n, b / n]); else left.push(p);
    }
    if (!filled.length) break;
    for (const [p, r, g, b] of filled) { d[p * 4] = r; d[p * 4 + 1] = g; d[p * 4 + 2] = b; hole[p] = 0; }
    pending = left;
  }
  for (let round = 0; round < 30; round++) for (const p of all) {
    const x = p % W, y = (p / W) | 0; if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) continue;
    for (let c = 0; c < 3; c++) d[p * 4 + c] = (d[(p - 1) * 4 + c] + d[(p + 1) * 4 + c] + d[(p - W) * 4 + c] + d[(p + W) * 4 + c]) / 4;
  }
  const target = ctx(layer.canvas).getImageData(0, 0, W, H);
  for (let i = 0; i < target.data.length; i += 4) if (sel[i + 3] > 20) {
    target.data[i] = d[i]; target.data[i + 1] = d[i + 1]; target.data[i + 2] = d[i + 2]; target.data[i + 3] = 255;
  }
  ctx(layer.canvas).putImageData(target, 0, 0); mask = make(W, H); done();
}

function reshapeLayers(makeNext) {
  const W = docW(), H = docH();
  layers = layers.map((l) => ({ name: l.name, visible: l.visible !== false, canvas: makeNext(l.canvas, W, H) }));
}
function mapStickers(fn) { stickers = stickers.map(fn).filter((s) => !!s); if (!findSticker(selectedSticker)) selectedSticker = null; }

function crop() {
  const b = bounds(); if (!b) return post({ type: 'error', message: 'Select the part to keep first.' });
  const W = docW(), H = docH(); if (!W || !H) return;
  keep();
  reshapeLayers((src) => { const c = make(b.w, b.h); ctx(c).drawImage(src, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h); return c; });
  mapStickers((s) => {
    if (s.x + s.w <= b.x || s.x >= b.x + b.w || s.y + s.h <= b.y || s.y >= b.y + b.h) return null;
    return Object.assign({}, s, { x: s.x - b.x, y: s.y - b.y });
  });
  mask = make(b.w, b.h); done();
}
function rotate() {
  const W = docW(), H = docH(); if (!W || !H) return;
  keep();
  reshapeLayers((src) => { const c = make(H, W); const x = ctx(c); x.translate(c.width, 0); x.rotate(Math.PI / 2); x.drawImage(src, 0, 0); return c; });
  mapStickers((s) => Object.assign({}, s, { x: H - (s.y + s.h), y: s.x, w: s.h, h: s.w, rot: (s.rot || 0) + 90 }));
  mask = make(H, W); done();
}
function flip() {
  const W = docW(), H = docH(); if (!W || !H) return;
  keep();
  reshapeLayers((src) => { const c = make(W, H); const x = ctx(c); x.translate(W, 0); x.scale(-1, 1); x.drawImage(src, 0, 0); return c; });
  mapStickers((s) => Object.assign({}, s, { x: W - (s.x + s.w) }));
  mask = make(W, H); done();
}
function text(words) {
  const layer = activeLayer(); if (!layer) return;
  keep();
  const b = bounds(), x = ctx(layer.canvas), W = layer.canvas.width, H = layer.canvas.height, px = Math.max(16, Math.round(W / 14));
  x.font = px + 'px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineWidth = Math.max(2, px / 10); x.strokeStyle = 'black'; x.fillStyle = 'white';
  const cx = b ? b.x + b.w / 2 : W / 2, cy = b ? b.y + b.h / 2 : H - px;
  x.strokeText(words, cx, cy, W); x.fillText(words, cx, cy, W);
  mask = make(W, H); done();
}

function resetDoc(canvas, name) {
  layers = [{ name: name, visible: true, canvas: canvas }]; active = 0; layerSeq = 1;
  stickers = []; selectedSticker = null; stickerSeq = 0;
  mask = make(canvas.width, canvas.height); past = []; future = []; repaintBox = null; drag = null;
}
function load(dataUrl) {
  if (typeof dataUrl !== 'string' || dataUrl.indexOf('data:image/') !== 0) return post({ type: 'error', message: 'This picture could not be opened.' });
  const img = new Image();
  img.onload = () => {
    const fit = Math.min(1, MAX / Math.max(img.width, img.height));
    const c = make(Math.max(1, Math.round(img.width * fit)), Math.max(1, Math.round(img.height * fit)));
    ctx(c).drawImage(img, 0, 0, c.width, c.height);
    resetDoc(c, 'Layer 1'); done();
  };
  img.onerror = () => post({ type: 'error', message: 'This picture could not be opened.' });
  img.src = dataUrl;
}
function newCanvas() {
  const c = make(1024, 1024); const x = ctx(c); x.fillStyle = '#ffffff'; x.fillRect(0, 0, 1024, 1024);
  resetDoc(c, 'Layer 1'); done();
}

function addLayer() {
  const W = docW(), H = docH(); if (!W || !H) return post({ type: 'error', message: 'Start a drawing or open a photo first.' });
  keep();
  layerSeq += 1;
  layers.splice(active + 1, 0, { name: 'Layer ' + layerSeq, visible: true, canvas: make(W, H) });
  active = active + 1; done();
}
function deleteLayer() {
  if (!layers.length) return;
  if (layers.length <= 1) return post({ type: 'error', message: 'A drawing needs at least one layer.' });
  keep();
  layers.splice(active, 1);
  active = Math.max(0, Math.min(active, layers.length - 1));
  done();
}
function selectLayer(index) {
  const i = Number(index);
  if (!layers.length || !Number.isInteger(i) || i < 0 || i >= layers.length) return;
  active = i; done();
}

function addImage(dataUrl) {
  const W = docW(), H = docH(); if (!W || !H) return post({ type: 'error', message: 'Start a drawing or open a photo first.' });
  if (typeof dataUrl !== 'string' || dataUrl.indexOf('data:image/') !== 0 || dataUrl.length > 32 * 1024 * 1024) return post({ type: 'error', message: 'That image could not be added.' });
  const img = new Image();
  img.onload = () => {
    const fit = Math.min((W * 0.6) / img.width, (H * 0.6) / img.height, 1);
    const w = Math.max(24, Math.round(img.width * fit)), h = Math.max(24, Math.round(img.height * fit));
    keep();
    stickerSeq += 1;
    const s = { id: stickerSeq, kind: 'image', img: img, x: Math.round((W - w) / 2), y: Math.round((H - h) / 2), w: w, h: h, rot: 0 };
    stickers.push(s); selectedSticker = s.id; done();
  };
  img.onerror = () => post({ type: 'error', message: 'That image could not be added.' });
  img.src = dataUrl;
}
function addEmoji(emoji) {
  const W = docW(), H = docH(); if (!W || !H) return post({ type: 'error', message: 'Start a drawing or open a photo first.' });
  const glyph = typeof emoji === 'string' ? emoji.trim() : '';
  if (!glyph || glyph.length > 16) return post({ type: 'error', message: 'Pick an emoji to add.' });
  keep();
  stickerSeq += 1;
  const side = Math.max(48, Math.round(Math.min(W, H) * 0.2));
  const s = { id: stickerSeq, kind: 'emoji', text: glyph, x: Math.round((W - side) / 2), y: Math.round((H - side) / 2), w: side, h: side, rot: 0 };
  stickers.push(s); selectedSticker = s.id; done();
}
function resizeSticker(factor) {
  const s = findSticker(selectedSticker); if (!s) return post({ type: 'error', message: 'Add or tap a picture or emoji first.' });
  const f = Number(factor); if (!Number.isFinite(f) || f <= 0) return;
  const W = docW(), H = docH(), maxSide = Math.max(W, H) * 2;
  const ratio = s.w / s.h;
  let w = s.w * f, h = s.h * f;
  if (w < 24) { w = 24; h = w / ratio; }
  if (h < 24) { h = 24; w = h * ratio; }
  if (w > maxSide) { w = maxSide; h = w / ratio; }
  if (h > maxSide) { h = maxSide; w = h * ratio; }
  keep();
  const cx = s.x + s.w / 2, cy = s.y + s.h / 2;
  s.w = Math.round(w); s.h = Math.round(h);
  s.x = Math.round(cx - s.w / 2); s.y = Math.round(cy - s.h / 2);
  done();
}
function removeSticker() {
  const s = findSticker(selectedSticker); if (!s) return post({ type: 'error', message: 'Tap the picture or emoji to select it first.' });
  keep();
  stickers = stickers.filter((x) => x.id !== s.id);
  selectedSticker = null; done();
}

/** Sends the square around the selection, and its mask, to be repainted at the model's own size. */
function repaint(SIDE) {
  const b = bounds(); if (!b) return post({ type: 'error', message: 'Select the part to change first.' });
  const W = docW(), H = docH(); if (!W || !H) return post({ type: 'error', message: 'Open a picture first.' });
  const side = Math.min(Math.max(b.w, b.h) * 1.3, Math.max(W, H));
  const w = Math.min(Math.round(side), W), h = Math.min(Math.round(side), H);
  const x = Math.round(Math.min(Math.max(b.x + b.w / 2 - w / 2, 0), W - w));
  const y = Math.round(Math.min(Math.max(b.y + b.h / 2 - h / 2, 0), H - h));
  repaintBox = { x: x, y: y, w: w, h: h };
  const flat = flattened();
  const part = make(SIDE, SIDE); ctx(part).drawImage(flat, x, y, w, h, 0, 0, SIDE, SIDE);
  const m = make(SIDE, SIDE), mx = ctx(m); mx.fillStyle = 'black'; mx.fillRect(0, 0, SIDE, SIDE);
  const white = make(w, h), wx = ctx(white); wx.drawImage(mask, x, y, w, h, 0, 0, w, h); wx.globalCompositeOperation = 'source-in'; wx.fillStyle = 'white'; wx.fillRect(0, 0, w, h);
  mx.drawImage(white, 0, 0, SIDE, SIDE);
  post({ type: 'repaint', image: part.toDataURL('image/png'), mask: m.toDataURL('image/png') });
}
/** Sends the whole drawing, fitted in a square, with an all-white mask so the image model can rework it. */
function draftForModel(SIDE) {
  const W = docW(), H = docH(); if (!W || !H) return post({ type: 'error', message: 'Start a drawing or open a photo first.' });
  const flat = flattened();
  const out = make(SIDE, SIDE); const x = ctx(out); x.fillStyle = '#ffffff'; x.fillRect(0, 0, SIDE, SIDE);
  const fit = Math.min(SIDE / W, SIDE / H);
  const w = Math.max(1, Math.round(W * fit)), h = Math.max(1, Math.round(H * fit));
  const ox = Math.round((SIDE - w) / 2), oy = Math.round((SIDE - h) / 2);
  x.drawImage(flat, ox, oy, w, h);
  const m = make(SIDE, SIDE), mx = ctx(m); mx.fillStyle = '#ffffff'; mx.fillRect(0, 0, SIDE, SIDE);
  post({ type: 'draft-edit', image: out.toDataURL('image/png'), mask: m.toDataURL('image/png') });
}
/** Puts the repainted square back, only where the selection was, with a soft edge. */
function applyRepaint(dataUrl) {
  const layer = activeLayer();
  if (!repaintBox || !layer) return;
  const box = repaintBox;
  const img = new Image();
  img.onload = () => {
    const W = layer.canvas.width, H = layer.canvas.height;
    const x = box.x, y = box.y, w = box.w, h = box.h;
    keep();
    const soft = make(w, h), sx = ctx(soft); sx.filter = 'blur(' + Math.max(1, Math.round(w / 200)) + 'px)'; sx.drawImage(mask, x, y, w, h, 0, 0, w, h);
    const part = make(w, h), px = ctx(part); px.drawImage(img, 0, 0, w, h);
    const painted = px.getImageData(0, 0, w, h), weight = sx.getImageData(0, 0, w, h).data, hard = ctx(mask).getImageData(x, y, w, h).data;
    const c = ctx(layer.canvas);
    const under = c.getImageData(x, y, w, h);
    for (let i = 0; i < under.data.length; i += 4) {
      if (hard[i + 3] <= 20) continue;
      const a = weight[i + 3] / 255;
      for (let k = 0; k < 3; k++) under.data[i + k] = under.data[i + k] * (1 - a) + painted.data[i + k] * a;
      under.data[i + 3] = Math.max(under.data[i + 3], Math.round(255 * a));
    }
    c.putImageData(under, x, y); mask = make(W, H); repaintBox = null; done();
  };
  img.onerror = () => post({ type: 'error', message: 'The new picture could not be read.' });
  img.src = dataUrl;
}

function at(e) { const r = view.getBoundingClientRect(); return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale }; }
function selectionStroke(from, to) {
  const x = ctx(mask); x.strokeStyle = x.fillStyle = ACCENT; x.lineCap = 'round'; x.lineJoin = 'round'; x.lineWidth = selectSize / (scale || 1);
  x.globalCompositeOperation = tool === 'erase' ? 'destination-out' : 'source-over';
  x.beginPath(); x.moveTo(from.x, from.y); x.lineTo(to.x + 0.01, to.y); x.stroke(); x.globalCompositeOperation = 'source-over';
}
function paintStroke(from, to) {
  const x = activeCtx(); if (!x) return;
  x.lineCap = 'round'; x.lineJoin = 'round'; x.lineWidth = Math.max(1, paintSize / (scale || 1));
  if (tool === 'eraser') { x.globalCompositeOperation = 'destination-out'; x.strokeStyle = '#000000'; }
  else { x.globalCompositeOperation = 'source-over'; x.strokeStyle = colour; }
  x.beginPath(); x.moveTo(from.x, from.y); x.lineTo(to.x + 0.01, to.y); x.stroke(); x.globalCompositeOperation = 'source-over';
}
function fillAt(p) {
  const layer = activeLayer(); if (!layer) return;
  const W = layer.canvas.width, H = layer.canvas.height;
  const x0 = Math.floor(p.x), y0 = Math.floor(p.y);
  if (x0 < 0 || y0 < 0 || x0 >= W || y0 >= H) return;
  const c = ctx(layer.canvas), img = c.getImageData(0, 0, W, H), d = img.data;
  const start = (y0 * W + x0) * 4;
  const tr = d[start], tg = d[start + 1], tb = d[start + 2], ta = d[start + 3];
  const rgb = hexToRgb(colour), fr = rgb[0], fg = rgb[1], fb = rgb[2], fa = 255, tol = 32;
  if (Math.abs(tr - fr) <= tol && Math.abs(tg - fg) <= tol && Math.abs(tb - fb) <= tol && Math.abs(ta - fa) <= tol) return;
  const taken = new Uint8Array(W * H);
  const matches = (x, y) => {
    const q = y * W + x; if (taken[q]) return false;
    const i = q * 4;
    return Math.abs(d[i] - tr) <= tol && Math.abs(d[i + 1] - tg) <= tol && Math.abs(d[i + 2] - tb) <= tol && Math.abs(d[i + 3] - ta) <= tol;
  };
  keep();
  const stack = [x0, y0];
  while (stack.length) {
    const y = stack.pop(), sx = stack.pop();
    let x = sx;
    while (x >= 0 && matches(x, y)) x--;
    x++;
    let above = false, below = false;
    while (x < W && matches(x, y)) {
      const q = y * W + x, i = q * 4;
      d[i] = fr; d[i + 1] = fg; d[i + 2] = fb; d[i + 3] = fa; taken[q] = 1;
      if (y > 0) {
        const hit = matches(x, y - 1);
        if (hit && !above) { stack.push(x); stack.push(y - 1); above = true; } else if (!hit) above = false;
      }
      if (y < H - 1) {
        const hit = matches(x, y + 1);
        if (hit && !below) { stack.push(x); stack.push(y + 1); below = true; } else if (!hit) below = false;
      }
      x++;
    }
  }
  c.putImageData(img, 0, 0); mask = make(W, H); done();
}
function stickerHit(p) {
  const rad = 22 / (scale || 1);
  for (let i = stickers.length - 1; i >= 0; i--) {
    const s = stickers[i];
    if (p.x >= s.x + s.w - rad && p.x <= s.x + s.w + rad && p.y >= s.y + s.h - rad && p.y <= s.y + s.h + rad) return { sticker: s, handle: true };
    if (p.x >= s.x && p.x <= s.x + s.w && p.y >= s.y && p.y <= s.y + s.h) return { sticker: s, handle: false };
  }
  return null;
}
function isPaintTool() { return tool === 'draw' || tool === 'eraser' || tool === 'paintfill' || !!SHAPE_TOOLS[tool]; }

view.addEventListener('pointerdown', (e) => {
  if (!docW()) return;
  try { view.setPointerCapture(e.pointerId); } catch (_captureError) { /* pointer capture is optional */ }
  const p = at(e);
  if (isPaintTool()) {
    const hit = stickerHit(p);
    if (hit) {
      selectedSticker = hit.sticker.id;
      keep();
      drag = hit.handle
        ? { mode: 'sticker-resize', id: hit.sticker.id, anchorX: hit.sticker.x, anchorY: hit.sticker.y, ratio: hit.sticker.w / hit.sticker.h }
        : { mode: 'sticker-move', id: hit.sticker.id, startX: hit.sticker.x, startY: hit.sticker.y, startP: p };
      done(); return;
    }
    if (tool === 'paintfill') { fillAt(p); return; }
    if (SHAPE_TOOLS[tool]) {
      const layer = activeLayer(); if (!layer) return;
      keep();
      drag = { mode: 'shape', start: p, base: cloneCanvas(layer.canvas) };
      draw(); return;
    }
    keep(); drag = { mode: 'paint', last: p }; paintStroke(p, p); draw(); return;
  }
  drag = { start: p, last: p, box: null };
  if (tool !== 'box') selectionStroke(p, p);
  draw();
});
view.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const p = at(e);
  if (drag.mode === 'paint') { paintStroke(drag.last, p); drag.last = p; draw(); return; }
  if (drag.mode === 'shape') {
    const layer = activeLayer(); if (!layer) return;
    shapeBase(layer, drag.base);
    drawShape(drag.start, p);
    drag.last = p; draw(); return;
  }
  if (drag.mode === 'sticker-move') {
    const s = findSticker(drag.id); if (!s) return;
    const W = docW(), H = docH();
    s.x = Math.round(Math.max(-s.w * 0.5, Math.min(W - s.w * 0.5, drag.startX + (p.x - drag.startP.x))));
    s.y = Math.round(Math.max(-s.h * 0.5, Math.min(H - s.h * 0.5, drag.startY + (p.y - drag.startP.y))));
    draw(); return;
  }
  if (drag.mode === 'sticker-resize') {
    const s = findSticker(drag.id); if (!s) return;
    const W = docW(), H = docH(), maxW = Math.max(W, H) * 2;
    const wanted = Math.max(p.x - drag.anchorX, (p.y - drag.anchorY) * drag.ratio);
    let w = Math.max(24, Math.min(maxW, wanted)), h = w / drag.ratio;
    if (h < 24) { h = 24; w = Math.min(maxW, h * drag.ratio); }
    s.w = Math.round(w); s.h = Math.round(h);
    draw(); return;
  }
  if (tool === 'box') drag.box = { x: Math.min(p.x, drag.start.x), y: Math.min(p.y, drag.start.y), w: Math.abs(p.x - drag.start.x), h: Math.abs(p.y - drag.start.y) };
  else selectionStroke(drag.last, p);
  drag.last = p; draw();
});
view.addEventListener('pointerup', () => {
  if (!drag) return;
  if (drag.mode === 'shape') {
    const layer = activeLayer(); if (layer) {
      shapeBase(layer, drag.base);
      drawShape(drag.start, drag.last || drag.start);
    }
    drag = null; done(); return;
  }
  if (drag.mode === 'paint' || drag.mode === 'sticker-move' || drag.mode === 'sticker-resize') { drag = null; done(); return; }
  if (drag.box) { const x = ctx(mask); x.fillStyle = ACCENT; x.fillRect(drag.box.x, drag.box.y, drag.box.w, drag.box.h); }
  drag = null; done();
});
view.addEventListener('pointercancel', () => { if (drag) { drag = null; done(); } });

window.photo = {
  load, newCanvas,
  tool(name) { if (TOOLS[name]) tool = name; },
  brush(px) { const v = Number(px); if (Number.isFinite(v) && v > 0) selectSize = Math.min(400, v); },
  paintBrush(px) { const v = Number(px); if (Number.isFinite(v) && v > 0) paintSize = Math.min(200, v); },
  colour(hex) { if (/^#[0-9a-fA-F]{6}$/.test(String(hex))) colour = hex; },
  shapeFill(on) { shapeFillOn = !!on; },
  addLayer, deleteLayer, selectLayer, addImage, addEmoji, resizeSticker, removeSticker,
  selectAll() { ensureMask(); const x = ctx(mask); x.fillStyle = ACCENT; x.fillRect(0, 0, mask.width, mask.height); done(); },
  clear() { ensureMask(); mask = make(mask.width, mask.height); done(); },
  invert() {
    ensureMask();
    const c = make(mask.width, mask.height), x = ctx(c); x.fillStyle = ACCENT; x.fillRect(0, 0, c.width, c.height);
    x.globalCompositeOperation = 'destination-out'; x.drawImage(mask, 0, 0); x.globalCompositeOperation = 'source-over';
    mask = c; done();
  },
  adjust, remove, crop, rotate, flip, text, repaint, applyRepaint, draftForModel,
  undo() { if (!past.length) return; future.push(snapshot()); restore(past.pop()); done(); },
  redo() { if (!future.length) return; past.push(snapshot()); restore(future.pop()); done(); },
  export() { post({ type: 'export', dataUrl: flattened().toDataURL('image/png') }); },
};
window.addEventListener('resize', draw);
post({ type: 'ready' });
`;

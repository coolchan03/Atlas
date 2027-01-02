/** Shape and sticker drawing helpers included in the drawing page. */
export const EDITOR_SHAPES_SCRIPT = `
function drawSticker(x, s) {
  x.save();
  x.translate(s.x + s.w / 2, s.y + s.h / 2);
  if (s.rot) x.rotate((s.rot * Math.PI) / 180);
  const quarter = Math.abs((s.rot || 0) % 180) === 90;
  const dw = quarter ? s.h : s.w, dh = quarter ? s.w : s.h;
  if (s.kind === 'image' && s.img) x.drawImage(s.img, -dw / 2, -dh / 2, dw, dh);
  else if (s.kind === 'emoji') {
    x.font = Math.round(dh * 0.9) + 'px sans-serif';
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillStyle = '#000000';
    x.fillText(s.text, 0, 0);
  }
  x.restore();
}
/** Puts the active layer back to the bitmap captured before a shape drag started. */
function shapeBase(layer, base) {
  const x = ctx(layer.canvas);
  x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, layer.canvas.width, layer.canvas.height); x.drawImage(base, 0, 0); x.restore();
}
/** Draws a shape on the active layer from one corner to the other, with the current colour and brush size. */
function drawShape(from, to) {
  const x = activeCtx(); if (!x) return;
  const lw = Math.max(1, paintSize / (scale || 1));
  const left = Math.min(from.x, to.x), top = Math.min(from.y, to.y);
  const w = Math.abs(to.x - from.x), h = Math.abs(to.y - from.y);
  x.save();
  x.globalCompositeOperation = 'source-over';
  x.strokeStyle = colour; x.fillStyle = colour; x.lineWidth = lw; x.lineJoin = 'round'; x.lineCap = 'round';
  x.beginPath();
  if (tool === 'line') { x.moveTo(from.x, from.y); x.lineTo(to.x, to.y); x.stroke(); }
  else if (tool === 'rect') {
    if (shapeFillOn) x.fillRect(left, top, w, h);
    x.strokeRect(left, top, w, h);
  } else if (tool === 'ellipse') {
    x.ellipse(left + w / 2, top + h / 2, Math.max(0.5, w / 2), Math.max(0.5, h / 2), 0, 0, Math.PI * 2);
    if (shapeFillOn) x.fill();
    x.stroke();
  } else if (tool === 'triangle') {
    x.moveTo(left + w / 2, top); x.lineTo(left + w, top + h); x.lineTo(left, top + h); x.closePath();
    if (shapeFillOn) x.fill();
    x.stroke();
  }
  x.restore();
}
`;

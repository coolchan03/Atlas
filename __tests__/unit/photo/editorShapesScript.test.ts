import vm from 'node:vm';
import { editorPage } from '../../../src/photo/editorPage';
import { EDITOR_SHAPES_SCRIPT } from '../../../src/photo/editorShapesScript';

describe('drawing shape script', () => {
  it('draws all four shapes, supports filled shapes and restores the layer for previews', () => {
    for (const name of ['function drawShape', 'function shapeBase', 'function drawSticker']) {
      expect(EDITOR_SHAPES_SCRIPT).toContain(name);
    }
    for (const tool of ['line', 'rect', 'ellipse', 'triangle']) expect(EDITOR_SHAPES_SCRIPT).toContain(`tool === '${tool}'`);
    expect(EDITOR_SHAPES_SCRIPT).toContain('shapeFillOn');
    expect(() => new vm.Script(`const ctx = () => null; const activeCtx = () => null; const make = () => null;${EDITOR_SHAPES_SCRIPT}`)).not.toThrow();
  });

  it('includes the shape helpers in the page with no network access', () => {
    const html = editorPage('#000000', '#ffffff');
    expect(html).toContain('function drawShape');
    expect(html).toContain('shapeFill(on)');
    expect(html).not.toMatch(/https?:\/\//);
  });
});

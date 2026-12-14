import { applySwitch, inside, isSwitchTap, movedBy, resizedBy, tapAt, topAt } from '../../../src/widgets/canvas/canvasStage';
import { fieldsOf, formulasText, parseFormulas, parseStops, patchFor } from '../../../src/widgets/canvas/layerFields';
import { editGlobal } from '../../../src/widgets/canvas/GlobalsEditor';
import { newLayer } from '../../../src/widgets/canvas/canvasDesign';
import type { RenderLayer } from '../../../src/widgets/canvas/resolveCanvas';

const box = (x: number, y: number, w: number, h: number, extra: Partial<RenderLayer> = {}): RenderLayer =>
  ({ k: 'shape', name: 'b', x, y, w, h, rot: 0, sc: 1, op: 1, ...extra } as unknown as RenderLayer);

describe('touching the preview', () => {
  it('finds the top shown layer under a point, allowing for turn and scale', () => {
    const drawn = [box(0, 0, 100, 100), null, box(40, 40, 20, 20, { tap: 'ask:hi' })];
    expect(topAt(drawn, { x: 50, y: 50 })).toBe(2);
    expect(topAt(drawn, { x: 10, y: 10 })).toBe(0);
    expect(topAt(drawn, { x: 150, y: 10 })).toBeNull();
    expect(inside(box(0, 40, 100, 20, { rot: 90 }), { x: 50, y: 5 })).toBe(true);
    expect(inside(box(0, 40, 100, 20, { sc: 0.5 }), { x: 5, y: 50 })).toBe(false);
  });
  it('takes the top layer with a tap, or the widget tap', () => {
    const drawn = [box(0, 0, 100, 100, { tap: 'toggle:open' }), box(0, 0, 50, 50)];
    expect(tapAt(drawn, { x: 10, y: 10 }, 'refresh')).toBe('toggle:open');
    expect(tapAt(drawn, { x: 200, y: 10 }, 'refresh')).toBe('refresh');
  });
  it('flips, steps and sets the widget values like the phone', () => {
    const globals = [{ name: 'open', kind: 'switch' as const, value: '0' }, { name: 'page', kind: 'list' as const, value: 'a', options: ['a', 'b', 'c'] }];
    expect(applySwitch({ open: '0' }, globals, 'toggle:open')).toEqual({ open: '1' });
    expect(applySwitch({ open: '1' }, globals, 'toggle:open')).toEqual({ open: '0' });
    expect(applySwitch({ page: 'c' }, globals, 'cycle:page')).toEqual({ page: 'a' });
    expect(applySwitch({}, globals, 'set:city=Paris: north')).toEqual({ city: 'Paris: north' });
    expect(isSwitchTap('toggle:open')).toBe(true);
    expect(isSwitchTap('https://x.com')).toBe(false);
  });
  it('moves and resizes around the middle', () => {
    expect(movedBy({ x: 10, y: 10 }, 5.04, -2)).toEqual({ x: 15, y: 8 });
    expect(resizedBy({ x: 10, y: 10, w: 20, h: 10 }, 2)).toEqual({ x: 0, y: 5, w: 40, h: 20 });
    expect(resizedBy({ x: 10, y: 10, w: 20, h: 10 }, 0.01).w).toBe(4);
  });
});

describe('the layer editor fields', () => {
  it('offers fields for every kind', () => {
    for (const kind of ['shape', 'text', 'icon', 'image', 'progress', 'chart', 'group', 'series'] as const) {
      expect(fieldsOf(newLayer(kind, { width: 400, height: 200 }, 0)).length).toBeGreaterThan(0);
    }
  });
  it('turns typed text into changes', () => {
    const chart = newLayer('chart', { width: 400, height: 200 }, 0);
    expect(patchFor(chart, 'stops', '0 #64748B, 3 #FACC15')).toEqual({ stops: [{ at: 0, color: '#64748B' }, { at: 3, color: '#FACC15' }] });
    expect(patchFor(chart, 'stops', '0 #64')).toBeNull();
    expect(parseStops('')).toEqual([]);
    expect(patchFor(chart, 'hl', '')).toEqual({ hl: undefined });
    expect(patchFor(chart, 'min', '0')).toEqual({ min: '0' });
  });
  it('reads formulas one per line and writes them back', () => {
    const f = parseFormulas('color: $if(bi(level) < 20, #EF4444, #34D399)$\nnot a formula\n x : $gv(pos) * 4$ ');
    expect(f).toEqual({ color: '$if(bi(level) < 20, #EF4444, #34D399)$', x: '$gv(pos) * 4$' });
    expect(parseFormulas(formulasText(f))).toEqual(f);
    expect(parseFormulas('  ')).toBeUndefined();
  });
  it('edits a global and its choices', () => {
    const g = [{ name: 'page', kind: 'list' as const, value: 'a' }];
    expect(editGlobal(g, 0, { optionsText: 'a, b ,, c' })[0].options).toEqual(['a', 'b', 'c']);
    expect(editGlobal(g, 0, { value: 'b' })[0].value).toBe('b');
  });
});

/**
 * S2-06 Widgets: the simple widget design moves into the canvas studio, and a widget saved by the AI tool is kept as
 * a named layout in the library so it can be previewed and edited again.
 */
import { canvasDesignFromCustom } from '../../../src/widgets/customToCanvas';
import { normalizeDesign, DEFAULT_DESIGN, type WidgetDesign } from '../../../src/widgets/design';
import { runCanvasTool } from '../../../src/widgets/canvas/canvasTool';
import { useCanvasLibrary } from '../../../src/widgets/canvas/canvasLibrary';
import { useCanvasWidget } from '../../../src/widgets/canvas/canvasStore';
import { DEFAULT_CANVAS } from '../../../src/widgets/canvas/canvasDesign';

beforeEach(() => {
  useCanvasLibrary.setState({ saved: [] });
  useCanvasWidget.setState({ design: DEFAULT_CANVAS, granted: ['schedule'], past: [], future: [] });
});

describe('simple widget to canvas design', () => {
  it('turns a title, live list and divider into a clean canvas design on the same runtime', () => {
    const custom: WidgetDesign = normalizeDesign({
      name: 'Morning board', background: { color: '#102030', opacity: 0.8 }, padding: 14,
      elements: [
        { kind: 'text', text: 'Next up', size: 'title', color: '#ffcc00', align: 'start' },
        { kind: 'list', source: 'nextUp', max: 4, color: '#00ff00' },
        { kind: 'divider', color: '#abcdef' },
        { kind: 'text', text: 'Drink water', size: 'body', color: '#ffffff', align: 'start' },
      ],
    }).design;
    const { design, issues } = canvasDesignFromCustom(custom, 1_700_000_000_000);
    expect(issues).toEqual([]);
    expect(design).toMatchObject({ id: `custom-${(1_700_000_000_000).toString(36)}`, name: 'Morning board', width: 400 });
    expect(design.background).toMatchObject({ color: '#102030', opacity: 0.8, radius: 24 });
    expect(design.layers[0]).toMatchObject({ kind: 'text', text: 'Next up', bold: true, color: '#FFCC00' });
    const list = design.layers.find((l) => l.kind === 'text' && l.name === 'List 2');
    expect(list).toMatchObject({ text: '$src(nextUp)$', color: '#00FF00' });
    expect(design.layers.find((l) => l.kind === 'shape')).toMatchObject({ shape: 'rect', fill: { color: '#ABCDEF' } });
    expect(design.layers.some((l) => l.kind === 'text' && l.text === 'Drink water')).toBe(true);
    expect(design.height).toBeGreaterThan(200);
  });

  it('uses a source title as a formula and reports unknown sources as plain text instead of failing', () => {
    const custom = {
      ...DEFAULT_DESIGN, name: 'My board',
      elements: [
        { kind: 'text', source: 'peopleDue', size: 'title', color: 'red', align: 'start' },
        { kind: 'list', source: 'gone', max: 3, color: 'blue' },
      ],
    } as unknown as WidgetDesign;
    const { design } = canvasDesignFromCustom(custom, 5);
    expect(design.layers[0]).toMatchObject({ kind: 'text', text: '$src(peopleDue, 1)$', color: '#FFFFFF' });
    const list = design.layers.find((l) => l.kind === 'text' && l.name.startsWith('List'));
    expect(list).toMatchObject({ text: 'List: gone' });
  });
});

describe('AI-made widgets are saved as layouts', () => {
  it('keeps a widget saved with the canvas tool in the widget library under its own or a chosen name', async () => {
    await runCanvasTool({ action: 'set', design: JSON.stringify({ name: 'Weather radar', layers: [] }) });
    expect(useCanvasLibrary.getState().saved[0]).toMatchObject({ name: 'Weather radar' });
    expect(useCanvasWidget.getState().design.name).toBe('Weather radar');

    const named = await runCanvasTool({ action: 'set', name: '  My   radar ', design: JSON.stringify({ name: 'Other', layers: [] }) });
    expect(named).toContain('Saved in your widgets as "My radar"');
    expect(useCanvasLibrary.getState().saved.map((s) => s.name)).toEqual(['My radar', 'Weather radar']);
  });

  it('still saves the active widget and says why when the library cannot take another layout', async () => {
    const full = Array.from({ length: 30 }, (_, i) => ({ name: `d${i}`, design: DEFAULT_CANVAS, savedAt: i }));
    useCanvasLibrary.setState({ saved: full });
    const out = await runCanvasTool({ action: 'set', design: JSON.stringify({ name: 'Extra', layers: [] }) });
    expect(out).toContain('Saved.');
    expect(out).toContain('Could not save the layout');
    expect(useCanvasWidget.getState().design.name).toBe('Extra');
  });
});

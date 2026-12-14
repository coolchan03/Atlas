/**
 * The quick changes reach parts inside groups and series, leave colors a formula works out alone, and the picked-part panel
 * changes just that part.
 */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { normalizeCanvas, type CanvasDesign } from '../../src/widgets/canvas/canvasDesign';
import { designNeeds, hasWords, textColorOf, withTextColor, withTextScale } from '../../src/widgets/canvas/canvasQuick';
import { PickedPart } from '../../src/widgets/canvas/PickedPart';
import type { LayerActions } from '../../src/widgets/canvas/LayerEditor';

const design: CanvasDesign = normalizeCanvas({
  name: 'Mixed',
  layers: [
    { kind: 'text', text: 'Hi', color: '#FFFFFF', size: 20 },
    { kind: 'text', text: 'UV $wi(uv)$', color: '$if(wi(uv) > 5, #EF4444, #22C55E)$', size: 20 },
    { kind: 'group', children: [{ kind: 'icon', icon: 'sun', color: '#FFFFFF' }] },
    { kind: 'series', count: 3, item: { kind: 'text', text: '$sx(index)$', color: '#FFFFFF', size: 10 } },
    { kind: 'shape', fill: { color: '#000000' } },
  ],
}).design;

describe('quick changes', () => {
  it('colors and sizes words everywhere, but keeps formula colors', () => {
    const colored = withTextColor(design, '#F59E0B');
    expect(colored.layers[0]).toMatchObject({ color: '#F59E0B' });
    expect(colored.layers[1]).toMatchObject({ color: '$if(wi(uv) > 5, #EF4444, #22C55E)$' });
    const group = colored.layers[2];
    expect(group.kind === 'group' && group.children[0]).toMatchObject({ color: '#F59E0B' });
    const series = colored.layers[3];
    expect(series.kind === 'series' && series.item).toMatchObject({ color: '#F59E0B' });
    expect(textColorOf(colored)).toBe('#F59E0B');
    expect(textColorOf(design)).toBe('#FFFFFF');
    const bigger = withTextScale(design, 2);
    expect(bigger.layers[0]).toMatchObject({ size: 40 });
    expect(withTextScale(design, 100).layers[0]).toMatchObject({ size: 200 });
    expect(hasWords(design)).toBe(true);
    expect(hasWords({ ...design, layers: [design.layers[4]] })).toBe(false);
  });
  it('lists what the design needs to read', () => {
    expect(designNeeds(design)).toEqual({ permissions: ['location'], notifications: false });
    const music = normalizeCanvas({ layers: [{ kind: 'text', text: '$mi(title)$' }, { kind: 'text', text: '$wg("https://example.com/feed", rss, 1, title)$' }] }).design;
    expect(designNeeds(music).notifications).toBe(true);
  });
});

describe('PickedPart', () => {
  const actions = (): LayerActions => ({ change: jest.fn(), move: jest.fn(), remove: jest.fn(), duplicate: jest.fn(), add: jest.fn(), pickImage: jest.fn() });
  it('changes the words, color and size of a text part, and copies or deletes it', () => {
    const a = actions();
    const screen = render(<PickedPart layer={design.layers[0]} index={0} actions={a} onDone={jest.fn()} />);
    fireEvent.changeText(screen.getByTestId('canvas-part-text'), 'Hello');
    expect(a.change).toHaveBeenCalledWith([0], { text: 'Hello' });
    fireEvent.press(screen.getByTestId('canvas-part-color-2563EB'));
    expect(a.change).toHaveBeenCalledWith([0], { color: '#2563EB' });
    fireEvent.press(screen.getByTestId('canvas-part-bigger'));
    expect(a.change).toHaveBeenCalledWith([0], { size: 23 });
    fireEvent.press(screen.getByTestId('canvas-part-copy'));
    fireEvent.press(screen.getByTestId('canvas-part-delete'));
    expect(a.duplicate).toHaveBeenCalledWith([0]);
    expect(a.remove).toHaveBeenCalledWith([0]);
  });
  it('offers no color for a part whose color a formula works out, and fills a shape', () => {
    const formula = render(<PickedPart layer={design.layers[1]} index={1} actions={actions()} onDone={jest.fn()} />);
    expect(formula.queryByTestId('canvas-part-color-2563EB')).toBeNull();
    const a = actions();
    const shape = render(<PickedPart layer={design.layers[4]} index={4} actions={a} onDone={jest.fn()} />);
    fireEvent.press(shape.getByTestId('canvas-part-color-059669'));
    expect(a.change).toHaveBeenCalledWith([4], { fill: { color: '#059669' } });
    fireEvent.press(shape.getByTestId('canvas-part-bigger'));
    expect(a.change).toHaveBeenCalledWith([4], { scale: 1.15 });
  });
});

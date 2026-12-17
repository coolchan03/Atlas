import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { CanvasDesignerScreen } from '../../src/widgets/canvas/CanvasDesignerScreen';
import { useCanvasWidget } from '../../src/widgets/canvas/canvasStore';
import { DEFAULT_CANVAS } from '../../src/widgets/canvas/canvasDesign';
import { patchFor } from '../../src/widgets/canvas/LayerEditor';
import { gradientEnds } from '../../src/widgets/canvas/CanvasPreview';
import { runCanvasTool } from '../../src/widgets/canvas/canvasTool';

const mockSetParams = jest.fn();
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ goBack: jest.fn(), setParams: mockSetParams }) }));

beforeEach(() => useCanvasWidget.setState({ design: DEFAULT_CANVAS, granted: ['schedule'] }));

it('works out typed fields and gradient ends', () => {
  const text = DEFAULT_CANVAS.layers[0];
  expect(patchFor(text, 'x', '12')).toEqual({ x: 12 });
  expect(patchFor(text, 'x', '')).toBeNull();
  expect(patchFor(text, 'x', '1.')).toEqual({ x: 1 });
  expect(patchFor(text, 'text', '$df(HH)$')).toEqual({ text: '$df(HH)$' });
  expect(gradientEnds(0)).toEqual({ x1: 0, y1: 0.5, x2: 1, y2: 0.5 });
  expect(gradientEnds(90)).toEqual({ x1: 0.5, y1: 0, x2: 0.5, y2: 1 });
});

it('shows the layers, adds one and saves a design typed as JSON', async () => {
  const screen = render(<CanvasDesignerScreen />);
  await waitFor(() => expect(screen.getByTestId('canvas-preview')).toBeTruthy());
  // Everything beyond the quick changes starts folded away under Advanced.
  expect(screen.queryByTestId('canvas-layer-0')).toBeNull();
  expect(screen.queryByTestId('canvas-fold-layers')).toBeNull();
  fireEvent.press(screen.getByTestId('canvas-fold-more-toggle'));
  fireEvent.press(screen.getByTestId('canvas-fold-layers-toggle'));
  expect(screen.getByTestId(`canvas-layer-${DEFAULT_CANVAS.layers.length - 1}`)).toBeTruthy();
  fireEvent.press(screen.getByTestId('canvas-add-shape'));
  expect(useCanvasWidget.getState().design.layers).toHaveLength(DEFAULT_CANVAS.layers.length + 1);
  fireEvent.press(screen.getByTestId('canvas-layer-hide-0'));
  expect(useCanvasWidget.getState().design.layers[0].hidden).toBe(true);
  fireEvent.press(screen.getByTestId('canvas-fold-advanced-toggle'));
  fireEvent.press(screen.getByTestId('canvas-json-open'));
  fireEvent.changeText(screen.getByTestId('canvas-json'), JSON.stringify({ name: 'Tiny', layers: [{ kind: 'text', text: 'Hi' }, { kind: 'blob' }] }));
  fireEvent.press(screen.getByTestId('canvas-json-save'));
  expect(useCanvasWidget.getState().design.name).toBe('Tiny');
  expect(screen.getByTestId('canvas-note').props.children).toContain('unknown kind');
});

it('lets the model look, check and save a design', async () => {
  const shown = await runCanvasTool({ action: 'show' });
  expect(shown).toContain('kind progress');
  expect(shown).toContain('weather');
  const bad = await runCanvasTool({ action: 'check', design: '{oops' });
  expect(bad).toContain('not valid JSON');
  const checked = await runCanvasTool({ action: 'check', design: JSON.stringify({ layers: [{ kind: 'text', name: 'Count', text: '$1 + 1$ days' }] }) });
  expect(checked).toContain('Count: "2 days"');
  expect(useCanvasWidget.getState().design.name).toBe(DEFAULT_CANVAS.name);
  const saved = await runCanvasTool({ action: 'set', design: JSON.stringify({ name: 'Mine', layers: [] }) });
  expect(saved).toContain('Saved');
  expect(useCanvasWidget.getState().design.name).toBe('Mine');
});

it('sets taps and show-when rules by hand', async () => {
  const { NativeModules } = require('react-native');
  NativeModules.AtlasWidgets = { listLaunchableApps: jest.fn().mockResolvedValue(JSON.stringify([{ label: 'Music', package: 'com.example.music' }])) };
  const screen = render(<CanvasDesignerScreen />);
  await waitFor(() => expect(screen.getByTestId('canvas-preview')).toBeTruthy());
  fireEvent.press(screen.getByTestId('canvas-fold-more-toggle'));
  fireEvent.press(screen.getByTestId('canvas-fold-layers-toggle'));
  fireEvent.changeText(screen.getByTestId('canvas-layer-tap-0'), 'ask:What is on today?');
  expect(useCanvasWidget.getState().design.layers[0].tap).toBe('ask:What is on today?');
  fireEvent.changeText(screen.getByTestId('canvas-layer-tap-0'), 'https:/');
  expect(useCanvasWidget.getState().design.layers[0].tap).toBeUndefined();
  expect(screen.getByTestId('canvas-layer-tap-0-note').props.children).toContain('Not a tap');
  fireEvent.press(screen.getByTestId('canvas-layer-tap-0-quick-system:torch'));
  expect(useCanvasWidget.getState().design.layers[0].tap).toBe('system:torch');
  fireEvent.press(screen.getByTestId('canvas-layer-tap-1-apps'));
  await waitFor(() => expect(screen.getByText('Music')).toBeTruthy());
  fireEvent.press(screen.getByText('Music'));
  expect(useCanvasWidget.getState().design.layers[1].tap).toBe('app:com.example.music');
  fireEvent.changeText(screen.getByTestId('canvas-layer-visible-0'), 'bi(level) < 20');
  expect(useCanvasWidget.getState().design.layers[0].visible).toBe('bi(level) < 20');
  // What a tap on the whole widget does is a quick change, always in view.
  fireEvent.changeText(screen.getByTestId('canvas-tap'), 'run:Morning news');
  expect(useCanvasWidget.getState().design.tap).toBe('run:Morning news');
  delete NativeModules.AtlasWidgets;
});

it('tells the model which apps a tap can open', async () => {
  const { NativeModules } = require('react-native');
  expect(await runCanvasTool({ action: 'apps' })).toContain('cannot list its apps');
  NativeModules.AtlasWidgets = { listLaunchableApps: jest.fn().mockResolvedValue(JSON.stringify([{ label: 'Maps', package: 'com.example.maps' }])) };
  expect(await runCanvasTool({ action: 'apps' })).toContain('Maps: app:com.example.maps');
  delete NativeModules.AtlasWidgets;
  const shown = await runCanvasTool({ action: 'show' });
  expect(shown).toContain('system:<action>');
  expect(shown).toContain('Saved tasks for run: taps');
});

it('starts from a starter, saves it, undoes a change, and places widgets', async () => {
  const { NativeModules } = require('react-native');
  const { useCanvasLibrary } = require('../../src/widgets/canvas/canvasLibrary');
  useCanvasLibrary.setState({ saved: [] });
  NativeModules.AtlasWidgets = {
    setCanvasDesign: jest.fn().mockResolvedValue('x'),
    listCanvasWidgets: jest.fn().mockResolvedValue(JSON.stringify([{ widget: 7, design: 'default', name: 'Clock and battery' }])),
    assignCanvasWidget: jest.fn().mockResolvedValue(true),
    pinCanvasWidget: jest.fn().mockResolvedValue(true),
  };
  useCanvasWidget.setState({ past: [], future: [] });
  const screen = render(<CanvasDesignerScreen />);
  await waitFor(() => expect(screen.getByText(/Widget 1: Clock and battery/)).toBeTruthy());
  fireEvent.press(screen.getByTestId('canvas-fold-more-toggle'));
  fireEvent.press(screen.getByTestId('canvas-fold-layers-toggle'));
  fireEvent.press(screen.getByTestId('canvas-add-chart'));
  expect(useCanvasWidget.getState().design.layers.at(-1)?.kind).toBe('chart');
  fireEvent.press(screen.getByTestId('canvas-undo'));
  expect(useCanvasWidget.getState().design.layers).toHaveLength(DEFAULT_CANVAS.layers.length);
  fireEvent.press(screen.getByTestId('canvas-pick-preset-uv'));
  expect(useCanvasWidget.getState().design.name).toBe('UV today');
  fireEvent.press(screen.getByTestId('canvas-undo'));
  expect(useCanvasWidget.getState().design.name).toBe(DEFAULT_CANVAS.name);
  fireEvent.press(screen.getByTestId('canvas-redo'));
  fireEvent.changeText(screen.getByTestId('canvas-save-name'), 'UV today');
  fireEvent.press(screen.getByTestId('canvas-save'));
  expect(useCanvasLibrary.getState().saved[0].name).toBe('UV today');
  fireEvent.press(screen.getByTestId('canvas-placed-change-0'));
  const uvId = useCanvasLibrary.getState().saved[0].design.id;
  fireEvent.press(screen.getByTestId(`canvas-placed-pick-${uvId}`));
  await waitFor(() => expect(NativeModules.AtlasWidgets.assignCanvasWidget).toHaveBeenCalledWith(7, uvId));
  expect(NativeModules.AtlasWidgets.setCanvasDesign).toHaveBeenCalled();
  fireEvent.press(screen.getByTestId('canvas-place'));
  await waitFor(() => expect(NativeModules.AtlasWidgets.pinCanvasWidget).toHaveBeenCalledWith(uvId));
  fireEvent.press(screen.getByTestId('canvas-layer-more-0'));
  fireEvent.changeText(screen.getByTestId('canvas-layer-f-0'), 'opacity: $if(gv(open) = 1, 1, 0.5)$');
  expect(useCanvasWidget.getState().design.layers[0].f).toEqual({ opacity: '$if(gv(open) = 1, 1, 0.5)$' });
  delete NativeModules.AtlasWidgets;
});

it('makes the quick changes and asks for what the widget reads', async () => {
  useCanvasWidget.setState({ granted: [] });
  const screen = render(<CanvasDesignerScreen />);
  await waitFor(() => expect(screen.getByTestId('canvas-preview')).toBeTruthy());
  fireEvent.press(screen.getByTestId('canvas-quick-bg-2563EB'));
  expect(useCanvasWidget.getState().design.background).toMatchObject({ color: '#2563EB', opacity: 1 });
  expect(useCanvasWidget.getState().design.background.gradient).toBeUndefined();
  fireEvent.press(screen.getByTestId('canvas-quick-bg-none'));
  expect(useCanvasWidget.getState().design.background.opacity).toBe(0);
  fireEvent.press(screen.getByTestId('canvas-quick-corners-0'));
  expect(useCanvasWidget.getState().design.background.radius).toBe(0);
  const before = useCanvasWidget.getState().design.layers.find((l) => l.kind === 'text');
  fireEvent.press(screen.getByTestId('canvas-quick-bigger'));
  const after = useCanvasWidget.getState().design.layers.find((l) => l.kind === 'text');
  expect(after?.kind === 'text' && before?.kind === 'text' && after.size > before.size).toBe(true);
  fireEvent.press(screen.getByTestId('canvas-quick-text-F59E0B'));
  expect(useCanvasWidget.getState().design.layers.filter((l) => l.kind === 'text').every((l) => l.kind === 'text' && (l.color === '#F59E0B' || l.color.includes('$')))).toBe(true);
  // The UV starter reads the weather, so the screen offers to allow it right there.
  fireEvent.press(screen.getByTestId('canvas-pick-preset-uv'));
  fireEvent.press(await screen.findByTestId('canvas-need-location'));
  expect(useCanvasWidget.getState().granted).toContain('location');
  await waitFor(() => expect(screen.queryByTestId('canvas-need-location')).toBeNull());
});

it('opens on the starting point it was sent, once', async () => {
  const { NavigationRouteContext } = jest.requireActual('@react-navigation/native');
  const route = { key: 'CanvasWidget-1', name: 'CanvasWidget', params: { start: 'blank' } };
  const screen = render(<NavigationRouteContext.Provider value={route}><CanvasDesignerScreen /></NavigationRouteContext.Provider>);
  await waitFor(() => expect(useCanvasWidget.getState().design.layers).toEqual([]));
  expect(screen.getByText(/Started from a blank canvas/)).toBeTruthy();
  expect(mockSetParams).toHaveBeenCalledWith({ start: undefined });
});

import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { CanvasDesignerScreen } from '../../src/widgets/canvas/CanvasDesignerScreen';
import { useCanvasWidget } from '../../src/widgets/canvas/canvasStore';
import { DEFAULT_CANVAS } from '../../src/widgets/canvas/canvasDesign';
import { patchFor } from '../../src/widgets/canvas/LayerEditor';
import { gradientEnds } from '../../src/widgets/canvas/CanvasPreview';
import { runCanvasTool } from '../../src/widgets/canvas/canvasTool';

jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ goBack: jest.fn() }) }));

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
  expect(screen.getByTestId(`canvas-layer-${DEFAULT_CANVAS.layers.length - 1}`)).toBeTruthy();
  fireEvent.press(screen.getByTestId('canvas-add-shape'));
  expect(useCanvasWidget.getState().design.layers).toHaveLength(DEFAULT_CANVAS.layers.length + 1);
  fireEvent.press(screen.getByTestId('canvas-layer-hide-0'));
  expect(useCanvasWidget.getState().design.layers[0].hidden).toBe(true);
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

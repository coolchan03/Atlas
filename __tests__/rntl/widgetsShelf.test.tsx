/**
 * Every widget and the widget maker can be reached by browsing, not only through search: the Tools library's Widgets group
 * shows "Create a widget", the home-screen designer, every starter widget and every saved design, and Home always offers
 * "Create a widget".
 */
import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { WidgetsShelf } from '../../src/toolsLibrary/WidgetsShelf';
import { HomePinnedSection } from '../../src/screens/HomeScreen/HomeLaunchpadSections';
import { CANVAS_PRESETS } from '../../src/widgets/canvas/canvasPresets';
import { useCanvasLibrary } from '../../src/widgets/canvas/canvasLibrary';
import { DEFAULT_CANVAS } from '../../src/widgets/canvas/canvasDesign';
import { canvasStart } from '../../src/widgets/canvas/canvasStart';
import { go } from '../../src/shell/destinations';

jest.mock('../../src/shell/destinations', () => ({ ...jest.requireActual('../../src/shell/destinations'), go: jest.fn() }));

const saved = [{ name: 'Morning', design: DEFAULT_CANVAS, savedAt: 1 }];
beforeEach(() => { (go as jest.Mock).mockClear(); useCanvasLibrary.setState({ saved }); });

it('lists the maker, the designer, every starter and every saved design while browsing', () => {
  const screen = render(<WidgetsShelf />);
  expect(screen.getByTestId('widgets-create')).toBeTruthy();
  expect(screen.getByTestId('widgets-studio')).toBeTruthy();
  expect(screen.queryByTestId('widgets-designer')).toBeNull();
  for (const p of CANVAS_PRESETS) expect(screen.getByTestId(`widgets-open-preset:${p.id}`)).toBeTruthy();
  expect(screen.getByTestId('widgets-open-saved:Morning')).toBeTruthy();
  fireEvent.press(screen.getByTestId('widgets-create'));
  expect(go).toHaveBeenCalledWith('CanvasWidget', { start: 'blank' });
  fireEvent.press(screen.getByTestId('widgets-studio'));
  expect(go).toHaveBeenCalledWith('WidgetStudio');
});

it('opens each starting point in the widget maker', () => {
  expect(canvasStart('blank', [])?.design.layers).toEqual([]);
  for (const p of CANVAS_PRESETS) expect(canvasStart(`preset:${p.id}`, [])?.name).toBe(p.name);
  expect(canvasStart('saved:Morning', saved)?.design).toBe(DEFAULT_CANVAS);
  expect(canvasStart('saved:Gone', saved)).toBeNull();
});

it('offers "Create a widget" on Home even with nothing pinned', () => {
  const navigate = jest.fn();
  const screen = render(<HomePinnedSection navigation={{ navigate }} />);
  fireEvent.press(screen.getByTestId('home-widgets-create'));
  expect(navigate).toHaveBeenCalledWith('CanvasWidget', { start: 'blank' });
  fireEvent.press(screen.getByTestId('home-pinned-add'));
  expect(navigate).toHaveBeenCalledWith('ToolsLibrary', { pinTo: 'home' });
});

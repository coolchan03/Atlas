/**
 * S2-06 Widgets rendered flow: generated widgets can be saved as layouts, saved layouts show a live preview and
 * reopen for editing, and the simple widget editor can hand its design to the main studio.
 */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { DescribeWidget } from '../../../src/widgets/canvas/DescribeWidget';
import { CanvasDesignerScreen } from '../../../src/widgets/canvas/CanvasDesignerScreen';
import { WidgetDesignerScreen } from '../../../src/widgets/WidgetDesignerScreen';
import { DEFAULT_CANVAS, normalizeCanvas } from '../../../src/widgets/canvas/canvasDesign';
import { useCanvasLibrary } from '../../../src/widgets/canvas/canvasLibrary';
import { useCanvasWidget } from '../../../src/widgets/canvas/canvasStore';
import { useCustomWidget } from '../../../src/widgets/customStore';
import { DEFAULT_DESIGN } from '../../../src/widgets/design';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ goBack: jest.fn(), setParams: jest.fn() }),
  useRoute: () => ({ params: {} }),
}));

const tiny = JSON.stringify({ id: 'other', name: 'Clock', layers: [{ kind: 'text', text: '$df(HH:mm)$', size: 40 }] });

beforeEach(() => {
  useCanvasLibrary.setState({ saved: [] });
  useCanvasWidget.setState({ design: DEFAULT_CANVAS, granted: ['schedule'], past: [], future: [] });
  useCustomWidget.setState({ design: DEFAULT_DESIGN, granted: ['schedule'] });
});

it('saves a widget built from a description as a named layout in the studio', async () => {
  const onNote = jest.fn();
  const screen = render(
    <DescribeWidget design={DEFAULT_CANVAS} onDesign={() => []} onNote={onNote} ask={async () => tiny}
      onSave={(name, design) => useCanvasLibrary.getState().save(name, design)} />,
  );
  expect(screen.queryByTestId('canvas-describe-save-row')).toBeNull();
  fireEvent.changeText(screen.getByTestId('canvas-describe'), 'a big clock');
  fireEvent.press(screen.getByTestId('canvas-describe-go'));
  await waitFor(() => expect(screen.getByTestId('canvas-describe-save-row')).toBeTruthy());
  expect(screen.getByTestId('canvas-describe-save-name').props.value).toBe('Clock');
  fireEvent.changeText(screen.getByTestId('canvas-describe-save-name'), '  Wall clock  ');
  fireEvent.press(screen.getByTestId('canvas-describe-save'));
  expect(useCanvasLibrary.getState().saved[0]).toMatchObject({ name: 'Wall clock' });
  expect(useCanvasLibrary.getState().saved[0].design.name).toBe('Clock');
  await waitFor(() => expect(screen.getByTestId('canvas-describe-saved').props.children).toContain('Saved "Wall clock"'));
  expect(screen.queryByTestId('canvas-describe-save-row')).toBeNull();
  expect(onNote).toHaveBeenCalledWith(expect.stringContaining('Saved "Wall clock"'));
});

it('shows a preview of each saved layout and reopens it in the editor', async () => {
  const savedDesign = normalizeCanvas({ ...DEFAULT_CANVAS, name: 'Saved Clock' }).design;
  useCanvasLibrary.setState({ saved: [{ name: 'Saved Clock', design: savedDesign, savedAt: 1 }] });
  const screen = render(<CanvasDesignerScreen embedded />);
  expect(screen.queryByTestId('canvas-saved-empty')).toBeNull();
  await waitFor(() => expect(screen.getByTestId('canvas-saved-preview-svg-Saved Clock')).toBeTruthy());
  expect(screen.getByTestId('canvas-preview')).toBeTruthy();
  fireEvent.press(screen.getByTestId('canvas-saved-edit-Saved Clock'));
  expect(useCanvasWidget.getState().design.name).toBe('Saved Clock');
  expect(screen.getByTestId('canvas-note').props.children).toContain('Editing Saved Clock');
  fireEvent.press(screen.getByTestId('canvas-saved-delete-Saved Clock'));
  expect(useCanvasLibrary.getState().saved).toEqual([]);
  expect(screen.getByTestId('canvas-saved-empty')).toBeTruthy();
});

it('copies a simple home-screen widget into the main canvas studio flow', async () => {
  useCustomWidget.getState().setDesign({ name: 'Simple board' });
  const screen = render(<WidgetDesignerScreen />);
  fireEvent.press(screen.getByTestId('widget-to-canvas'));
  await waitFor(() => expect(useCanvasWidget.getState().design.name).toBe('Simple board'));
  expect(useCanvasLibrary.getState().saved[0]).toMatchObject({ name: 'Simple board' });
  await waitFor(() => expect(screen.getByTestId('widget-to-canvas-note').props.children).toContain('Widget Studio tab'));
});

it('shows the studio and simple widget tabs in one Widget Studio screen', () => {
  const { WidgetStudioScreen } = require('../../../src/hub/WidgetStudioScreen');
  const screen = render(<WidgetStudioScreen />);
  expect(screen.getByTestId('widget-studio-tab-design')).toBeTruthy();
  expect(screen.getByTestId('widget-studio-tab-designer')).toBeTruthy();
});

/**
 * The combined screens: widgets, code tools and documents, each one screen with tabs that reuses the existing tools.
 */
import React from 'react';
import { Clipboard } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { WidgetStudioScreen } from '../../../src/hub/WidgetStudioScreen';
import { CodeWorkspaceScreen } from '../../../src/hub/CodeWorkspaceScreen';
import { DocumentsWorkspaceScreen } from '../../../src/hub/DocumentsWorkspaceScreen';
import { useCanvasWidget } from '../../../src/widgets/canvas/canvasStore';
import { DEFAULT_CANVAS } from '../../../src/widgets/canvas/canvasDesign';
import { useCustomWidget } from '../../../src/widgets/customStore';
import { DEFAULT_DESIGN } from '../../../src/widgets/design';
import { useWidgetInstances } from '../../../src/widgets/host/instances';

const g = globalThis as { atlasHost?: unknown };

beforeEach(() => {
  useCanvasWidget.setState({ design: DEFAULT_CANVAS, granted: ['schedule'] });
  useCustomWidget.setState({ design: DEFAULT_DESIGN, granted: ['schedule'] });
  useWidgetInstances.setState({ instances: {}, favorites: [], recent: [] });
});
afterEach(() => { delete g.atlasHost; });

it('shows make a widget and the home-screen widget designer in one screen, and switches between them', async () => {
  const view = render(<WidgetStudioScreen />);
  expect(view.getByTestId('widget-studio')).toBeTruthy();
  expect(view.getByTestId('widget-studio-tab-design')).toBeTruthy();
  expect(view.getByTestId('widget-studio-tab-designer')).toBeTruthy();
  await waitFor(() => expect(view.getByTestId('canvas-preview')).toBeTruthy());
  expect(view.queryByTestId('widget-preview')).toBeNull();

  fireEvent.press(view.getByTestId('widget-studio-tab-designer'));
  await waitFor(() => expect(view.getByTestId('widget-preview')).toBeTruthy());
  expect(view.queryByTestId('canvas-preview')).toBeNull();
  // The embedded tool has no header of its own: only one back arrow on the screen.
  expect(view.getAllByLabelText('Back')).toHaveLength(1);
});

it('shows the code editor, sandbox, coding rules and GitHub how-to in one screen, and keeps one editor open across tabs', async () => {
  const view = render(<CodeWorkspaceScreen />);
  for (const id of ['editor', 'sandbox', 'rules', 'github']) expect(view.getByTestId(`code-workspace-tab-${id}`)).toBeTruthy();
  await waitFor(() => expect(view.getByTestId('hub-editor-code')).toBeTruthy());
  expect(view.getByTestId('artifact-text')).toBeTruthy();

  fireEvent.press(view.getByTestId('code-workspace-tab-sandbox'));
  await waitFor(() => expect(view.getByTestId('code-sandbox-screen')).toBeTruthy());
  fireEvent.press(view.getByTestId('code-workspace-tab-rules'));
  await waitFor(() => expect(view.getByTestId('coding-rules-screen')).toBeTruthy());
  fireEvent.press(view.getByTestId('code-workspace-tab-github'));
  await waitFor(() => expect(view.getByTestId('howto-section')).toBeTruthy());

  fireEvent.press(view.getByTestId('code-workspace-tab-editor'));
  await waitFor(() => expect(view.getByTestId('hub-editor-code')).toBeTruthy());
  const editors = Object.values(useWidgetInstances.getState().instances).filter((i) => i.widgetId === 'code-editor');
  expect(editors).toHaveLength(1);
});

it('shows presentations, PDF forms and the document editor in one screen, and no database tab without the Windows host', async () => {
  const view = render(<DocumentsWorkspaceScreen />);
  for (const id of ['slides', 'pdf', 'document']) expect(view.getByTestId(`documents-workspace-tab-${id}`)).toBeTruthy();
  expect(view.queryByTestId('documents-workspace-tab-database')).toBeNull();
  await waitFor(() => expect(view.getByTestId('presentation-slide-preview')).toBeTruthy());

  fireEvent.press(view.getByTestId('documents-workspace-tab-pdf'));
  await waitFor(() => expect(view.getByTestId('pdf-choose')).toBeTruthy());
  fireEvent.press(view.getByTestId('documents-workspace-tab-document'));
  await waitFor(() => expect(view.getByTestId('hub-editor-document')).toBeTruthy());
  expect(view.getByTestId('artifact-text')).toBeTruthy();
});

it('puts the spreadsheet editor inside the document editor tab and pastes table cells', async () => {
  const getString = jest.spyOn(Clipboard, 'getString').mockResolvedValue('Item\tQty\nBolt\t4');
  const view = render(<DocumentsWorkspaceScreen />);
  fireEvent.press(view.getByTestId('documents-workspace-tab-document'));
  await waitFor(() => expect(view.getByTestId('hub-editor-document')).toBeTruthy());
  expect(view.getByTestId('document-editor-tab-document')).toBeTruthy();
  fireEvent.press(view.getByTestId('document-editor-tab-sheet'));
  await waitFor(() => expect(view.getByTestId('hub-editor-sheet')).toBeTruthy());
  await waitFor(() => expect(view.getByTestId('sheet-grid')).toBeTruthy());
  expect(view.queryByTestId('hub-editor-document')).toBeNull();
  expect(view.getByTestId('sheet-copy')).toBeTruthy();
  expect(view.getByTestId('sheet-copy-csv')).toBeTruthy();
  fireEvent.press(view.getByTestId('sheet-paste'));
  await waitFor(() => expect(view.getByLabelText('A1, Item')).toBeTruthy());
  expect(view.getByLabelText('B1, Qty')).toBeTruthy();
  expect(view.getByLabelText('A2, Bolt')).toBeTruthy();
  expect(view.getByLabelText('B2, 4')).toBeTruthy();
  getString.mockRestore();
});

it('adds the database browser tab on Windows, next to the other documents', async () => {
  g.atlasHost = { db: { pick: jest.fn() } };
  const view = render(<DocumentsWorkspaceScreen />);
  expect(view.getByTestId('documents-workspace-tab-database')).toBeTruthy();
  fireEvent.press(view.getByTestId('documents-workspace-tab-database'));
  await waitFor(() => expect(view.getByTestId('db-empty')).toBeTruthy());
});

/** Spec part 11 on Windows: code and artifacts shown inline, docked beside the chat, expanded, or in a tab, from one item. */
import React from 'react';
import { Platform } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { CodeBlockView } from '../../../src/components/codeView/CodeBlockView';
import { useWorkspacePresentation, presentItem, desktopPresentations } from '../../../src/windowsHost/workspacePresentation';
import { DesktopInspector } from '../../../src/windowsHost/DesktopInspector';
import { ExpandedItem } from '../../../src/windowsHost/ExpandedItem';
import { useShellPrefs } from '../../../src/design/shellPrefs';
import { useArtifacts } from '../../../src/artifacts/store';

const originalOS = Platform.OS;
const asWindows = () => { Platform.OS = 'web'; (globalThis as { atlasHost?: unknown }).atlasHost = {}; };

beforeEach(() => {
  useWorkspacePresentation.setState({ docked: null, expanded: null });
  useShellPrefs.setState({ inspectorOpen: false });
});
afterEach(() => {
  Platform.OS = originalOS;
  delete (globalThis as { atlasHost?: unknown }).atlasHost;
});

it('offers Dock, Expand and Open in a tab on code in the Windows app only', () => {
  expect(render(<CodeBlockView code="print(1)" info="python hello.py" />).queryByTestId('code-view-dock')).toBeNull();
  asWindows();
  const screen = render(<CodeBlockView code="print(1)" info="python hello.py" />);
  fireEvent.press(screen.getByTestId('code-view-dock'));
  expect(useWorkspacePresentation.getState().docked).toMatchObject({ kind: 'code', title: 'hello.py', code: 'print(1)' });
  expect(useShellPrefs.getState().inspectorOpen).toBe(true);
  fireEvent.press(screen.getByTestId('code-view-full'));
  expect(useWorkspacePresentation.getState().expanded).toMatchObject({ title: 'hello.py' });
});

it('shows the docked code in the inspector and the expanded code over the workspace, from the same item', () => {
  asWindows();
  presentItem({ kind: 'code', title: 'hello.py', code: 'print(1)', info: 'python hello.py' }, 'docked');
  presentItem({ kind: 'code', title: 'hello.py', code: 'print(1)', info: 'python hello.py' }, 'expanded');
  const inspector = render(<DesktopInspector width={340} />);
  expect(inspector.getByTestId('desktop-inspector-docked')).toBeTruthy();
  expect(inspector.getAllByText('print').length).toBeGreaterThan(0);
  fireEvent.press(inspector.getByTestId('desktop-inspector-undock'));
  expect(useWorkspacePresentation.getState().docked).toBeNull();
  const expanded = render(<ExpandedItem />);
  expect(expanded.getByTestId('expanded-item')).toBeTruthy();
  fireEvent.press(expanded.getByTestId('expanded-close'));
  expect(useWorkspacePresentation.getState().expanded).toBeNull();
});

it('shows a saved artifact docked and offers a tab only for saved items', () => {
  useArtifacts.setState({ artifacts: [{ id: 'a1', title: 'Notes', format: 'markdown', revisions: [{ id: 'r1', text: 'Plain words', createdAt: 1 }] }] as never });
  presentItem({ kind: 'artifact', title: 'Notes', artifactId: 'a1' }, 'docked');
  expect(render(<DesktopInspector width={340} />).getAllByText(/Plain words/).length).toBeGreaterThan(0);
  expect(desktopPresentations({ kind: 'code', title: 'x', code: 'y' })).toEqual(['inline', 'docked', 'expanded']);
  expect(desktopPresentations({ kind: 'artifact', title: 'Notes', artifactId: 'a1' })).toEqual(['inline', 'docked', 'tab', 'expanded']);
  expect(() => presentItem({ kind: 'code', title: 'x', code: 'y' }, 'tab')).toThrow('Save it first to open it in a tab.');
});

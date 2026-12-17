/**
 * Desktop tabs: an edited library file keeps its draft outside the screen, so switching away from its tab and back brings
 * the edits back, and the draft is reported as unsaved under the tab's key (`artifact:<id>`), so closing that tab asks first.
 */
let mockParams: Record<string, unknown> | undefined;
jest.mock('../../src/shell/destinations', () => ({ go: jest.fn(), goTab: jest.fn(), openEmergency: jest.fn() }));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true }),
  useRoute: () => ({ params: mockParams }),
}));
import React from 'react';
import { Alert } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { ArtifactsScreen, useLibraryView } from '../../src/screens/ArtifactsScreen';
import { useArtifacts } from '../../src/artifacts/store';
import { useWidgetInstances } from '../../src/widgets/host/instances';
import { confirmDiscard, unsavedItems } from '../../src/shell/unsavedChanges';
import '../../src/artifacts/editors/register';

const tabClose = (key: string) => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const proceed = jest.fn();
  confirmDiscard({ filter: (id) => id === key, action: 'Close the tab', proceed });
  const asked = alert.mock.calls.length === 1;
  alert.mockRestore();
  return { asked, closed: proceed.mock.calls.length === 1 };
};

beforeEach(() => {
  useLibraryView.setState({ openId: undefined });
  useWidgetInstances.setState({ instances: {}, favorites: [], recent: [] });
  useArtifacts.setState({ artifacts: [
    { id: 'doc-1', title: 'Letter', format: 'markdown', revisions: [{ id: 'r1', text: 'Hello', createdAt: 1 }] },
    { id: 'sheet-1', title: 'Budget', format: 'csv', revisions: [{ id: 's1', text: 'A,B\n1,2', createdAt: 1 }] },
  ] });
});

it('keeps the draft across a tab switch and reports it under the tab key until saved', () => {
  mockParams = { artifactId: 'doc-1' };
  const first = render(<ArtifactsScreen />);
  fireEvent.changeText(first.getByTestId('artifact-text'), 'Hello, edited');
  expect(unsavedItems((id) => id === 'artifact:doc-1')).toEqual([{ id: 'artifact:doc-1', label: 'Letter' }]);
  first.unmount();

  // Another tab shows a different file in the same screen; the first file's draft stays reported.
  mockParams = { artifactId: 'sheet-1' };
  const other = render(<ArtifactsScreen />);
  expect(tabClose('artifact:sheet-1').closed).toBe(true);
  expect(tabClose('artifact:doc-1').asked).toBe(true);
  other.unmount();

  mockParams = { artifactId: 'doc-1' };
  const back = render(<ArtifactsScreen />);
  expect(back.getByTestId('artifact-text').props.value).toBe('Hello, edited');
  fireEvent.press(back.getByTestId('artifact-save'));
  expect(tabClose('artifact:doc-1').closed).toBe(true);
});

/**
 * The Windows app reuses one document screen for every document tab, so switching tabs remounts it. Unsaved edits wait in the
 * draft store, come back with the tab, and are reported under the tab key so closing the tab asks first.
 */
const mockParams: any = { projectId: 'notes', docId: 7, name: 'Current Progress.md' };
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ goBack: jest.fn(), navigate: jest.fn() }),
  useRoute: () => ({ params: mockParams }),
}));

import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { ragService } from '../../../src/services/rag';
import { ProjectDocumentScreen } from '../../../src/screens/ProjectDocumentScreen';
import { useUnsaved } from '../../../src/shell/unsavedChanges';
import { useDocumentDrafts } from '../../../src/writing/documentDrafts';
import { useDesktopLayout } from '../../../src/windowsHost/desktopLayout';
import { closeTab } from '../../../src/windowsHost/workspaceActions';

afterEach(() => jest.restoreAllMocks());

it('keeps unsaved edits across a tab switch and asks before the tab closes them', async () => {
  const read = jest.spyOn(ragService, 'readDocumentText').mockResolvedValue('Week 2: short walks.');
  const first = render(<ProjectDocumentScreen />);
  await waitFor(() => expect(first.getByTestId('project-doc-text')).toBeTruthy());
  fireEvent.changeText(first.getByTestId('project-doc-text'), 'Week 3: longer walks.');
  expect(useUnsaved.getState().sources['document:notes/7']).toBe('Current Progress');
  first.unmount();

  // Another document's tab, then back.
  Object.assign(mockParams, { docId: 8, name: 'Budget.md' });
  const other = render(<ProjectDocumentScreen />);
  await waitFor(() => expect(other.getByTestId('project-doc-text')).toBeTruthy());
  other.unmount();
  Object.assign(mockParams, { docId: 7, name: 'Current Progress.md' });
  read.mockClear();
  const again = render(<ProjectDocumentScreen />);
  expect(again.getByTestId('project-doc-text').props.value).toBe('Week 3: longer walks.');
  expect(read).not.toHaveBeenCalled();
  again.unmount();

  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  useDesktopLayout.setState({ tabs: [{ kind: 'document', id: 'notes/7', params: { projectId: 'notes', docId: 7 } }], activeTabKey: null });
  closeTab('document:notes/7');
  expect(alert).toHaveBeenCalled();
  const discard = (alert.mock.calls[0][2] as Array<{ text: string; onPress?: () => void }>).find((b) => b.text === 'Discard changes');
  act(() => discard?.onPress?.());
  expect(useDesktopLayout.getState().tabs).toHaveLength(0);
  expect(useDocumentDrafts.getState().drafts['document:notes/7']).toBeUndefined();
  expect(useUnsaved.getState().sources['document:notes/7']).toBeUndefined();
});

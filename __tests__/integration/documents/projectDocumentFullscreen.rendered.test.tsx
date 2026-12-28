/** Full-screen viewing and editing of a project document, including a protected read-only document. */
let mockParams: any = { projectId: 'novel', docId: 7, name: 'Current Progress.md' };
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ goBack: jest.fn(), navigate: jest.fn() }),
  useRoute: () => ({ params: mockParams }),
}));
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: jest.fn(() => ({ width: 412, height: 860, scale: 1, fontScale: 1 })),
}));

import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { ragService } from '../../../src/services/rag';
import { ProjectDocumentScreen } from '../../../src/screens/ProjectDocumentScreen';

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = { projectId: 'novel', docId: 7, name: 'Current Progress.md' };
  jest.spyOn(ragService, 'readDocumentText').mockResolvedValue('Week 2: short walks.');
});
afterEach(() => { jest.restoreAllMocks(); });

it('enters full screen for editing, switches to preview inside full screen, and leaves with the header back', async () => {
  const screen = render(<ProjectDocumentScreen />);
  await waitFor(() => expect(screen.getByTestId('project-doc-text').props.value).toBe('Week 2: short walks.'));
  expect(screen.getByText('Shared document')).toBeTruthy();
  expect(screen.getByTestId('project-doc-name')).toBeTruthy();

  fireEvent.press(screen.getByTestId('project-doc-fullscreen'));
  expect(screen.queryByText('Shared document')).toBeNull();
  expect(screen.queryByTestId('project-doc-name')).toBeNull();
  expect(screen.getByTestId('project-doc-exit-fullscreen')).toBeTruthy();
  expect(screen.getByTestId('project-doc-text-fullscreen').props.value).toBe('Week 2: short walks.');

  fireEvent.changeText(screen.getByTestId('project-doc-text-fullscreen'), 'Week 2: longer walks.');
  fireEvent.press(screen.getByTestId('project-doc-preview-fullscreen'));
  expect(screen.getByTestId('document-preview-format')).toBeTruthy();
  expect(screen.getByText('Week 2: longer walks.')).toBeTruthy();

  fireEvent.press(screen.getByTestId('project-doc-exit-fullscreen'));
  expect(screen.getByText('Shared document')).toBeTruthy();
  expect(screen.getByTestId('project-doc-name')).toBeTruthy();
  fireEvent.press(screen.getByTestId('project-doc-preview'));
  expect(screen.getByTestId('project-doc-text').props.value).toBe('Week 2: longer walks.');
  screen.unmount();
});

it('lets a protected read-only document switch to full screen and back', async () => {
  mockParams = { projectId: 'therapy', docId: -3, name: 'Private.pdf', readOnly: true };
  const screen = render(<ProjectDocumentScreen />);
  await waitFor(() => expect(screen.getByText('Week 2: short walks.')).toBeTruthy());
  expect(screen.getByTestId('project-doc-export')).toBeTruthy();

  fireEvent.press(screen.getByTestId('project-doc-fullscreen-reader'));
  expect(screen.queryByTestId('project-doc-export')).toBeNull();
  expect(screen.getByTestId('project-doc-exit-fullscreen-reader')).toBeTruthy();
  fireEvent.press(screen.getByTestId('project-doc-exit-fullscreen-reader'));
  expect(screen.getByTestId('project-doc-export')).toBeTruthy();
  screen.unmount();
});

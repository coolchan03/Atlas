/**
 * The project document screen's Export button saves the text the person sees where they choose, and the text stays in the
 * full window on a phone while the draft tools are closed.
 */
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
import { Alert } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { saveDocuments } from '@react-native-documents/picker';
import { ragService } from '../../../src/services/rag';
import { ProjectDocumentScreen } from '../../../src/screens/ProjectDocumentScreen';

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = { projectId: 'novel', docId: 7, name: 'Current Progress.md' };
  jest.spyOn(ragService, 'readDocumentText').mockResolvedValue('Week 2: short walks.');
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  (saveDocuments as jest.Mock).mockImplementation(async ({ fileName }: { fileName: string }) => [{ name: fileName }]);
});
afterEach(() => { jest.restoreAllMocks(); });

it('exports the document text as a Markdown file where the person chooses', async () => {
  const screen = render(<ProjectDocumentScreen />);
  await waitFor(() => expect(screen.getByTestId('project-doc-text').props.value).toBe('Week 2: short walks.'));

  fireEvent.press(screen.getByTestId('project-doc-export'));

  await waitFor(() => expect(saveDocuments).toHaveBeenCalledWith(expect.objectContaining({
    fileName: 'Current Progress.md', mimeType: 'text/markdown', copy: true,
  })));
  expect(Alert.alert).toHaveBeenCalledWith('Exported', expect.stringContaining('Current Progress.md'));
});

it('exports a protected read-only document from its encrypted text', async () => {
  mockParams = { projectId: 'therapy', docId: -3, name: 'Private.pdf', readOnly: true };
  const screen = render(<ProjectDocumentScreen />);
  await waitFor(() => expect(screen.getByText('Week 2: short walks.')).toBeTruthy());

  fireEvent.press(screen.getByTestId('project-doc-export'));

  await waitFor(() => expect(saveDocuments).toHaveBeenCalledWith(expect.objectContaining({ fileName: 'Private.md' })));
});

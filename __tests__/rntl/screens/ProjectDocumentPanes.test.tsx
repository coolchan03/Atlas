/**
 * A shared project document on a wide window: the document is pane 0 and the draft tools are pane 1.
 * On a phone width the draft tools are behind a button under the editor and there is a single pane.
 */
const mockParams: any = { projectId: 'notes', docId: 7, name: 'Current Progress.md' };
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ goBack: jest.fn(), navigate: jest.fn() }),
  useRoute: () => ({ params: mockParams }),
}));
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: jest.fn(() => ({ width: 1280, height: 800, scale: 1, fontScale: 1 })),
}));

import React from 'react';
import { useWindowDimensions } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { ragService } from '../../../src/services/rag';
import { ProjectDocumentScreen } from '../../../src/screens/ProjectDocumentScreen';

const mockedDims = useWindowDimensions as unknown as jest.Mock;
const wide = { width: 1280, height: 800, scale: 1, fontScale: 1 };
const phone = { width: 412, height: 860, scale: 1, fontScale: 1 };

describe('project document screen panes', () => {
  beforeEach(() => {
    jest.spyOn(ragService, 'readDocumentText').mockResolvedValue('Week 2: short walks.');
  });
  afterEach(() => {
    jest.restoreAllMocks();
    mockedDims.mockReturnValue(wide);
  });

  it('shows the document and the draft tools as two panes on a wide window', async () => {
    mockedDims.mockReturnValue(wide);
    const screen = render(<ProjectDocumentScreen />);
    await waitFor(() => expect(screen.getByTestId('project-doc-text')).toBeTruthy());
    expect(screen.getByTestId('pane-layout')).toBeTruthy();
    expect(screen.getByTestId('pane-1')).toBeTruthy();
    expect(screen.getByTestId('project-doc-tools-pane')).toBeTruthy();
    expect(screen.queryByTestId('pane-2')).toBeNull();
  });

  it('keeps one pane on a phone width and shows the draft tools only when the button is tapped', async () => {
    mockedDims.mockReturnValue(phone);
    const screen = render(<ProjectDocumentScreen />);
    await waitFor(() => expect(screen.getByTestId('project-doc-text')).toBeTruthy());
    expect(screen.getByTestId('pane-layout')).toBeTruthy();
    expect(screen.queryByTestId('pane-1')).toBeNull();
    expect(screen.queryByTestId('project-doc-tools-pane')).toBeNull();
    expect(screen.queryByTestId('project-doc-tools-inline')).toBeNull();
    fireEvent.press(screen.getByTestId('project-doc-tools-toggle'));
    expect(screen.getByTestId('project-doc-tools-inline')).toBeTruthy();
  });
});

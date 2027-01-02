import React from 'react';
import { Text, useWindowDimensions } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { TabletDocumentPane } from '../../../src/components/TabletDocumentPane';

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: jest.fn(() => ({ width: 1280, height: 800, scale: 1, fontScale: 1 })),
}));
jest.mock('../../../src/services/rag/documentWorkspace', () => ({
  workspaceDocuments: jest.fn(async () => [{ id: 1, name: 'Current Progress.md' }]),
  workspaceDocument: jest.fn(async () => 'Trail notes from the shared document'),
}));

const mockedDims = useWindowDimensions as unknown as jest.Mock;
const wide = { width: 1280, height: 800, scale: 1, fontScale: 1 };
const phone = { width: 412, height: 860, scale: 1, fontScale: 1 };

describe('TabletDocumentPane on the chat screen', () => {
  afterEach(() => mockedDims.mockReturnValue(wide));

  it('shows the chat and the open document side by side on a wide screen', async () => {
    mockedDims.mockReturnValue(wide);
    const screen = render(<TabletDocumentPane projectId="project-1"><Text>chat-body</Text></TabletDocumentPane>);
    expect(screen.queryByTestId('pane-1')).toBeNull();

    fireEvent.press(screen.getByTestId('tablet-document-toggle'));
    expect(screen.getByTestId('tablet-document-toggle').props.accessibilityState).toMatchObject({ expanded: true });
    expect(screen.getByLabelText('Make document reader narrower').props.accessibilityRole).toBe('button');
    expect(screen.getByTestId('pane-layout')).toBeTruthy();
    expect(screen.getByTestId('pane-0')).toBeTruthy();
    expect(screen.getByTestId('pane-1')).toBeTruthy();
    expect(screen.queryByTestId('pane-2')).toBeNull();
    expect(screen.getByText('chat-body')).toBeTruthy();

    await waitFor(() => expect(screen.getByText('Current Progress.md')).toBeTruthy());
    expect(screen.getByLabelText('Read Current Progress.md').props.accessibilityRole).toBe('button');
    fireEvent.press(screen.getByText('Current Progress.md'));
    await waitFor(() => expect(screen.getByText('Trail notes from the shared document')).toBeTruthy());
    expect(screen.getByText('Project documents').props.accessibilityRole).toBe('header');
    expect(screen.getByLabelText('Previous page').props.accessibilityState).toMatchObject({ disabled: true });
    expect(screen.getByLabelText('Next page').props.accessibilityState).toMatchObject({ disabled: true });
  });

  it('keeps a single pane on a phone width with no document reader', () => {
    mockedDims.mockReturnValue(phone);
    const screen = render(<TabletDocumentPane projectId="project-1"><Text>chat-body</Text></TabletDocumentPane>);
    expect(screen.queryByTestId('tablet-document-toggle')).toBeNull();
    expect(screen.getByTestId('pane-layout')).toBeTruthy();
    expect(screen.getByTestId('pane-0')).toBeTruthy();
    expect(screen.queryByTestId('pane-1')).toBeNull();
    expect(screen.getByText('chat-body')).toBeTruthy();
  });
});

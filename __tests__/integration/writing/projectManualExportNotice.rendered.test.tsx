/** A manual book export from the project screen is labelled as not editorially reviewed. */
let mockProjects: any[] = [];
const mockDocs = [{ id: 1, name: 'Book - Published.md' }];
const mockTexts: Record<number, string> = { 1: '# The Lighthouse\n\n## Chapter 1\n\nMara finds it locked.' };

jest.mock('../../../src/stores/projectStore', () => {
  const useProjectStore: any = (selector?: any) => {
    const state = { projects: mockProjects };
    return selector ? selector(state) : state;
  };
  useProjectStore.getState = () => ({ projects: mockProjects });
  return { useProjectStore };
});
jest.mock('../../../src/services/rag', () => ({
  ragService: {
    getDocumentsByProject: jest.fn(async () => mockDocs),
    readDocumentText: jest.fn(async (_project: string, docId: number) => mockTexts[docId] ?? ''),
  },
}));
jest.mock('../../../src/writing/bookExportActions', () => {
  const actual = jest.requireActual('../../../src/writing/bookExportActions');
  return {
    ...actual,
    projectBookModel: jest.fn(),
    exportProjectBookWithStatus: jest.fn(async () => ({
      fileName: 'The Lighthouse.pdf',
      mode: 'manual-export',
      editorialReview: 'not-reviewed',
      label: require('../../../src/writing/bookPipeline').MANUAL_EXPORT_LABEL,
      notice: actual.MANUAL_EXPORT_NOTICE,
    })),
  };
});

import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { ProjectActionsSection } from '../../../src/screens/ProjectActionsSection';

beforeEach(() => {
  mockProjects = [{ id: 'story', name: 'The Lighthouse', description: 'A keeper mystery.', kind: 'writing' }];
});

it('shows the manual-export label and notice after exporting a book', async () => {
  const view = render(<ProjectActionsSection projectId="story" />);
  fireEvent.press(view.getByTestId('project-book-export-pdf'));
  await waitFor(() => expect(view.getByTestId('project-action-result')).toBeTruthy());
  const text = String(view.getByTestId('project-action-result').props.children);
  expect(text).toContain('Saved "The Lighthouse.pdf" as a book.');
  expect(text).toContain('Manual export - not editorially reviewed.');
  expect(text).toContain('does not complete the critic report, revised manuscript, independent review or validated PDF stages');
  expect(text).not.toContain('Editorially reviewed:');
});
